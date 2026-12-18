import {BUSINESS_PRODUCT_SQL} from './business-product.mjs';
import { loginSessionSeconds } from './auth-session-policy.mjs';
import bcrypt from 'bcryptjs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { centralOrigin, pkceChallenge, safeToken, sameSecret, sha256 } from './central-protocol.mjs';
import { recoveryFailureCode } from './recovery-diagnostics.mjs';

export class AccessError extends Error { constructor(message = 'Sign-in could not be completed.', status = 400) { super(message); this.status = status; } }
// Access sessions use DB-local DATETIME values and CURRENT_TIMESTAMP for expiry
// checks. Prisma decodes DATETIME as UTC, so normalize on reads before handing
// an absolute expiry to another application. Works without MySQL timezone tables
// and preserves existing sessions on hosts whose database timezone is not UTC.
export const ACCESS_SESSION_EXPIRY_UTC_SQL = 'TIMESTAMPADD(SECOND,TIMESTAMPDIFF(SECOND,CURRENT_TIMESTAMP(3),UTC_TIMESTAMP(3)),s.expiresAt)';
const token = () => randomBytes(32).toString('base64url');
const normalizeEmail = value => String(value || '').trim().toLowerCase();
const passwordValid = value => typeof value === 'string' && value.length >= 8;
const eligibleSql = ("SELECT m.userId,m.tenantId,i.email,t.name,t.origin\n FROM AccessMembership m JOIN AccessIdentity i ON i.id=m.identityId\n JOIN Tenant t ON t.id=m.tenantId\n JOIN Workspace w ON w.externalId=t.id AND w.productId=" + BUSINESS_PRODUCT_SQL + "\n JOIN Customer c ON c.id=w.customerId JOIN Product p ON p.id=w.productId\n JOIN Subscription s ON s.workspaceId=w.id AND s.productId=w.productId\n WHERE m.identityId=? AND m.status='ACTIVE' AND i.status='ACTIVE' AND t.status='ACTIVE'\n AND w.status='ACTIVE' AND c.status='ACTIVE' AND p.status='ACTIVE'\n AND s.status IN ('ACTIVE','TRIAL','LEGACY') AND (s.accessUntil IS NULL OR s.accessUntil>CURRENT_TIMESTAMP(3))\n AND EXISTS(SELECT 1 FROM TenantApp a WHERE a.tenantId=t.id AND a.appId='crm' AND a.status='ACTIVE')");

