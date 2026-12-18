import { LOGIN_OTP_SECONDS, MAX_SESSION_SECONDS, loginCookieLifetime, loginSessionSeconds, sessionLifetime } from './auth-session-policy.mjs';
import { AccessError } from './central-access-store.mjs';
import { centralOrigin, safeToken, sha256, verifyExchangeProof, verifyWorkspaceLogoutTicket, verifyAccountServiceProof, readPendingLoginTicket } from './central-protocol.mjs';
import { randomUUID } from 'node:crypto';

// Never log raw database errors: their messages and metadata can contain SQL,
// credentials or account details. Only these fixed categories leave the handler.
export function accessFailureCode(error) {
  const codes = { ACCOUNT_HANDOFF_DECRYPTION: 'HANDOFF_DECRYPTION_FAILED', P1000: 'DATABASE_AUTH', P1001: 'DATABASE_UNREACHABLE', P1002: 'DATABASE_TIMEOUT', P1008: 'DATABASE_TIMEOUT', P1010: 'DATABASE_PERMISSION', P2021: 'DATABASE_TABLE_MISSING', P2022: 'DATABASE_COLUMN_MISSING', P2024: 'DATABASE_POOL_TIMEOUT', P2028: 'DATABASE_TRANSACTION_FAILED' };
  if (Object.hasOwn(codes, error?.code)) return codes[error.code];
  if (error?.code === 'P2010') {
    const sql = { '1142': 'DATABASE_PERMISSION', '1143': 'DATABASE_PERMISSION', '1146': 'DATABASE_TABLE_MISSING', '1054': 'DATABASE_COLUMN_MISSING', '1040': 'DATABASE_CONNECTION_LIMIT', '1205': 'DATABASE_LOCK_TIMEOUT', '1213': 'DATABASE_DEADLOCK' };
    const code = String(error?.meta?.code);
    return Object.hasOwn(sql, code) ? sql[code] : 'DATABASE_QUERY_FAILED';
  }
  return 'UNEXPECTED_FAILURE';
}

async function readBody(request) {
  let body = ''; for await (const chunk of request) { body += chunk.toString('utf8'); if (Buffer.byteLength(body) > 16384) throw new AccessError('Request is too large.', 413); } return body;
}
function cookieValue(request, name) {
  const matches = String(request.headers.cookie || '').split(';').map(part => part.trim()).filter(part => part.startsWith(name + '='));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : null;
}
function authorizationParams(params) {
  const tenantId = params.get('tenantId'), state = params.get('state'), challenge = params.get('challenge');
  if (!tenantId && !state && !challenge) return null;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(tenantId || '') || !safeToken(state) || !safeToken(challenge)) throw new AccessError('Invalid workspace sign-in request.');
  return { tenantId, state, challenge };
}

