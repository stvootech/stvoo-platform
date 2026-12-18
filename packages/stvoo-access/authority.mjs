import {BUSINESS_PRODUCT_SQL} from './business-product.mjs';
import {createExternalProducts} from './external-products.mjs';
import {centralOrigin,safeToken,sha256} from './central-protocol.mjs';
import {createCentralAccessStore,ACCESS_SESSION_EXPIRY_UTC_SQL} from './central-access-store.mjs';
import {createCentralAccessHandler} from './central-access-http.mjs';
import {createAccountIdentity} from './account-identity.mjs';
import {requireAccountIdentitySchema} from './account-identity-schema.mjs';
import {createAccountBrowserSession} from './account-browser-session.mjs';
export function centralStartupCode(error) {
  const codes = { P1000: 'CENTRAL_DATABASE_AUTH', P1001: 'CENTRAL_DATABASE_UNREACHABLE', P1003: 'CENTRAL_DATABASE_MISSING', P1010: 'CENTRAL_DATABASE_PERMISSION', P2010: 'CENTRAL_SCHEMA_QUERY_FAILED', ENOENT: 'CENTRAL_ASSET_MISSING', CENTRAL_SCHEMA_NOT_READY: 'CENTRAL_SCHEMA_NOT_READY', CENTRAL_HOST_RESERVED: 'CENTRAL_HOST_RESERVED' };
  return codes[error?.code] || 'CENTRAL_CONFIGURATION_INVALID';
}
export async function createAccountAuthority(env, { db, passwords, workspace, sendMail, recordEmailStatus, close = async () => {}, legacyWorkspacePasswords = false }) {
  const origin = centralOrigin(env.CENTRAL_LOGIN_ORIGIN, env.NODE_ENV === 'production');
  const workspaceAdapter=workspace;
  const workspaceRequest=(tenantId,task)=>workspaceAdapter.withRequest?workspaceAdapter.withRequest(tenantId,task):task();
  try {
    // Read through the registered workspace directory, not a manually seeded
    // owner-only identity list. Cache IDs/emails briefly, never password hashes
    // or password comparisons. Local credentials are always checked fresh below.
    const externalProducts = createExternalProducts({ db, env });
    await externalProducts.ensureReady();
    const directoryCache = new Map(), directoryPending = new Map();
    const discoverCrmWorkspaceUsers = async (identifier,{tenantId}={}) => {
      const tenants = await db.$queryRawUnsafe(`SELECT t.id,t.origin FROM Tenant t
        JOIN Workspace w ON w.externalId=t.id AND w.productId=${BUSINESS_PRODUCT_SQL}
        JOIN Customer c ON c.id=w.customerId JOIN Product p ON p.id=w.productId
        JOIN Subscription s ON s.workspaceId=w.id AND s.productId=w.productId
        WHERE t.status='ACTIVE' AND w.status='ACTIVE' AND c.status='ACTIVE' AND p.status='ACTIVE'
        AND s.status IN ('ACTIVE','TRIAL','LEGACY') AND (s.accessUntil IS NULL OR s.accessUntil>CURRENT_TIMESTAMP(3))
        AND EXISTS(SELECT 1 FROM TenantApp a WHERE a.tenantId=t.id AND a.appId='crm' AND a.status='ACTIVE')
        ${tenantId?'AND t.id=?':''} ORDER BY t.id`,...(tenantId?[tenantId]:[]));
      const key = sha256(identifier+JSON.stringify(tenants));
      const saved = directoryCache.get(key); if (saved && saved.until > Date.now()) return saved.value;
      if (directoryPending.has(key)) return directoryPending.get(key);
      if (directoryPending.size >= 2) throw Object.assign(new Error('Sign-in is busy.'), { status: 429 });
      const pending = (async () => {
        const users = []; let unavailable = false, cursor = 0;
        async function readNext() {
          while (cursor < tenants.length) {
            const tenant = tenants[cursor++];
            try {
              const address = new URL(centralOrigin(tenant.origin, env.NODE_ENV === 'production'));
              const [domain] = await db.$queryRawUnsafe('SELECT hostname FROM Domain WHERE hostname=? AND tenantId=? AND verifiedAt IS NOT NULL', address.hostname, tenant.id);
              if (!domain) continue;
              const rows = await workspace.discover(tenant,identifier,{legacyWorkspacePasswords});
              for (const user of rows) users.push({ tenantId: tenant.id, userId: user.id, email: user.email.toLowerCase().trim(), origin: address.origin });
            } catch { unavailable = true; }
          }
        }
        await Promise.all([readNext(), readNext()]);
        const value = { users, unavailable };
        directoryCache.set(key, { value, until: Date.now() + (unavailable ? 2000 : 30000) });
        while (directoryCache.size > 256) directoryCache.delete(directoryCache.keys().next().value);
        return value;
      })();
      directoryPending.set(key, pending);
      try { return await pending; } finally { directoryPending.delete(key); }
    };
    const discoverWorkspaceUsers = async (identifier,options={}) => {
      const crm=await discoverCrmWorkspaceUsers(identifier,options),external=await externalProducts.discover(identifier,options);
      return {users:[...crm.users,...external.users],unavailable:crm.unavailable||external.unavailable};
    };
    const legacyWorkspaceUser = async (workspace, password, acceptInvitation=false, client=db) => {
      if (externalProducts.isProduct(workspace)) return externalProducts.user(workspace,password,acceptInvitation,client);
      const address = centralOrigin(workspace.origin, env.NODE_ENV === 'production');
      const [domain] = await client.$queryRawUnsafe('SELECT hostname FROM Domain WHERE hostname=? AND tenantId=? AND verifiedAt IS NOT NULL', new URL(address).hostname, workspace.tenantId);
      if (!domain) return null;
      return workspaceAdapter.verify(workspace,password,acceptInvitation,passwords,client);
    };
    const requestWorkspaceReset = async (workspace, email) => {
      if(externalProducts.isProduct(workspace)) throw new Error('Use central account recovery for Modular.');
      return workspaceAdapter.requestReset(workspace,email);
    };
    let accounts;
    const workspaceUser = async (workspace,password,client=db) => {
      if(legacyWorkspacePasswords)return legacyWorkspaceUser(workspace,password,false,client);
      const user=await legacyWorkspaceUser(workspace,undefined,false,client);
      if(!user)return null;
      const credential=await accounts.credential(workspace.email,client);
      if(!credential?.passwordHash||credential.status!=='ACTIVE')return null;
      return {...user,stamp:sha256(credential.passwordHash+':'+credential.version)};
    };
    const store = createCentralAccessStore(db, { production: env.NODE_ENV === 'production', passwords, workspaceUser, discoverWorkspaceUsers, requestWorkspaceReset, sessionKey: env.CENTRAL_SESSION_SECRET, externalProducts });
    await store.ensureReady(new URL(origin).hostname);
    if(!legacyWorkspacePasswords) {
      await requireAccountIdentitySchema(db);
      const mail=async(kind,email,value,workspace,central=true)=>{
        return sendMail({kind,email,value,workspace,central,origin});
      };
      accounts=createAccountIdentity({db,passwords,secret:env.CENTRAL_SESSION_SECRET,discover:discoverWorkspaceUsers,verifyLegacy:legacyWorkspaceUser,
        linkIdentity:store.linkVerifiedIdentity,createSession:store.createVerifiedSession,
        sendOtp:(email,code,workspace,options)=>mail('otp',email,code,workspace,options?.central!==false),sendReset:(email,code,workspace,options)=>mail('reset',email,code,workspace,options?.central!==false),
        notifyChanged:(email,workspace,options)=>mail('changed',email,'',workspace,options?.central!==false),
        workspaceAllowed:async(_email,tenantId,users)=>{
          const workspace=users.find(user=>user.tenantId===tenantId);
          if(!workspace||!await legacyWorkspaceUser(workspace,undefined,true))return false;
          const [binding]=externalProducts.isProduct(workspace)?await db.$queryRawUnsafe("SELECT m.status,i.status identityStatus FROM ProductAccessMembership m JOIN AccessIdentity i ON i.id=m.identityId WHERE m.productId='stvoo-modular' AND m.tenantId=? AND m.userId=?",tenantId,workspace.userId):await db.$queryRawUnsafe('SELECT m.status,i.status identityStatus FROM AccessMembership m JOIN AccessIdentity i ON i.id=m.identityId WHERE m.tenantId=? AND m.userId=?',tenantId,workspace.userId);
          return !binding||(binding.status==='ACTIVE'&&binding.identityStatus==='ACTIVE');
        },
        verifyEmail:async (email,tenantId)=>{
          // Only a consumed email OTP/reset proof accepts invitations. Never
          // reactivate suspended/archived users or infer ownership from email.
          const {users}=await discoverWorkspaceUsers(email,{tenantId});
          for(const workspace of users){if(externalProducts.isProduct(workspace))await externalProducts.verifyEmail(workspace);else await workspaceAdapter.verifyEmail(workspace,email);}
        }});
      store.accountIdentity=accounts;
      const browserSessions=createAccountBrowserSession(db,env.CENTRAL_SESSION_SECRET);
      store.consumeWorkspaceBrowserSession=(code,verifier,sourceOrigin)=>browserSessions.consume(code,verifier,sourceOrigin);
      store.completeWorkspaceLogin=async(challenge,code,ip,flow,workspaceOrigin)=>{
        const session=await accounts.completeLogin(challenge,code,ip,{tenantId:flow.tenantId});
        const proof=await browserSessions.issue(session,flow,centralOrigin(workspaceOrigin,env.NODE_ENV==='production'));
        return {handoff:{action:origin+'/api/access/workspace-session',...proof}};
      };
      store.verifyAccountSession=async(proof,workspace)=>Boolean(await accounts.verifySession(proof.sessionHash,proof.identityId,proof.version)&&await store.hasWorkspaceMembership(proof.identityId,workspace.tenantId,workspace.userId));
      store.login=async()=>{throw new Error('Complete central account OTP verification before creating a session.');};
      const originalSession=store.session,originalAuthorize=store.authorize,originalRedeem=store.redeem;
      const binding=async sessionHash=>{const [row]=await db.$queryRawUnsafe('SELECT identityId,credentialVersion,rememberLogin FROM AccountSession WHERE tokenHash=?',sessionHash);return row;};
      store.session=async secret=>{
        if(typeof secret!=='string')return null;
        const row=await binding(sha256(secret));
        if(!row||!await accounts.verifySession(sha256(secret),row.identityId,row.credentialVersion))return null;
        const session=await originalSession(secret);
        return session?{...session,remember:Boolean(row.rememberLogin)}:null;
      };
      store.authorize=async(identityId,flow,secret)=>{
        if(!await store.session(secret))throw Object.assign(new Error('Sign in again.'),{status:401});
        const destination=await originalAuthorize(identityId,flow,secret),row=await binding(sha256(secret));
        await db.$executeRawUnsafe('INSERT INTO AccountHandoff(codeHash,sessionHash,identityId,credentialVersion,expiresAt) VALUES (?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 60 SECOND))',sha256(new URL(destination).searchParams.get('code')),sha256(secret),row.identityId,row.credentialVersion);
        return destination;
      };
      store.redeem=async input=>{
        const [handoff]=await db.$queryRawUnsafe(`SELECT h.*,${ACCESS_SESSION_EXPIRY_UTC_SQL} sessionExpiresAt,a.rememberLogin FROM AccountHandoff h JOIN AccessSession s ON s.tokenHash=h.sessionHash JOIN AccountSession a ON a.tokenHash=h.sessionHash WHERE h.codeHash=? AND h.expiresAt>CURRENT_TIMESTAMP(3) AND s.expiresAt>CURRENT_TIMESTAMP(3)`,sha256(input.code||''));
        if(!handoff||!await accounts.verifySession(handoff.sessionHash,handoff.identityId,handoff.credentialVersion))throw Object.assign(new Error('Account session expired.'),{code:'ACCOUNT_HANDOFF_EXPIRED'});
        const result=await originalRedeem(input);
        return {...result,remember:Boolean(handoff.rememberLogin),sessionExpiresAt:new Date(handoff.sessionExpiresAt).toISOString(),centralAccount:{identityId:handoff.identityId,sessionHash:handoff.sessionHash,version:handoff.credentialVersion}};
      };
    }
    return { handle: createCentralAccessHandler({ store, env }), redeem: input => workspaceRequest(input.tenantId,()=>store.redeem(input)), recordEmailStatus:event=>recordEmailStatus(event),
      beginWorkspaceLogin:async(input,flow)=>{
        if(!accounts||!safeToken(flow?.state)||!safeToken(flow?.challenge)||!/^[A-Za-z0-9_-]{1,100}$/.test(flow?.tenantId||''))throw new Error('Invalid workspace sign-in.');
        const pending=await workspaceRequest(flow.tenantId,()=>accounts.startLogin(input.email,input.password,input.ip,{remember:input.remember===true,tenantId:flow.tenantId}));
        return pending;
      },
      resendWorkspaceLogin:(challenge,ip,tenantId)=>workspaceRequest(tenantId,()=>accounts.resend(challenge,ip,{tenantId})),
      cancelWorkspaceLogin:challenge=>accounts.cancel(challenge),
      completeWorkspaceLogin:(challenge,code,ip,flow,workspaceOrigin)=>workspaceRequest(flow.tenantId,()=>store.completeWorkspaceLogin(challenge,code,ip,flow,workspaceOrigin)),
      verify:async(proof,workspace)=>Boolean(accounts&&await accounts.verifySession(proof.sessionHash,proof.identityId,proof.version)&&(!workspace||await store.hasWorkspaceMembership(proof.identityId,workspace.tenantId,workspace.userId))),
      changePassword:(email,currentPassword,newPassword,options)=>accounts.changePassword(email,currentPassword,newPassword,options),
      requestReset:(identifier,ip,options)=>accounts.requestReset(identifier,ip,options),
      validReset:token=>accounts.validReset(token),
      resetPassword:(token,password,ip,options)=>accounts.resetPassword(token,password,ip,options),
      async close() { await close(); } };
  } catch (error) { await close(); throw error; }
}