// Assignments/sessions live in admin metadata. The injected workspaceUser
// verifier acquires the assigned tenant's lease; no default business connection
// or password copied into admin metadata is used by the live gateway.
export function createCentralAccessStore(db, { production = true, passwords = { compare: (value, hash) => bcrypt.compare(value, hash), hash: value => bcrypt.hash(value, 12) }, workspaceUser, discoverWorkspaceUsers, requestWorkspaceReset, sessionKey, externalProducts } = {}) {
  if (workspaceUser && (typeof sessionKey !== 'string' || sessionKey.length < 32)) throw new Error('Workspace sign-in requires its session secret.');
  const proof = value => createHmac('sha256', sessionKey).update('workspace-session-v1:'+value).digest('base64url');
  function sessionGrants(secret) {
    if (!workspaceUser) return safeToken(secret) ? [] : null;
    try {
      if (typeof secret !== 'string' || secret.length > 3500) return null;
      const [nonce, payload, signature, ...extra] = secret.split('.');
      if (extra.length || !safeToken(nonce) || !signature || !sameSecret(signature, proof(nonce+'.'+payload))) return null;
      const grants = JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
      return Array.isArray(grants) && grants.length > 0 && grants.length <= 16 && grants.every(g => typeof g.tenantId === 'string' && typeof g.userId === 'string' && /^[a-f0-9]{64}$/.test(g.stamp)) ? grants : null;
    } catch { return null; }
  }
  const dummyHash = '$2b$12$zrVHzeOLVwQIPVBqiQmP3uQ4lUqsZQmS5m5CeAXqovCBakMFaGlU6';
  async function choices(identityId, client = db) {
    const rows = await client.$queryRawUnsafe(`${eligibleSql} ORDER BY t.name,t.id`, identityId);
    const result = [];
    for (const row of rows) {
      let origin; try { origin = centralOrigin(row.origin, production); } catch { continue; }
      const [domain] = await client.$queryRawUnsafe('SELECT hostname FROM Domain WHERE hostname=? AND tenantId=? AND verifiedAt IS NOT NULL', new URL(origin).hostname, row.tenantId);
      if (domain) result.push({ ...row, origin });
    }
    const external = await externalProducts?.choices(identityId, client) || [];
    const ids = [...result,...external].map(row=>row.tenantId);
    if (new Set(ids).size !== ids.length) throw new AccessError('Workspace registry needs administrator review.',503);
    return [...result,...external];
  }
  async function throttle(key, limit, minutes) {
    const hash = sha256(key);
    await db.$executeRawUnsafe('INSERT INTO AccessRate(keyHash,hits,resetAt) VALUES (?,1,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL ? MINUTE)) ON DUPLICATE KEY UPDATE hits=IF(resetAt<=CURRENT_TIMESTAMP(3),1,hits+1),resetAt=IF(resetAt<=CURRENT_TIMESTAMP(3),VALUES(resetAt),resetAt)', hash, minutes);
    const [row] = await db.$queryRawUnsafe('SELECT hits,GREATEST(1,TIMESTAMPDIFF(SECOND,CURRENT_TIMESTAMP(3),resetAt)) retryAfter FROM AccessRate WHERE keyHash=?', hash);
    if (Number(row.hits) > limit) throw Object.assign(new AccessError('Too many attempts. Please wait and try again.', 429), { retryAfter: Number(row.retryAfter) });
    await db.$executeRawUnsafe('DELETE FROM AccessRate WHERE resetAt<CURRENT_TIMESTAMP(3) LIMIT 100');
  }
  async function sessionIdentity(secret) {
    if (!sessionGrants(secret)) return null;
    const [row] = await db.$queryRawUnsafe(`SELECT i.id,i.email,${ACCESS_SESSION_EXPIRY_UTC_SQL} expiresAt FROM AccessSession s JOIN AccessIdentity i ON i.id=s.identityId WHERE s.tokenHash=? AND s.expiresAt>CURRENT_TIMESTAMP(3) AND i.status='ACTIVE'`, sha256(secret));
    return row || null;
  }
  async function authenticatedChoices(identityId, secret, tenantId) {
    if (!workspaceUser) return (await choices(identityId)).filter(workspace=>!tenantId||workspace.tenantId===tenantId);
    const session = await sessionIdentity(secret);
    if (!session || session.id !== identityId) return [];
    const grants = sessionGrants(secret), result = [];
    for (const workspace of await choices(identityId)) {
      if (tenantId && workspace.tenantId !== tenantId) continue;
      const grant = grants.find(g => g.tenantId === workspace.tenantId && g.userId === workspace.userId);
      if (!grant) continue;
      const user = await workspaceUser(workspace);
      if (user && sameSecret(user.stamp, grant.stamp)) result.push(workspace);
    }
    return result;
  }
  async function registerVerifiedUsers(email, verified) {
    return db.$transaction(async tx => {
      // The placeholder is deliberately unusable as a central password. The
      // account and memberships are created only AFTER local password proof.
      await tx.$executeRawUnsafe("INSERT INTO AccessIdentity(id,email,passwordHash,status) VALUES (?,?,'!workspace-managed','ACTIVE') ON DUPLICATE KEY UPDATE id=id", 'access_'+randomUUID(), email);
      const [identity] = await tx.$queryRawUnsafe('SELECT id,email,status FROM AccessIdentity WHERE email=? FOR UPDATE', email);
      if (identity.status !== 'ACTIVE') throw new AccessError('Invalid email or password.', 401);
      for (const user of verified) {
        if (externalProducts?.isProduct(user)) { await externalProducts.link(tx,identity,user); continue; }
        const [binding] = await tx.$queryRawUnsafe('SELECT m.*,i.status identityStatus FROM AccessMembership m JOIN AccessIdentity i ON i.id=m.identityId WHERE m.tenantId=? AND m.userId=? FOR UPDATE', user.tenantId, user.userId);
        if (binding && (binding.status !== 'ACTIVE' || binding.identityStatus !== 'ACTIVE')) continue;
        const [membership] = await tx.$queryRawUnsafe('SELECT userId,status FROM AccessMembership WHERE identityId=? AND tenantId=? FOR UPDATE', identity.id, user.tenantId);
        if (membership && (membership.status !== 'ACTIVE' || membership.userId !== user.userId)) continue;
        // A verified local user's changed email moves only that user's active
        // binding, never another user/tenant or an explicitly revoked binding.
        if (binding && binding.identityId !== identity.id) await tx.$executeRawUnsafe('DELETE FROM AccessMembership WHERE identityId=? AND tenantId=? AND userId=?', binding.identityId, user.tenantId, user.userId);
        if (!membership) {
          await tx.$executeRawUnsafe('INSERT INTO AccessMembership(identityId,tenantId,userId,status) VALUES (?,?,?,\'ACTIVE\')', identity.id, user.tenantId, user.userId);
          await tx.$executeRawUnsafe("INSERT INTO Audit(id,actor,action,target,detail) VALUES (?,'workspace-login','WORKSPACE_USER_LINKED',?,?)", randomUUID(), identity.id, JSON.stringify({ tenantId: user.tenantId, userId: user.userId }));
        }
      }
      return identity;
    }, { timeout: 10000 });
  }
  return {
    linkVerifiedIdentity: registerVerifiedUsers,
    exchangeSecret: tenantId => externalProducts?.exchangeSecret(tenantId),
    async hasWorkspaceMembership(identityId,tenantId,userId) { return (await choices(identityId)).some(row=>row.tenantId===tenantId&&row.userId===userId); },
    async createVerifiedSession(email, verified, remember = false, requiredTenantId) {
      const identity = await registerVerifiedUsers(email, verified);
      const grants = [];
      for (const workspace of await choices(identity.id)) {
        if (requiredTenantId && workspace.tenantId !== requiredTenantId) continue;
        if (!verified.some(user => user.tenantId === workspace.tenantId && user.userId === workspace.userId)) continue;
        const user = await workspaceUser(workspace);
        if (user) grants.push({ tenantId: workspace.tenantId, userId: workspace.userId, stamp: user.stamp });
      }
      if (!grants.length || (requiredTenantId && !grants.some(grant=>grant.tenantId===requiredTenantId)))
        throw new AccessError('Workspace access is unavailable.', 403);
      if (grants.length > 16) throw new AccessError('Too many workspaces for this sign-in.', 400);
      const payload = Buffer.from(JSON.stringify(grants)).toString('base64url');
      let session = token()+'.'+payload; session += '.'+proof(session);
      if(session.length>3500) throw new AccessError('Too many workspaces for this sign-in.',400);
      await db.$executeRawUnsafe('INSERT INTO AccessSession(tokenHash,identityId,expiresAt) VALUES (?,?,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL ? SECOND))',sha256(session),identity.id,loginSessionSeconds(remember));
      return session;
    },
    workspacePasswords: Boolean(workspaceUser),
    choices: authenticatedChoices,
    async ensureReady(hostname) {
      const [schema] = await db.$queryRawUnsafe("SELECT version FROM `Schema` WHERE id='admin'");
      const [access] = await db.$queryRawUnsafe("SELECT version FROM AccessSchema WHERE id='central-access'");
      if (schema?.version !== 3 || access?.version !== 1) throw Object.assign(new Error('Central access schema is not ready.'), { code: 'CENTRAL_SCHEMA_NOT_READY' });
      const domains = await db.$queryRawUnsafe('SELECT tenantId FROM Domain WHERE hostname=?', hostname);
      if (domains.length) throw Object.assign(new Error('Remove the central hostname from business tenant registration before enabling central access.'), { code: 'CENTRAL_HOST_RESERVED' });
    },
    async login(email, password, ip, { remember = false } = {}) {
      email = normalizeEmail(email);
      const loginIdentifier = email;
      await throttle(`login-ip:${ip}`, 100, 15); await throttle(`login-email:${email}`, 8, 15);
      let [identity] = await db.$queryRawUnsafe('SELECT id,email,passwordHash,status FROM AccessIdentity WHERE email=?', email);
      let valid = false, grants = [];
      try {
        if (workspaceUser && discoverWorkspaceUsers && passwordValid(password)) {
          const directory = await discoverWorkspaceUsers(email), verified = []; let unavailable = directory.unavailable;
          for (const candidate of directory.users) {
            try { const user = await workspaceUser(candidate, password); if (user) verified.push({ ...candidate, stamp: user.stamp }); }
            catch (error) { if (error?.status === 429) throw error; unavailable = true; }
          }
          const emails = [...new Set(verified.map(user => normalizeEmail(user.email)))];
          if (emails.length > 1) throw new AccessError('Please use your email address to identify your account.', 422);
          if (verified.length) {
            email = emails[0]; identity = await registerVerifiedUsers(email, verified);
            for (const assigned of await choices(identity.id)) {
              const proof = verified.find(user => user.tenantId === assigned.tenantId && user.userId === assigned.userId);
              if (!proof) continue;
              const current = await workspaceUser(assigned);
              if (current && sameSecret(current.stamp, proof.stamp)) grants.push({ tenantId: assigned.tenantId, userId: assigned.userId, stamp: current.stamp });
            }
          } else if (unavailable) throw new AccessError('Sign-in is temporarily unavailable. Please try again shortly.', 503);
          valid = grants.length > 0;
          if (!verified.length) await passwords.compare('invalid-password', dummyHash);
        } else
        if (workspaceUser) {
          if (identity?.status === 'ACTIVE' && passwordValid(password)) {
            const assigned = await choices(identity.id);
            if (assigned.length > 16) throw new AccessError('Please sign in directly to your workspace.', 400);
            for (const workspace of assigned) {
              const user = await workspaceUser(workspace, password);
              if (user) grants.push({ tenantId: workspace.tenantId, userId: workspace.userId, stamp: user.stamp });
            }
          }
          valid = grants.length > 0;
          if (!identity || identity.status !== 'ACTIVE' || !passwordValid(password)) await passwords.compare('invalid-password', dummyHash);
        } else valid = typeof password === 'string' && await passwords.compare(password, identity?.passwordHash || dummyHash);
      }
      catch (error) { if (error instanceof AccessError) throw error; if (error?.status === 429) throw Object.assign(new AccessError('Sign-in is busy. Please try again shortly.', 429), { retryAfter: 2 }); throw new AccessError('Sign-in is temporarily unavailable.', 503); }
      if (!valid || identity?.status !== 'ACTIVE') throw new AccessError('Invalid email or password.', 401);
      if (grants.length > 16) throw new AccessError('Please sign in directly to your workspace.', 400);
      let secret = token();
      if (workspaceUser) { const payload = Buffer.from(JSON.stringify(grants)).toString('base64url'); secret += '.'+payload; secret += '.'+proof(secret); if(secret.length>3500)throw new AccessError('Please sign in directly to your workspace.'); }
      await db.$executeRawUnsafe('INSERT INTO AccessSession(tokenHash,identityId,expiresAt) VALUES (?,?,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL ? SECOND))', sha256(secret), identity.id, loginSessionSeconds(remember));
      await db.$executeRawUnsafe('DELETE FROM AccessRate WHERE keyHash=?', sha256(`login-email:${loginIdentifier}`));
      await db.$executeRawUnsafe('DELETE FROM AccessSession WHERE expiresAt<CURRENT_TIMESTAMP(3) LIMIT 100');
      return secret;
    },
    async session(secret) {
      return sessionIdentity(secret);
    },
    async logout(secret) { if (sessionGrants(secret)) await db.$executeRawUnsafe('DELETE FROM AccessSession WHERE tokenHash=?', sha256(secret)); },
    async logoutWorkspace(secret, { tenantId, userId }) {
      // Signing out uses the original signed grant, not current eligibility.
      // Password/access changes must never prevent revoking this browser session.
      const grants = sessionGrants(secret);
      if (!grants?.some(grant => grant.tenantId === tenantId && grant.userId === userId)) throw new AccessError('Sign-out account does not match. Please sign out from this page.', 403);
      await db.$executeRawUnsafe('DELETE FROM AccessSession WHERE tokenHash=?', sha256(secret));
    },
    async workspaceLogoutDestination(tenantId) {
      const external = await externalProducts?.logoutDestination(tenantId); if (external) return external;
      // Resolve the primary origin from the registry, never a browser return URL
      // or a potentially stale alias in the logout request.
      const [tenant] = await db.$queryRawUnsafe('SELECT origin FROM Tenant WHERE id=?', tenantId);
      if (!tenant) return null;
      let origin; try { origin = centralOrigin(tenant.origin, production); } catch { return null; }
      const [domain] = await db.$queryRawUnsafe('SELECT hostname FROM Domain WHERE hostname=? AND tenantId=? AND verifiedAt IS NOT NULL', new URL(origin).hostname, tenantId);
      return domain ? origin + '/' : null;
    },
    async authorize(identityId, { tenantId, challenge, state }, sessionSecret) {
      if (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(tenantId) || !safeToken(challenge) || !safeToken(state)) throw new AccessError();
      const [workspace] = await authenticatedChoices(identityId, sessionSecret, tenantId);
      if (!workspace) throw new AccessError('Workspace access is unavailable.', 403);
      const code = token(), redirectUri = `${workspace.origin}/api/auth/central/callback`;
      if (workspaceUser) { const user = await workspaceUser(workspace), grant = sessionGrants(sessionSecret)?.find(g=>g.tenantId===tenantId&&g.userId===workspace.userId); if (!user || !grant || !sameSecret(user.stamp,grant.stamp)) throw new AccessError('Workspace access is unavailable.',403); challenge = pkceChallenge(challenge+':'+user.stamp); }
      const productCode=Boolean(externalProducts?.isProduct(workspace));
      await db.$executeRawUnsafe(`INSERT INTO ${productCode?'ProductAccessCode':'AccessCode'}(codeHash,identityId,tenantId,userId,redirectUri,challenge,${productCode?'productId,':''}expiresAt) VALUES (?,?,?,?,?,?,${productCode?'?,':''}DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 60 SECOND))`, sha256(code), identityId, tenantId, workspace.userId, redirectUri, challenge, ...(productCode?[workspace.appId]:[]));
      await db.$executeRawUnsafe('DELETE FROM AccessCode WHERE expiresAt<CURRENT_TIMESTAMP(3) LIMIT 100');
      const url = new URL(redirectUri); url.searchParams.set('code', code); url.searchParams.set('state', state); return url.href;
    },
    async redeem({ code, tenantId, verifier, redirectUri }) {
      if (!safeToken(code) || !safeToken(verifier) || typeof tenantId !== 'string' || typeof redirectUri !== 'string') throw new AccessError();
      return db.$transaction(async tx => {
        let [row] = await tx.$queryRawUnsafe('SELECT * FROM AccessCode WHERE codeHash=? AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3) FOR UPDATE', sha256(code));
        let productCode = false;
        if (!row && externalProducts?.enabled) { [row] = await tx.$queryRawUnsafe('SELECT * FROM ProductAccessCode WHERE codeHash=? AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3) FOR UPDATE',sha256(code)); productCode=Boolean(row); }
        if (!row || row.tenantId !== tenantId || row.redirectUri !== redirectUri) throw new AccessError();
        const workspace = (await choices(row.identityId, tx)).find(choice => choice.tenantId === tenantId && choice.userId === row.userId && `${choice.origin}/api/auth/central/callback` === redirectUri);
        if (!workspace || Boolean(externalProducts?.isProduct(workspace)) !== productCode || (productCode && row.productId !== workspace.appId)) throw new AccessError('Workspace access is unavailable.', 403);
        const user = workspaceUser ? await workspaceUser(workspace, undefined, tx) : null;
        const expected = workspaceUser && user ? pkceChallenge(pkceChallenge(verifier)+':'+user.stamp) : pkceChallenge(verifier);
        if ((workspaceUser && !user) || !sameSecret(row.challenge, expected)) throw new AccessError();
        await tx.$executeRawUnsafe(`UPDATE ${productCode?'ProductAccessCode':'AccessCode'} SET usedAt=CURRENT_TIMESTAMP(3) WHERE codeHash=?`, sha256(code));
        return { tenantId, userId: row.userId, email: workspace.email };
      }, { timeout: 10000 });
    },
    async requestReset(email, ip, sendReset) {
      email = normalizeEmail(email); await throttle(`reset-ip:${ip}`, 20, 30); await throttle(`reset-email:${email}`, 3, 30);
      if (workspaceUser && discoverWorkspaceUsers) {
        const directory = await discoverWorkspaceUsers(email);
        for (const workspace of directory.users) {
          const [account] = await db.$queryRawUnsafe('SELECT id,status FROM AccessIdentity WHERE email=?', workspace.email);
          if (account && account.status !== 'ACTIVE') continue;
          const [binding] = await db.$queryRawUnsafe('SELECT m.status,i.status identityStatus FROM AccessMembership m JOIN AccessIdentity i ON i.id=m.identityId WHERE m.tenantId=? AND m.userId=?', workspace.tenantId, workspace.userId);
          if (binding && (binding.status !== 'ACTIVE' || binding.identityStatus !== 'ACTIVE')) continue;
          try { if (await workspaceUser(workspace)) await requestWorkspaceReset(workspace, workspace.email); }
          catch (error) { console.error('[stvoo-access] reset_delivery_failed', { tenantId: workspace.tenantId, code: recoveryFailureCode(error) }); }
        }
        return;
      }
      const [identity] = await db.$queryRawUnsafe("SELECT id,email FROM AccessIdentity WHERE email=? AND status='ACTIVE'", email);
      if (!identity) return;
      if (workspaceUser) {
        for (const workspace of await choices(identity.id)) {
          if (await workspaceUser(workspace)) { try { await requestWorkspaceReset(workspace, identity.email); } catch (error) { console.error('[stvoo-access] reset_delivery_failed', { tenantId: workspace.tenantId, code: recoveryFailureCode(error) }); } }
        }
        return;
      }
      const code = token();
      await db.$executeRawUnsafe('UPDATE AccessIdentity SET resetHash=?,resetExpiresAt=DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 30 MINUTE) WHERE id=?', sha256(code), identity.id);
      try { await sendReset(identity.email, code); } catch { console.error('[stvoo-access] reset_delivery_failed'); }
    },
    async resetPassword(code, password, ip) {
      if (workspaceUser) throw new AccessError('Please request a new password reset link.', 400);
      await throttle(`reset-confirm:${ip}`, 20, 30);
      if (!safeToken(code) || !passwordValid(password)) throw new AccessError('Use a valid reset link and a password of at least 8 characters.');
      let hash;
      try { hash = await passwords.hash(password); }
      catch (error) { if (error?.status === 429) throw Object.assign(new AccessError('Sign-in is busy. Please try again shortly.', 429), { retryAfter: 2 }); throw new AccessError('Central password service is temporarily unavailable.', 503); }
      await db.$transaction(async tx => {
        const [identity] = await tx.$queryRawUnsafe("SELECT id FROM AccessIdentity WHERE resetHash=? AND resetExpiresAt>CURRENT_TIMESTAMP(3) AND status='ACTIVE' FOR UPDATE", sha256(code));
        if (!identity) throw new AccessError('Reset link is invalid or expired.');
        await tx.$executeRawUnsafe('UPDATE AccessIdentity SET passwordHash=?,resetHash=NULL,resetExpiresAt=NULL WHERE id=?', hash, identity.id);
        await tx.$executeRawUnsafe('DELETE FROM AccessSession WHERE identityId=?', identity.id);
        await tx.$executeRawUnsafe('DELETE FROM AccessCode WHERE identityId=?', identity.id);
      });
    }
  };
}
