import { randomUUID, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
const literal = value => `CONVERT(0x${Buffer.from(String(value)).toString('hex')} USING utf8mb4) COLLATE utf8mb4_unicode_ci`;
const ddl = [
 `CREATE TABLE AccessIdentity(id VARCHAR(100) PRIMARY KEY,email VARCHAR(191) NOT NULL UNIQUE,passwordHash VARCHAR(191) NOT NULL,status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',resetHash CHAR(64) NULL UNIQUE,resetExpiresAt DATETIME(3) NULL,createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
 `CREATE TABLE AccessMembership(identityId VARCHAR(100) NOT NULL,tenantId VARCHAR(100) NOT NULL,userId VARCHAR(191) NOT NULL,status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',PRIMARY KEY(identityId,tenantId),UNIQUE KEY access_tenant_user(tenantId,userId),FOREIGN KEY(identityId) REFERENCES AccessIdentity(id),FOREIGN KEY(tenantId) REFERENCES Tenant(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
 `CREATE TABLE AccessSession(tokenHash CHAR(64) PRIMARY KEY,identityId VARCHAR(100) NOT NULL,expiresAt DATETIME(3) NOT NULL,KEY access_session_expiry(expiresAt),FOREIGN KEY(identityId) REFERENCES AccessIdentity(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
 `CREATE TABLE AccessCode(codeHash CHAR(64) PRIMARY KEY,identityId VARCHAR(100) NOT NULL,tenantId VARCHAR(100) NOT NULL,userId VARCHAR(191) NOT NULL,redirectUri VARCHAR(512) NOT NULL,challenge CHAR(43) NOT NULL,expiresAt DATETIME(3) NOT NULL,usedAt DATETIME(3) NULL,KEY access_code_expiry(expiresAt),FOREIGN KEY(identityId) REFERENCES AccessIdentity(id),FOREIGN KEY(tenantId) REFERENCES Tenant(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
 `CREATE TABLE AccessRate(keyHash CHAR(64) PRIMARY KEY,hits INT UNSIGNED NOT NULL,resetAt DATETIME(3) NOT NULL,KEY access_rate_expiry(resetAt)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
 `CREATE TABLE AccessSchema(id VARCHAR(64) PRIMARY KEY,version INT NOT NULL,checksum CHAR(64) NOT NULL) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
];
export const centralSchemaChecksum = createHash('sha256').update(JSON.stringify(ddl)).digest('hex');
export function centralSchemaSql(database) {
 if(!/^[A-Za-z0-9_]+_stvoo_admin$/.test(database))throw new Error('Select the separate Stvoo Admin database.');
 return `-- Additive central customer authentication metadata only. No business tables or operator credentials are changed.
-- MariaDB DDL commits implicitly: inspect partial imports before retrying.
DELIMITER $$
BEGIN NOT ATOMIC
 IF BINARY DATABASE()<>BINARY ${literal(database)} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Wrong database; select the admin database.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM \`Schema\` WHERE id='admin' AND version=3) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Admin schema version 3 required.'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='AccessSchema') THEN
  IF NOT EXISTS(SELECT 1 FROM AccessSchema WHERE id='central-access' AND version=1 AND checksum=${literal(centralSchemaChecksum)}) OR (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${ddl.map(sql=>literal(/CREATE TABLE (\w+)/.exec(sql)[1])).join(',')}))<>6 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Central schema differs; review required.'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'Access%') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Partial central schema detected; inspect before proceeding.'; END IF;
${ddl.map(sql=>`  EXECUTE IMMEDIATE ${literal(sql)};`).join('\n')}
  INSERT INTO AccessSchema(id,version,checksum) VALUES ('central-access',1,${literal(centralSchemaChecksum)});
 END IF;
END$$
DELIMITER ;
`;
}
export async function centralOwnerSql({database,email,password}) {
 centralSchemaSql(database);
 email=String(email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>191||typeof password!=='string'||password.length<16||Buffer.byteLength(password)>72)throw new Error('Use a valid email and a private password of 16–72 bytes.');
 const hash=await bcrypt.hash(password,12),id='identity_stvoo_internal_owner';
 return `-- ADMIN DATABASE ONLY: ${database}
-- Creates the explicitly approved Stvoo internal owner central account. No Kamco membership is granted.
-- Releases ONLY the obsolete web.stvoo.com Kamco compatibility alias.
-- Keep this file private; it contains a password hash.
DELIMITER $$
BEGIN NOT ATOMIC
 DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
 IF BINARY DATABASE()<>BINARY ${literal(database)} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Wrong admin database.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM AccessSchema WHERE id='central-access' AND version=1 AND checksum=${literal(centralSchemaChecksum)}) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Install the verified central schema first.'; END IF;
 START TRANSACTION;
 IF NOT EXISTS(SELECT 1 FROM Tenant WHERE id='tenant_stvoo_internal' AND status='ACTIVE' AND origin='https://internal.stvoo.com') OR NOT EXISTS(SELECT 1 FROM Domain WHERE hostname='internal.stvoo.com' AND tenantId='tenant_stvoo_internal' AND verifiedAt IS NOT NULL) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Verified Stvoo internal workspace required.'; END IF;
 IF EXISTS(SELECT 1 FROM Domain WHERE hostname='web.stvoo.com' AND tenantId<>'tenant_kamco') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Central hostname belongs to another workspace; review required.'; END IF;
 IF EXISTS(SELECT 1 FROM Domain WHERE hostname='web.stvoo.com') AND NOT EXISTS(SELECT 1 FROM Tenant WHERE id='tenant_kamco' AND status='ACTIVE' AND origin='https://kamco.stvoo.com') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Kamco registration changed; alias removal refused.'; END IF;
 IF EXISTS(SELECT 1 FROM AccessIdentity WHERE id=${literal(id)}) THEN
  IF NOT EXISTS(SELECT 1 FROM AccessIdentity WHERE id=${literal(id)} AND email=${literal(email)} AND passwordHash=${literal(hash)} AND status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM AccessMembership WHERE identityId=${literal(id)} AND tenantId='tenant_stvoo_internal' AND userId='owner_stvoo_internal' AND status='ACTIVE') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Central owner differs; no password or membership was overwritten.'; END IF;
 ELSE
  INSERT INTO AccessIdentity(id,email,passwordHash,status) VALUES (${literal(id)},${literal(email)},${literal(hash)},'ACTIVE');
  INSERT INTO AccessMembership(identityId,tenantId,userId,status) VALUES (${literal(id)},'tenant_stvoo_internal','owner_stvoo_internal','ACTIVE');
  INSERT INTO Audit(id,actor,action,target,detail) VALUES (${literal(randomUUID())},'operator-phpmyadmin','CENTRAL_OWNER_CREATED',${literal(id)},'{"workspace":"tenant_stvoo_internal","businessDataChanges":0}');
 END IF;
 DELETE FROM Domain WHERE hostname='web.stvoo.com' AND tenantId='tenant_kamco';
 IF ROW_COUNT()=1 THEN INSERT INTO Audit(id,actor,action,target,detail) VALUES (UUID(),'operator-phpmyadmin','CENTRAL_HOST_RELEASED','web.stvoo.com','{"previousTenant":"tenant_kamco","businessDataChanges":0}'); END IF;
 COMMIT;
END$$
DELIMITER ;
`;
}

// Operator-supplied workspace user IDs are explicit. A matching email elsewhere
// is never discovered or granted access automatically. The CRM callback also
// checks the local user is active and its current email matches this identity.
export async function centralAccountSql({database,email,password,tenantId,userId,origin}) {
 centralSchemaSql(database);email=String(email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>191||!/^[A-Za-z0-9_-]{1,100}$/.test(tenantId||'')||typeof userId!=='string'||!userId||userId.length>191||typeof password!=='string'||password.length<16||Buffer.byteLength(password)>72)throw new Error('Valid email, explicit tenant/user and a private password are required.');
 const address=new URL(origin);if(address.protocol!=='https:'||address.origin!==origin||address.username||address.password)throw new Error('Use the exact HTTPS workspace origin.');
 const id=randomUUID(),hash=await bcrypt.hash(password,12);
 return `-- Import into ${database}; admin account/membership metadata only.
-- Verify this user ID and email in the specified workspace before importing.
-- Existing central passwords and business user passwords are never changed.
DELIMITER $$
BEGIN NOT ATOMIC
 DECLARE identity_id VARCHAR(100);
 DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
 IF BINARY DATABASE()<>BINARY ${literal(database)} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Wrong admin database.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM AccessSchema WHERE id='central-access' AND version=1 AND checksum=${literal(centralSchemaChecksum)}) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Central schema is not ready.'; END IF;
 START TRANSACTION;
 IF NOT EXISTS(SELECT 1 FROM Tenant t JOIN Domain d ON d.tenantId=t.id WHERE t.id=${literal(tenantId)} AND t.origin=${literal(origin)} AND t.status='ACTIVE' AND d.hostname=${literal(address.hostname)} AND d.verifiedAt IS NOT NULL) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Verified workspace binding does not match.'; END IF;
 IF EXISTS(SELECT 1 FROM AccessIdentity WHERE email=${literal(email)} AND status<>'ACTIVE') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Central account is inactive; review required.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM AccessIdentity WHERE email=${literal(email)}) THEN
  INSERT INTO AccessIdentity(id,email,passwordHash) VALUES (${literal(id)},${literal(email)},${literal(hash)});
 END IF;
 SELECT id INTO identity_id FROM AccessIdentity WHERE email=${literal(email)} FOR UPDATE;
 IF EXISTS(SELECT 1 FROM AccessMembership WHERE (identityId=identity_id AND tenantId=${literal(tenantId)} AND (userId<>${literal(userId)} OR status<>'ACTIVE')) OR (tenantId=${literal(tenantId)} AND userId=${literal(userId)} AND identityId<>identity_id)) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Workspace membership conflicts; nothing changed.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM AccessMembership WHERE identityId=identity_id AND tenantId=${literal(tenantId)}) THEN
  INSERT INTO AccessMembership(identityId,tenantId,userId) VALUES (identity_id,${literal(tenantId)},${literal(userId)});
  INSERT INTO Audit(id,actor,action,target,detail) VALUES (UUID(),'operator-phpmyadmin','CENTRAL_MEMBERSHIP_CREATED',identity_id,${literal(JSON.stringify({tenantId,userId}))});
 END IF;
 COMMIT;
END$$
DELIMITER ;
`;
}
