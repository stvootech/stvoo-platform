import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {safeToken,sha256,sameSecret} from './central-protocol.mjs';
import {AccessError} from './central-access-store.mjs';

// A short-lived, proof-bound POST completes the central host-only cookie after
// workspace OTP. Session secrets stay encrypted in the admin DB, never URLs.
export function createAccountBrowserSession(db,secret) {
  const key=createHash('sha256').update('account-browser-session-v1:'+secret).digest();
  function encrypt(payload) {
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from('stvoo-browser-session-v1'));
    const data=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
  }
  function decrypt(value) {
    const bytes=Buffer.from(value,'base64url'),cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(Buffer.from('stvoo-browser-session-v1'));cipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8'));
  }
  return {
    async issue(session,flow,origin) {
      if(!safeToken(flow?.state)||!safeToken(flow?.challenge)||!/^[A-Za-z0-9_-]{1,100}$/.test(flow?.tenantId||''))throw new AccessError('Invalid workspace flow.',422);
      const code=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url');
      await db.$executeRawUnsafe('DELETE FROM AccountBrowserSession WHERE expiresAt<CURRENT_TIMESTAMP(3) LIMIT 100');
      await db.$executeRawUnsafe('INSERT INTO AccountBrowserSession(codeHash,verifierHash,origin,payloadCipher,expiresAt) VALUES (?,?,?,?,DATE_ADD(CURRENT_TIMESTAMP(3),INTERVAL 60 SECOND))',sha256(code),sha256(verifier),origin,encrypt({session,flow}));
      return {code,verifier};
    },
    async consume(code,verifier,origin) {
      if(!safeToken(code)||!safeToken(verifier))throw new AccessError('Sign-in expired. Please try again.',401);
      return db.$transaction(async tx=>{
        const [row]=await tx.$queryRawUnsafe('SELECT * FROM AccountBrowserSession WHERE codeHash=? AND usedAt IS NULL AND expiresAt>CURRENT_TIMESTAMP(3) FOR UPDATE',sha256(code));
        if(!row||row.origin!==origin||!sameSecret(row.verifierHash,sha256(verifier)))throw new AccessError('Sign-in expired. Please try again.',401);
        let result;
        try { result=decrypt(row.payloadCipher); }
        catch { throw Object.assign(new Error('Browser handoff could not be decrypted.'), { code: 'ACCOUNT_HANDOFF_DECRYPTION' }); }
        await tx.$executeRawUnsafe('UPDATE AccountBrowserSession SET usedAt=CURRENT_TIMESTAMP(3) WHERE codeHash=?',sha256(code));
        return result;
      });
    }
  };
}
