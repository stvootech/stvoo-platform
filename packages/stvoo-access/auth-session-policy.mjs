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

/** One bounded request per tab; no unload logout, because other tabs share the cookie. */
export function startSessionHeartbeat(browser = window, fetcher = fetch) {
  let disposed = false, busy = false;
  const controller = new AbortController();
  async function ping() {
    if (disposed || busy) return;
    busy = true;
    try {
      const response = await fetcher('/api/auth/heartbeat', {
        method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
      });
      if (!disposed && response.status === 401) {
        stop();
        browser.location.replace('/?sessionExpired=1');
      }
    } catch {
      // A network failure is not proof of logout. Retry at the normal interval.
    } finally { busy = false; }
  }
  const wake = () => { void ping(); };
  const visible = () => { if (browser.document.visibilityState === 'visible') wake(); };
  const timer = browser.setInterval(wake, SESSION_HEARTBEAT_SECONDS * 1000);
  function stop() {
    if (disposed) return;
    disposed = true;
    controller.abort();
    browser.clearInterval(timer);
    browser.removeEventListener('pageshow', wake);
    browser.removeEventListener('online', wake);
    browser.document.removeEventListener('visibilitychange', visible);
  }
  browser.addEventListener('pageshow', wake);
  browser.addEventListener('online', wake);
  browser.document.addEventListener('visibilitychange', visible);
  wake();
  return stop;
}
