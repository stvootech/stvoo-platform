import { randomBytes, randomInt, randomUUID, createHmac } from 'node:crypto';
import { sha256, sameSecret, safeToken } from './central-protocol.mjs';
import { AccessError } from './central-access-store.mjs';
import { recoveryFailureCode } from './recovery-diagnostics.mjs';

const normalize = value => String(value || '').trim().toLowerCase();
const validPassword = value => typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72;
const token = () => randomBytes(32).toString('base64url');

/** App-independent credential/OTP/recovery authority. Business roles stay in adapters. */
export function createAccountIdentity({ db, passwords, secret, discover, verifyLegacy, linkIdentity, createSession, sendOtp, sendReset, notifyChanged, verifyEmail, workspaceAllowed }) {
  if(typeof secret!=='string'||secret.length<32)throw new Error('Use a strong shared account session secret.');
  const otpHash = (challenge, code) => createHmac('sha256',secret).update(`account-otp-v1:${challenge}:${code}`).digest('hex');
  async function credential(email, client=db) {
    const [row]=await client.$queryRawUnsafe('SELECT i.id,i.email,i.status,c.passwordHash,c.version FROM AccessIdentity i LEFT JOIN AccountCredential c ON c.identityId=i.id WHERE i.email=?',normalize(email));
    return row || null;
  }
  async function throttle(key,limit,minutes=15) {
    const hash=sha256('account:'+key);
    await db.$executeRawUnsafe('INSERT INTO AccessRate(keyHash,hits,resetAt) VALUES (?,1,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL ? MINUTE)) ON DUPLICATE KEY UPDATE hits=IF(resetAt<=CURRENT_TIMESTAMP(3),1,hits+1),resetAt=IF(resetAt<=CURRENT_TIMESTAMP(3),VALUES(resetAt),resetAt)',hash,minutes);
    const [row]=await db.$queryRawUnsafe('SELECT hits,GREATEST(1,TIMESTAMPDIFF(SECOND,CURRENT_TIMESTAMP(3),resetAt)) retryAfter FROM AccessRate WHERE keyHash=?',hash);
    if(Number(row.hits)>limit) throw Object.assign(new AccessError('Too many attempts. Please try again later.',429),{retryAfter:Number(row.retryAfter)});
  }
  async function usersFor(email,tenantId) {
    const result=await discover(email,{tenantId});
    const candidates=result.users.filter(user=>normalize(user.email)===email);
    // Two local accounts with the same email in one app/workspace require
    // an administrator to resolve them, not an arbitrary first-row choice.
    const keys=candidates.map(user=>`${user.appId || 'crm'}:${user.tenantId}`);
    if(new Set(keys).size!==keys.length) throw new AccessError('Duplicate accounts in a workspace need administrator review.',409);
    return candidates;
  }
  async function resolveEmail(identifier,password,tenantId) {
    identifier=normalize(identifier);
    if(identifier.includes('@'))return identifier;
    const directory=await discover(identifier,{tenantId}),verified=[];
    for(const candidate of directory.users) {
      const account=await credential(candidate.email);
      if(account?.passwordHash ? await passwords.compare(password,account.passwordHash) : await verifyLegacy(candidate,password))verified.push(normalize(candidate.email));
    }
    const emails=[...new Set(verified)];
    if(emails.length!==1)throw new AccessError(emails.length?'Please use your email address.':'Invalid email or password.',emails.length?422:401);
    return emails[0];
  }
  async function startLogin(identifier,password,ip,{remember=false,tenantId}={}) {
    const startedAt=Date.now();
    await throttle('login-ip:'+ (tenantId??'_central')+':'+ip,50);
    await throttle('login-id:'+normalize(identifier),8);
    if(!validPassword(password))throw new AccessError('Use a password of 8–72 bytes.',422);
    const email=await resolveEmail(identifier,password,tenantId),account=await credential(email);
    if(account && account.status!=='ACTIVE')throw new AccessError('Invalid email or password.',401);
    const users=await usersFor(email,tenantId),directoryDone=Date.now();
    let valid=false;
    if(account?.passwordHash)valid=await passwords.compare(password,account.passwordHash);
    else for(const candidate of users) { if(await verifyLegacy(candidate,password)) {valid=true;break;} }
    if(!valid||!users.length||(tenantId&&!users.some(user=>user.tenantId===tenantId)))throw new AccessError('Invalid credentials or no access to this workspace.',401);
    if(tenantId&&workspaceAllowed&&!await workspaceAllowed(email,tenantId,users))throw new AccessError('Invalid credentials or no access to this workspace.',401);
    await db.$executeRawUnsafe('DELETE FROM AccountChallenge WHERE expiresAt<CURRENT_TIMESTAMP(3) LIMIT 100');
    const challenge=token(),code=String(randomInt(0,1000000)).padStart(6,'0');
    const pendingHash=account?.passwordHash || await passwords.hash(password);
    await db.$executeRawUnsafe('INSERT INTO AccountChallenge(tokenHash,email,intent,codeHash,passwordHash,rememberLogin,expiresAt) VALUES (?,?,?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 10 MINUTE))',sha256(challenge),email,account?.passwordHash?'LOGIN':'ENROLL',otpHash(challenge,code),pendingHash,remember);
    const mailStarted=Date.now();
    try{await sendOtp(email,code,users[0],{central:!tenantId});}catch(error){console.error('[stvoo-account] otp_delivery_failed',{code:recoveryFailureCode(error)});await db.$executeRawUnsafe('DELETE FROM AccountChallenge WHERE tokenHash=?',sha256(challenge));throw new AccessError('Unable to send the login code. Please try again shortly.',503);}
    return {challenge,requiresOtp:true,message:'A login code has been sent to your email.',otpRequestsRemaining:3,timings:{directoryMs:directoryDone-startedAt,credentialMs:mailStarted-directoryDone,mailMs:Date.now()-mailStarted,totalMs:Date.now()-startedAt}};
  }
  async function consumeChallenge(challenge,code,intents) {
    if(!safeToken(challenge))throw new AccessError('Login code expired. Please sign in again.',401);
    // Failed attempts must commit: throwing inside the transaction would roll
    // back their counter and allow unlimited OTP guesses.
    const result=await db.$transaction(async tx=>{
      const [row]=await tx.$queryRawUnsafe('SELECT * FROM AccountChallenge WHERE tokenHash=? AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3) FOR UPDATE',sha256(challenge));
      if(!row||!intents.includes(row.intent)||row.attempts>=5)return null;
      if(code!==null&&!sameSecret(row.codeHash,otpHash(challenge,code))){await tx.$executeRawUnsafe('UPDATE AccountChallenge SET attempts=attempts+1 WHERE tokenHash=?',sha256(challenge));return null;}
      await tx.$executeRawUnsafe('UPDATE AccountChallenge SET usedAt=CURRENT_TIMESTAMP(3) WHERE tokenHash=?',sha256(challenge));return row;
    });
    if(!result)throw new AccessError('Code or reset link is invalid or expired.',401);
    return result;
  }
  async function installCredential(email,hash,{enrollOnly=false,expectedHash,verifiedUsers}={}) {
    const users=verifiedUsers??await usersFor(email);
    if(!users.length)throw new AccessError('Workspace access is unavailable.',403);
    const identity=await linkIdentity(email,users);
    await db.$transaction(async tx=>{
      const [existing]=await tx.$queryRawUnsafe('SELECT * FROM AccountCredential WHERE identityId=? FOR UPDATE',identity.id);
      if(existing&&enrollOnly)throw new AccessError('Your account was already set up. Please sign in again.',409);
      if(expectedHash&&!sameSecret(existing?.passwordHash,expectedHash))throw new AccessError('Your password changed. Please sign in again.',409);
      if(existing)await tx.$executeRawUnsafe('UPDATE AccountCredential SET passwordHash=?,version=version+1,updatedAt=CURRENT_TIMESTAMP(3) WHERE identityId=?',hash,identity.id);
      else await tx.$executeRawUnsafe('INSERT INTO AccountCredential(identityId,passwordHash,emailVerifiedAt) VALUES (?,?,CURRENT_TIMESTAMP(3))',identity.id,hash);
      await tx.$executeRawUnsafe('DELETE FROM AccessSession WHERE identityId=?',identity.id);
      await tx.$executeRawUnsafe('DELETE FROM AccessCode WHERE identityId=?',identity.id);
      await tx.$executeRawUnsafe('DELETE FROM AccountChallenge WHERE email=?',email);
      await tx.$executeRawUnsafe('INSERT INTO Audit(id,actor,action,target,detail) VALUES (?,?,?,?,?)',randomUUID(),'account-identity',existing?'ACCOUNT_PASSWORD_CHANGED':'ACCOUNT_ENROLLED',identity.id,JSON.stringify({sessionsRevoked:true}));
    });
    return identity;
  }
  async function completeLogin(challenge,code,_ip,{tenantId}={}) {
    // consumeChallenge enforces five failures, expiry and one-time use in the database.
    // A reverse proxy may present the same IP for many unrelated OTP challenges.
    if(!/^\d{6}$/.test(code||''))throw new AccessError('Enter the six-digit login code.',422);
    const row=await consumeChallenge(challenge,code,['LOGIN','ENROLL']);
    const pendingAccount=await credential(row.email);
    if(pendingAccount&&pendingAccount.status!=='ACTIVE')throw new AccessError('Account unavailable.',403);
    let requestedWorkspace;
    if(tenantId){
      const scoped=await usersFor(row.email,tenantId);
      requestedWorkspace=scoped.find(user=>user.tenantId===tenantId);
      if(!requestedWorkspace||(workspaceAllowed&&!await workspaceAllowed(row.email,tenantId,scoped)))
        throw new AccessError('Workspace access is unavailable.',403);
    }
    if(verifyEmail)await verifyEmail(row.email,tenantId);
    // Direct workspace sign-in grants only that workspace. Web discovers all eligible memberships.
    const users=requestedWorkspace?[requestedWorkspace]:await usersFor(row.email);
    if(row.intent==='ENROLL')await installCredential(row.email,row.passwordHash,{enrollOnly:true,verifiedUsers:users});
    const account=await credential(row.email);
    if(!account?.passwordHash||account.status!=='ACTIVE')throw new AccessError('Account unavailable.',403);
    if(!sameSecret(account.passwordHash,row.passwordHash))throw new AccessError('Your password changed. Please sign in again.',401);
    const session=await createSession(row.email,users,Boolean(row.rememberLogin),tenantId);
    await db.$executeRawUnsafe('INSERT INTO AccountSession(tokenHash,identityId,credentialVersion,rememberLogin) VALUES (?,?,?,?)',sha256(session),account.id,account.version,Boolean(row.rememberLogin));
    return {token:session,remember:Boolean(row.rememberLogin)};
  }
  async function resend(challenge,_ip,{tenantId}={}) {
    if(!safeToken(challenge))throw new AccessError('Login code expired. Please sign in again.',401);
    // The issued challenge already enforces a cooldown and a durable three-resend cap.
    const code=String(randomInt(0,1000000)).padStart(6,'0');
    const row=await db.$transaction(async tx=>{
      const [row]=await tx.$queryRawUnsafe("SELECT * FROM AccountChallenge WHERE tokenHash=? AND intent IN ('LOGIN','ENROLL') AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3) FOR UPDATE",sha256(challenge||''));
      if(!row||row.sends>=4||row.attempts>=5)throw new AccessError('Request a fresh login code.',429);
      if(Date.now()-new Date(row.sentAt).getTime()<30000)throw Object.assign(new AccessError('Wait before requesting another code.',429),{retryAfter:30});
      await tx.$executeRawUnsafe('UPDATE AccountChallenge SET codeHash=?,sends=sends+1,sentAt=CURRENT_TIMESTAMP(3) WHERE tokenHash=?',otpHash(challenge,code),sha256(challenge));return row;
    });
    const users=await usersFor(row.email,tenantId);if(!users.length||(tenantId&&!users.some(user=>user.tenantId===tenantId)))throw new AccessError('Account unavailable.',403);
    if(tenantId&&workspaceAllowed&&!await workspaceAllowed(row.email,tenantId,users))throw new AccessError('Workspace access is unavailable.',403);
    try{await sendOtp(row.email,code,users[0],{central:!tenantId});}catch{throw new AccessError('Unable to send the login code.',503);}
    return {requiresOtp:true,message:'A new login code has been sent.',otpRequestsRemaining:3-row.sends};
  }
  async function requestReset(identifier,ip,{tenantId}={}) {
    await throttle('reset-ip:'+ip,12,30);await throttle('reset-id:'+normalize(identifier),3,30);
    const directory=await discover(normalize(identifier),{tenantId});
    const emails=[...new Set(directory.users.map(user=>normalize(user.email)))];
    // Ambiguous usernames never fan out recovery across different identities.
    if(emails.length!==1)return;
    const email=emails[0],account=await credential(email);if(account&&account.status!=='ACTIVE')return;
    const challenge=token();
    await db.$executeRawUnsafe("INSERT INTO AccountChallenge(tokenHash,email,intent,expiresAt) VALUES (?,?,'RESET',DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 30 MINUTE))",sha256(challenge),email);
    try{await sendReset(email,challenge,directory.users[0],{central:!tenantId});}catch(error){console.error('[stvoo-account] reset_delivery_failed',{code:recoveryFailureCode(error)});}
  }
  async function validReset(challenge) {
    if(!safeToken(challenge))return false;
    const [row]=await db.$queryRawUnsafe("SELECT tokenHash FROM AccountChallenge WHERE tokenHash=? AND intent='RESET' AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3)",sha256(challenge));return Boolean(row);
  }
  async function resetPassword(challenge,password,ip,{tenantId}={}) {
    await throttle('reset-confirm:'+ip,12);if(!validPassword(password))throw new AccessError('Use a password of 8–72 bytes.',422);
    const row=await consumeChallenge(challenge,null,['RESET']);
    const pendingAccount=await credential(row.email);
    if(pendingAccount&&pendingAccount.status!=='ACTIVE')throw new AccessError('Account unavailable.',403);
    if(verifyEmail)await verifyEmail(row.email);
    await installCredential(row.email,await passwords.hash(password));
    await notifyPasswordChange(row.email,tenantId);
  }
  async function notifyPasswordChange(email,tenantId) {
    if(!notifyChanged)return;
    try { const users=await usersFor(email,tenantId);if(users[0])await notifyChanged(email,users[0],{central:!tenantId}); }
    catch { console.error('[stvoo-account] password_change_notification_failed'); }
  }
  async function changePassword(email,currentPassword,newPassword,{tenantId}={}) {
    await throttle('change-password:'+normalize(email),8);
    if(!validPassword(newPassword))throw new AccessError('Use a password of 8–72 bytes.',422);
    const account=await credential(email);
    if(!account?.passwordHash||account.status!=='ACTIVE'||!await passwords.compare(currentPassword,account.passwordHash))throw new AccessError('Current password is incorrect.',400);
    await installCredential(account.email,await passwords.hash(newPassword),{expectedHash:account.passwordHash});
    await notifyPasswordChange(account.email,tenantId);
  }
  async function verifySession(hash,identityId,version) {
    const [row]=await db.$queryRawUnsafe("SELECT s.identityId FROM AccountSession s JOIN AccountCredential c ON c.identityId=s.identityId AND c.version=s.credentialVersion JOIN AccessSession a ON a.tokenHash=s.tokenHash AND a.identityId=s.identityId JOIN AccessIdentity i ON i.id=s.identityId WHERE s.tokenHash=? AND s.identityId=? AND s.credentialVersion=? AND a.expiresAt>CURRENT_TIMESTAMP(3) AND i.status='ACTIVE'",hash,identityId,version);return Boolean(row);
  }
  return {credential,startLogin,completeLogin,resend,requestReset,validReset,resetPassword,changePassword,verifySession,
    cancel:challenge=>db.$executeRawUnsafe('DELETE FROM AccountChallenge WHERE tokenHash=?',sha256(challenge||''))};
}