// Backend only. All public forms are the existing Next.js auth pages/components.
export function createCentralAccessHandler({ store, env = process.env }) {
  const production = env.NODE_ENV === 'production', origin = centralOrigin(env.CENTRAL_LOGIN_ORIGIN, production), hostname = new URL(origin).host;
  if (typeof env.CENTRAL_SESSION_SECRET !== 'string' || env.CENTRAL_SESSION_SECRET.length < 32 || env.CENTRAL_SESSION_SECRET === env.CENTRAL_EXCHANGE_SECRET) throw new Error('Use separate strong session and exchange secrets.');
  if (!env.CENTRAL_EXCHANGE_SECRET || env.CENTRAL_EXCHANGE_SECRET.length < 32) throw new Error('Configure the exchange secret.');
  const sessionName = production ? '__Host-stvoo_access' : 'stvoo_access';
  const handoffName = production ? '__Host-stvoo_access_handoff' : 'stvoo_access_handoff';
  const otpName = production ? '__Host-stvoo_account_otp' : 'stvoo_account_otp';
  function writeCookie(response, name, value, maxAge) { const old = response.getHeader('Set-Cookie') || []; response.setHeader('Set-Cookie', [...(Array.isArray(old) ? old : [old]), `${name}=${value}; Path=/; HttpOnly; SameSite=Lax${maxAge === undefined ? '' : '; Max-Age='+maxAge}${production ? '; Secure' : ''}`]); }
  function setCookie(response, value, maxAge) { writeCookie(response, sessionName, value, maxAge); }
  function redirect(response, location) { response.writeHead(303, { Location: location }); response.end(); }
  function json(response, data, status = 200) { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(JSON.stringify(data)); }
  return async function handle(request, response) {
    let stage = 'request', verifiedWorkspace;
    response.setHeader('Cache-Control', 'private, no-store'); response.setHeader('Vary', 'Host, Cookie'); response.setHeader('Referrer-Policy', 'no-referrer'); response.setHeader('X-Content-Type-Options', 'nosniff'); response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    try {
      if (String(request.headers.host || '').toLowerCase() !== hostname) throw new AccessError('Page not found.', 404);
      const url = new URL(request.url, origin); if (url.origin !== origin) throw new AccessError('Page not found.', 404);
      const secret = cookieValue(request, sessionName);
      if (request.method === 'POST') {
        const body = await readBody(request);
        if(url.pathname==='/api/access/workspace-session') {
          if(!store.consumeWorkspaceBrowserSession||!String(request.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))throw new AccessError('Invalid sign-in continuation.',422);
          const input=new URLSearchParams(body);
          if(input.getAll('code').length!==1||input.getAll('verifier').length!==1)throw new AccessError('Invalid sign-in continuation.',422);
          stage='workspace-handoff';
          const pending=await store.consumeWorkspaceBrowserSession(input.get('code'),input.get('verifier'),request.headers.origin);
          verifiedWorkspace={origin:request.headers.origin,tenantId:pending.flow.tenantId};
          stage='workspace-session';
          const identity=await store.session(pending.session.token);
          if(!identity)throw new AccessError('Account session expired.',401);
          stage='workspace-authorization';
          const destination=await store.authorize(identity.id,pending.flow,pending.session.token);
          stage='workspace-response';
          setCookie(response,pending.session.token,loginCookieLifetime(identity.remember,sessionLifetime(identity.expiresAt).maxAge).maxAge);
          writeCookie(response,handoffName,sha256(pending.session.token),MAX_SESSION_SECONDS);writeCookie(response,otpName,'',0);
          redirect(response,destination);return;
        }
        if (!String(request.headers['content-type'] || '').startsWith('application/json')) throw new AccessError('Enter valid login details.', 422);
        if(url.pathname==='/api/access/session') {
          const requestedWorkspace=(()=>{try{return JSON.parse(body)?.workspace?.tenantId;}catch{return null;}})();
          const serviceSecret=await store.exchangeSecret?.(requestedWorkspace)||env.CENTRAL_EXCHANGE_SECRET;
          if(!store.verifyAccountSession||!verifyAccountServiceProof(serviceSecret,request.headers['x-stvoo-access-time'],url.pathname,body,request.headers['x-stvoo-access-proof']))throw new AccessError('Account verification unavailable.',401);
          let data;try{data=JSON.parse(body);}catch{throw new AccessError('Invalid request.',422);}
          if(!data||typeof data.workspace?.tenantId!=='string'||typeof data.workspace?.userId!=='string'||typeof data.proof?.identityId!=='string'||!/^[a-f0-9]{64}$/.test(data.proof?.sessionHash||'')||!Number.isSafeInteger(data.proof?.version))throw new AccessError('Invalid request.',422);
          json(response,{valid:await store.verifyAccountSession(data.proof,data.workspace)});return;
        }
        if (url.pathname === '/api/access/exchange') {
          const requestedWorkspace=(()=>{try{return JSON.parse(body)?.tenantId;}catch{return null;}})();
          const serviceSecret=await store.exchangeSecret?.(requestedWorkspace)||env.CENTRAL_EXCHANGE_SECRET;
          if (!verifyExchangeProof(serviceSecret, request.headers['x-stvoo-access-time'], body, request.headers['x-stvoo-access-proof'])) throw new AccessError('Sign-in could not be completed.', 401);
          let input; try { input = JSON.parse(body); } catch { throw new AccessError(); }
          json(response, await store.redeem(input)); return;
        }
        // Same-origin JSON is sent by the SAME LoginForm and recovery page as CRM.
        // Reject browser cross-origin requests; do not expose CORS or form POSTs.
        if (request.headers.origin !== origin) throw new AccessError('Please reload the form and try again.', 403);
        let data; try { data = JSON.parse(body); } catch { throw new AccessError('Enter valid login details.', 422); }
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AccessError('Enter valid login details.', 422);
        const ip = request.socket.remoteAddress || 'unknown';
        if (url.pathname === '/api/auth/login') {
          const flow = authorizationParams(url.searchParams);
          if(store.accountIdentity) {
            const account=store.accountIdentity,challenge=cookieValue(request,otpName);
            if(data.cancelOtp){await account.cancel(challenge);writeCookie(response,otpName,'',0);json(response,{ok:true});return;}
            if(data.resendOtp){json(response,await account.resend(challenge,ip));return;}
            if(data.otp!==undefined){
              const completed=await account.completeLogin(challenge,data.otp,ip);
              const identity=await store.session(completed.token);
              if(!identity)throw new AccessError('Account session expired.',401);
              setCookie(response,completed.token,loginCookieLifetime(identity.remember,sessionLifetime(identity.expiresAt).maxAge).maxAge);writeCookie(response,otpName,'',0);writeCookie(response,handoffName,'',0);
              json(response,{redirectTo:flow?'/authorize?'+new URLSearchParams(flow):'/api/access/continue'});return;
            }
            if(typeof data.email!=='string'||data.email.length<2||data.email.length>191||typeof data.password!=='string'||(data.remember!==undefined&&typeof data.remember!=='boolean'))throw new AccessError('Enter valid login details.',422);
            if(challenge)await account.cancel(challenge);
            const pending=await account.startLogin(data.email,data.password,ip,{remember:data.remember===true});
            writeCookie(response,otpName,pending.challenge,LOGIN_OTP_SECONDS);
            const {challenge:_challenge,...publicResult}=pending;json(response,publicResult);return;
          }
          if (typeof data.email !== 'string' || data.email.length < 2 || data.email.length > 191 || typeof data.password !== 'string' || data.password.length < 8 || (data.remember !== undefined && typeof data.remember !== 'boolean')) throw new AccessError('Enter valid login details.', 422);
          const remember = data.remember === true;
          const token = await store.login(data.email, data.password, ip, { remember });
          setCookie(response, token, loginCookieLifetime(remember,loginSessionSeconds(remember)).maxAge);
          writeCookie(response, handoffName, '', 0);
          json(response, { redirectTo: flow ? '/authorize?' + new URLSearchParams(flow) : '/api/access/continue' }); return;
        }
        if (url.pathname === '/api/auth/logout') { await store.logout(secret); if(store.accountIdentity)await store.accountIdentity.cancel(cookieValue(request,otpName)); setCookie(response, '', 0); writeCookie(response,otpName,'',0); writeCookie(response, handoffName, '', 0); json(response, { redirectTo: '/' }); return; }
        if (url.pathname === '/api/auth/forgot-password') {
          if (typeof data.identifier !== 'string' || data.identifier.length < 2 || data.identifier.length > 191) throw new AccessError('Enter a username or email.', 422);
          if(store.accountIdentity)await store.accountIdentity.requestReset(data.identifier,ip);
          else await store.requestReset(data.identifier, ip);
          json(response, { message: 'If this account exists, a password reset email will be sent.' }); return;
        }
        if (url.pathname === '/api/auth/reset-password') {
          if(!store.accountIdentity)throw new AccessError('Reset link has expired or is invalid.',400);
          await store.accountIdentity.resetPassword(data.token,data.password,ip);setCookie(response,'',0);writeCookie(response,otpName,'',0);json(response,{ok:true});return;
        }
        throw new AccessError('Page not found.', 404);
      }
      if (request.method !== 'GET') throw new AccessError('Method not allowed.', 405);
      if(url.pathname==='/api/access/workspace-login') {
        const pending=readPendingLoginTicket(env.CENTRAL_SESSION_SECRET,url.searchParams.get('ticket'));
        if(!store.accountIdentity||!pending)throw new AccessError('Sign-in expired. Please try again.',401);
        writeCookie(response,otpName,pending.otpChallenge,LOGIN_OTP_SECONDS);
        redirect(response,'/?'+new URLSearchParams({tenantId:pending.tenantId,state:pending.state,challenge:pending.challenge,centralOtp:'1'}));return;
      }
      if (url.pathname === '/api/auth/reset-password') {
        const valid=store.accountIdentity?await store.accountIdentity.validReset(url.searchParams.get('token')):false;
        json(response,valid?{valid:true}:{valid:false,error:'Reset link has expired or is invalid.'},valid?200:400);return;
      }
      const session = await store.session(secret);
      if (url.pathname === '/api/access/workspace-logout') {
        const rawTicket=url.searchParams.get('ticket');
        let ticketWorkspace=null;try{ticketWorkspace=JSON.parse(Buffer.from(String(rawTicket||'').split('.')[0],'base64url').toString('utf8')).tenantId;}catch{}
        const serviceSecret=await store.exchangeSecret?.(ticketWorkspace)||env.CENTRAL_EXCHANGE_SECRET;
        const ticket = verifyWorkspaceLogoutTicket(serviceSecret, rawTicket);
        if (!ticket) throw new AccessError('Sign-out link expired or is invalid. Please sign out from this page.', 400);
        if (session) {
          // A ticket from another workspace account must not sign this account out.
          await store.logoutWorkspace(secret, ticket);
        }
        setCookie(response, '', 0); writeCookie(response, handoffName, '', 0);
        if(store.accountIdentity)await store.accountIdentity.cancel(cookieValue(request,otpName));writeCookie(response,otpName,'',0);
        let destination = '/';
        try { destination = await store.workspaceLogoutDestination(ticket.tenantId) || destination; }
        catch { /* Revocation succeeds even if the primary domain cannot be resolved. */ }
        redirect(response, destination); return;
      }
      if (url.pathname === '/api/auth/workspaces') {
        if (!session) throw new AccessError('Please sign in again.', 401);
        const workspaces = await store.choices(session.id, secret);
        json(response, { email: session.email, workspaces: workspaces.map(({ name, origin, tenantId, appId }) => ({ name, href: origin + '/api/auth/central/start' + (appId==='stvoo-modular'?'?workspace='+encodeURIComponent(tenantId):'') })) }); return;
      }
      if (url.pathname === '/authorize') {
        const flow = authorizationParams(url.searchParams); if (!flow) throw new AccessError();
        if (!session) { redirect(response, '/?' + new URLSearchParams(flow)); return; }
        const destination = await store.authorize(session.id, flow, secret);
        // One automatic handoff per credential entry. Returning after closing
        // an unfinished OTP tab must not silently issue another OTP/code.
        writeCookie(response, handoffName, sha256(secret), MAX_SESSION_SECONDS);
        redirect(response, destination); return;
      }
      if (url.pathname === '/api/access/continue' && !session) { redirect(response, '/'); return; }
      if (url.pathname === '/' || url.pathname === '/api/access/continue') {
        if (!session) throw new AccessError('Please sign in again.', 401);
        const workspaces = await store.choices(session.id, secret);
        const attempted = cookieValue(request, handoffName) === sha256(secret);
        redirect(response, workspaces.length === 1 && !attempted ? workspaces[0].origin + '/api/auth/central/start' + (workspaces[0].appId==='stvoo-modular'?'?workspace='+encodeURIComponent(workspaces[0].tenantId):'') : '/workspaces'); return;
      }
      throw new AccessError('Page not found.', 404);
    } catch (error) {
      if (response.headersSent) { response.destroy(); return; }
      const expected = error instanceof AccessError, status = expected ? error.status : 503;
      if(verifiedWorkspace&&stage==='workspace-authorization'&&status===403){
        console.warn('[stvoo-access] workspace_authorization_denied',{tenantId:verifiedWorkspace.tenantId});
        redirect(response,centralOrigin(verifiedWorkspace.origin,production)+'/?centralError=1');return;
      }
      if (status === 429) response.setHeader('Retry-After', String(Math.max(1, Math.min(86400, Number(error.retryAfter) || 900))));
      const reference = expected ? undefined : randomUUID();
      if (!expected) console.error('[stvoo-access] request_failed', JSON.stringify({ reference, stage, code: accessFailureCode(error) }));
      json(response, { error: expected ? error.message : 'Sign-in is temporarily unavailable. Please try again shortly.', ...(!expected && { reference }) }, status);
    }
  };
}
