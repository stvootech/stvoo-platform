import { createHash, createHmac, timingSafeEqual, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const pkceChallenge = value => createHash('sha256').update(value).digest('base64url');
export const safeToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
// Carries only a pending OTP challenge, never credentials or a signed-in session.
// Its underlying challenge is single-use/cancellable in the central authority.
export function pendingLoginTicket(secret, pending, now=Date.now()) {
  const iv=randomBytes(12),key=createHash('sha256').update('pending-login-v1:'+secret).digest();
  const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from('stvoo-pending-login-v1'));
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify({...pending,issuedAt:now}),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url');
}
export function readPendingLoginTicket(secret,ticket,now=Date.now()) {
  try {
    if(typeof ticket!=='string'||ticket.length>1800||!/^[A-Za-z0-9_-]+$/.test(ticket))return null;
    const bytes=Buffer.from(ticket,'base64url'),key=createHash('sha256').update('pending-login-v1:'+secret).digest();
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAAD(Buffer.from('stvoo-pending-login-v1'));cipher.setAuthTag(bytes.subarray(12,28));
    const value=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8'));
    if(!Number.isSafeInteger(value.issuedAt)||value.issuedAt>now+5000||now-value.issuedAt>120000||!safeToken(value.otpChallenge)||!safeToken(value.state)||!safeToken(value.challenge)||!/^[A-Za-z0-9_-]{1,100}$/.test(value.tenantId||''))return null;
    return value;
  }catch{return null;}
}
export function sameSecret(a, b) {
  return typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
export function centralOrigin(value, production = true) {
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || (url.protocol !== 'https:' && !(production === false && url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw new Error('Invalid central login origin.');
  return url.origin;
}
export function exchangeProof(secret, stamp, body) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Configure the central exchange secret.');
  return createHmac('sha256', secret).update(`POST\n/api/access/exchange\n${stamp}\n${sha256(body)}`).digest('hex');
}
export function accountServiceProof(secret, stamp, path, body) {
  if(typeof secret!=='string'||secret.length<32)throw new Error('Configure the account service secret.');
  return createHmac('sha256',secret).update(`account-service-v1\nPOST\n${path}\n${stamp}\n${sha256(body)}`).digest('hex');
}
export function verifyAccountServiceProof(secret, stamp, path, body, proof, now=Date.now()) {
  return /^\d{13}$/.test(stamp||'')&&Math.abs(now-Number(stamp))<=30000&&/^[a-f0-9]{64}$/.test(proof||'')&&sameSecret(accountServiceProof(secret,stamp,path,body),proof);
}
export function verifyExchangeProof(secret, stamp, body, proof, now = Date.now()) {
  return /^\d{13}$/.test(stamp || '') && Math.abs(now - Number(stamp)) <= 30000 && /^[a-f0-9]{64}$/.test(proof || '') && sameSecret(exchangeProof(secret, stamp, body), proof);
}

export function workspaceLogoutTicket(secret, tenantId, userId, now = Date.now()) {
  if (typeof secret !== 'string' || secret.length < 32 || !/^[A-Za-z0-9_-]{1,100}$/.test(tenantId || '') || typeof userId !== 'string' || !userId || userId.length > 191) throw new Error('Invalid workspace logout request.');
  const payload = Buffer.from(JSON.stringify({ tenantId, userId, issuedAt: now })).toString('base64url');
  return payload + '.' + createHmac('sha256', secret).update('workspace-logout-v1:' + payload).digest('hex');
}

export function verifyWorkspaceLogoutTicket(secret, ticket, now = Date.now()) {
  try {
    if (typeof ticket !== 'string' || ticket.length > 1500) return null;
    const [payload, signature, ...extra] = ticket.split('.');
    if (extra.length || !/^[A-Za-z0-9_-]+$/.test(payload) || !/^[a-f0-9]{64}$/.test(signature || '')) return null;
    if (!sameSecret(signature, createHmac('sha256', secret).update('workspace-logout-v1:' + payload).digest('hex'))) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isSafeInteger(data.issuedAt) || data.issuedAt > now + 5000 || now - data.issuedAt > 60000 || !/^[A-Za-z0-9_-]{1,100}$/.test(data.tenantId || '') || typeof data.userId !== 'string' || !data.userId || data.userId.length > 191) return null;
    return { tenantId: data.tenantId, userId: data.userId };
  } catch { return null; }
}
