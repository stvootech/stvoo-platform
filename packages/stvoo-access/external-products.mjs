// Installed into the existing central account service. Product data stays
// behind its authenticated API; this module never opens a Modular database.
import { URL } from 'node:url';
/* global fetch, AbortSignal */
const productId = 'stvoo-modular';
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const canonical = (value, production) => {
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || (url.protocol !== 'https:' && !(production === false && ['localhost','127.0.0.1'].includes(url.hostname) && url.protocol === 'http:'))) throw new Error('Invalid product origin.');
  return url.origin;
};
const eligible = `FROM Workspace w JOIN Customer c ON c.id=w.customerId JOIN Product p ON p.id=w.productId
 JOIN Subscription s ON s.productId=w.productId AND s.workspaceId=w.externalId
 WHERE p.id='stvoo-modular' AND w.status='ACTIVE' AND c.status='ACTIVE' AND p.status='ACTIVE'
 AND s.status IN ('LEGACY','TRIAL','ACTIVE') AND (s.accessUntil IS NULL OR s.accessUntil>CURRENT_TIMESTAMP(3))`;
const select = 'SELECT w.externalId tenantId,w.origin,w.customerId clientId,c.name clientName,p.name productName,p.url serviceOrigin,p.serviceSecretKey ';

export function createExternalProducts({ db, env, fetcher = fetch }) {
  const enabled = env.CENTRAL_MODULAR_ENABLED === 'true';
  const production = env.NODE_ENV === 'production';
  async function rows(tenantId, client = db) {
    if (!enabled) return [];
    if (tenantId !== undefined && !safeId(tenantId)) return [];
    return client.$queryRawUnsafe(select + eligible + (tenantId ? ' AND w.externalId=?' : '') + ' ORDER BY w.externalId LIMIT 256', ...(tenantId ? [tenantId] : []));
  }
  async function allowedOrigin(row) {
    if(canonical(row.origin,production)===canonical(row.serviceOrigin,production))return true;
    if(env.ADMIN_MODULAR_DATABASE_ISOLATION!=='true')return false;
    const [domain]=await db.$queryRawUnsafe("SELECT d.hostname FROM ModularDomain d JOIN Workspace w ON w.id=d.workspaceId WHERE w.productId='stvoo-modular' AND w.externalId=? AND d.verifiedAt IS NOT NULL",row.tenantId);
    return !!domain&&row.origin==='https://'+domain.hostname;
  }
  function secret(row) {
    const value = env[row.serviceSecretKey];
    if (!value || value.length < 32 || value === env.CENTRAL_EXCHANGE_SECRET || value === env.CENTRAL_SESSION_SECRET) throw new Error('Use a unique Modular product service key.');
    return value;
  }
  async function request(row, action, data) {
    const origin = canonical(row.serviceOrigin, production);
    if (!await allowedOrigin(row)) throw new Error('Product workspace origin mismatch.');
    const response = await fetcher(origin + '/api/platform/identity', { method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { 'Content-Type':'application/json', Authorization:`Bearer ${secret(row)}` }, body: JSON.stringify({ action, workspaceId:row.tenantId, clientId:row.clientId, ...data }) });
    if (!response.ok) throw new Error('Product identity verification is unavailable.');
    const limit = action === 'mail-branding' ? 1_026_048 : 16384;
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Invalid product response.');
    const chunks = []; let size = 0;
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { await reader.cancel(); throw new Error('Invalid product response.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const text = Buffer.concat(chunks).toString('utf8');
    return JSON.parse(text);
  }
  function userRecord(value, email, userId) {
    if (!value || typeof value.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.id) || value.email !== email || (userId && value.id !== userId) || !/^[a-f0-9]{64}$/.test(value.stamp || '')) return null;
    return value;
  }
  function descriptor(row, user) { return { appId:productId, tenantId:row.tenantId, userId:user.id, email:user.email, name:`${row.productName} · ${row.clientName}`, origin:canonical(row.origin,production) }; }
  return {
    enabled,
    async ensureReady() {
      if (!enabled) return;
      const schemas = await db.$queryRawUnsafe("SELECT id,version FROM ProductAccessSchema WHERE id='stvoo-modular'");
      if (!schemas.length || schemas.some(schema => schema.version !== 1)) throw new Error('Apply the admin-only Modular account bridge upgrade before enabling it.');
      await db.$queryRawUnsafe('SELECT identityId,productId,tenantId,userId,status FROM ProductAccessMembership LIMIT 0');
      await db.$queryRawUnsafe('SELECT codeHash,productId,tenantId,userId,challenge,expiresAt,usedAt FROM ProductAccessCode LIMIT 0');
    },
    isProduct: workspace => workspace?.appId === productId,
    async mailBranding(workspace) {
      const [row] = await rows(workspace.tenantId);
      if (!row || canonical(row.origin,production) !== canonical(workspace.origin,production)) return null;
      const result = await request(row,'mail-branding',{});
      const branding = result?.branding;
      if (typeof branding?.name !== 'string' || branding.name.length > 60) return null;
      const logo = branding.logoDataUrl;
      return {name:branding.name,logoDataUrl:typeof logo==='string'&&logo.length<=1_024_025&&/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(logo)?logo:null};
    },
    async discover(email, { tenantId } = {}) {
      if (!enabled || typeof email !== 'string' || !email.includes('@')) return { users:[], unavailable:false };
      const users = []; let unavailable = false;
      for (const row of await rows(tenantId)) {
        try { const result = await request(row,'discover',{email}); if (!Array.isArray(result.users) || result.users.length > 1) throw new Error();
          for (const value of result.users) { const user = userRecord(value,email); if (!user) throw new Error(); users.push(descriptor(row,user)); }
        } catch { unavailable = true; }
      }
      return { users, unavailable };
    },
    async user(workspace, password, acceptInvitation = false, client = db) {
      const [row] = await rows(workspace.tenantId,client); if (!row) return null;
      if (canonical(workspace.origin,production) !== canonical(row.origin,production)) return null;
      const value = await request(row,'user',{email:workspace.email,userId:workspace.userId,acceptInvitation,...(password === undefined ? {} : {password})});
      return userRecord(value.user,workspace.email,workspace.userId);
    },
    async verifyEmail(workspace) {
      const [row] = await rows(workspace.tenantId); if (!row) throw new Error('Workspace unavailable.');
      const result = await request(row,'verify-email',{email:workspace.email,userId:workspace.userId});
      if (!userRecord(result.user,workspace.email,workspace.userId)) throw new Error('Workspace invitation could not be accepted.');
    },
    async choices(identityId, client = db) {
      if (!enabled) return [];
      const result = await client.$queryRawUnsafe(`SELECT m.userId,m.tenantId,i.email,w.origin,c.name clientName,p.name productName,p.url serviceOrigin
       FROM ProductAccessMembership m JOIN AccessIdentity i ON i.id=m.identityId
       JOIN Workspace w ON w.externalId=m.tenantId AND w.productId=m.productId
       JOIN Customer c ON c.id=w.customerId JOIN Product p ON p.id=w.productId
       JOIN Subscription s ON s.workspaceId=w.externalId AND s.productId=w.productId
       WHERE m.identityId=? AND m.productId='stvoo-modular' AND m.status='ACTIVE' AND i.status='ACTIVE' AND w.status='ACTIVE' AND c.status='ACTIVE' AND p.status='ACTIVE'
       AND s.status IN ('ACTIVE','TRIAL','LEGACY') AND (s.accessUntil IS NULL OR s.accessUntil>CURRENT_TIMESTAMP(3)) ORDER BY w.externalId`,identityId);
      const eligible=[];for(const row of result)if(await allowedOrigin(row))eligible.push(row);
      return eligible.map(row => ({...row,appId:productId,name:`${row.productName} · ${row.clientName}`}));
    },
    async link(tx, identity, user) {
      const [row] = await rows(user.tenantId,tx); if (!row) throw new Error('Workspace unavailable.');
      const [binding] = await tx.$queryRawUnsafe('SELECT m.*,i.status identityStatus FROM ProductAccessMembership m JOIN AccessIdentity i ON i.id=m.identityId WHERE m.productId=? AND m.tenantId=? AND m.userId=? FOR UPDATE',productId,user.tenantId,user.userId);
      if (binding && (binding.status !== 'ACTIVE' || binding.identityStatus !== 'ACTIVE')) return;
      const [membership] = await tx.$queryRawUnsafe('SELECT userId,status FROM ProductAccessMembership WHERE identityId=? AND productId=? AND tenantId=? FOR UPDATE',identity.id,productId,user.tenantId);
      if (membership && (membership.status !== 'ACTIVE' || membership.userId !== user.userId)) return;
      if (binding && binding.identityId !== identity.id) await tx.$executeRawUnsafe('DELETE FROM ProductAccessMembership WHERE identityId=? AND productId=? AND tenantId=? AND userId=?',binding.identityId,productId,user.tenantId,user.userId);
      if (!membership) await tx.$executeRawUnsafe("INSERT INTO ProductAccessMembership(identityId,productId,tenantId,userId,status) VALUES (?,?,?,?,'ACTIVE')",identity.id,productId,user.tenantId,user.userId);
    },
    async exchangeSecret(tenantId) {
      if (!enabled || !safeId(tenantId)) return null;
      const [row] = await db.$queryRawUnsafe("SELECT p.serviceSecretKey FROM Workspace w JOIN Product p ON p.id=w.productId WHERE p.id='stvoo-modular' AND w.externalId=?",tenantId);
      return row ? secret(row) : null;
    },
    async logoutDestination(tenantId) { const [row] = await rows(tenantId); return row ? canonical(row.origin,production) + '/' : null; },
  };
}
