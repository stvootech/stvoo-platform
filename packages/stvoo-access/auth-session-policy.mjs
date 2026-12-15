// App-independent policy. Browser entry points must not invent their own lifetime.
export const LOGIN_OTP_SECONDS = 600;
export const SESSION_IDLE_SECONDS = 10 * 60;
export const SESSION_HEARTBEAT_SECONDS = 2 * 60;
// Keep tracking tombstones through the longest JWT issued before this policy.
export const SESSION_RECORD_RETENTION_SECONDS = 30 * 86400;
export const MAX_SESSION_SECONDS = 15 * 86400;
export function loginSessionSeconds(remember = false) {
  return remember === true ? MAX_SESSION_SECONDS : 7 * 86400;
}
// Use the authority's absolute expiry when crossing an app/host boundary. A
// handoff must never renew a session or trust a browser-supplied remember flag.
export function sessionLifetime(expiresAt, now = Date.now()) {
  const expiry = typeof expiresAt === 'string' || expiresAt instanceof Date ? new Date(expiresAt).getTime() : NaN;
  const expiresAtSeconds = Math.floor(expiry / 1000);
  const maxAge = expiresAtSeconds - Math.floor(now / 1000);
  if (!Number.isSafeInteger(expiresAtSeconds) || maxAge <= 0 || maxAge > MAX_SESSION_SECONDS) throw new Error('Invalid account session expiry.');
  return { expiresAtSeconds, maxAge };
}

// Omit persistence attributes for unchecked logins. Server expiry remains bounded.
export function loginCookieLifetime(remember, maxAge) {
  return remember === true ? { maxAge } : {};
}

export function workspaceSessionDeadline(expiresAt, remember, now = Date.now()) {
  const hardExpiry = new Date(expiresAt).getTime();
  return new Date(remember === false ? Math.min(hardExpiry, now + SESSION_IDLE_SECONDS * 1000) : hardExpiry);
}
