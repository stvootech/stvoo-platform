import { createHash } from 'node:crypto';

const tables = [
  `CREATE TABLE IF NOT EXISTS AccountCredential(identityId VARCHAR(100) PRIMARY KEY,passwordHash VARCHAR(191) NOT NULL,version INT NOT NULL DEFAULT 1,emailVerifiedAt DATETIME(3) NOT NULL,updatedAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),FOREIGN KEY(identityId) REFERENCES AccessIdentity(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS AccountChallenge(tokenHash CHAR(64) PRIMARY KEY,email VARCHAR(191) NOT NULL,intent VARCHAR(16) NOT NULL,codeHash CHAR(64) NULL,passwordHash VARCHAR(191) NULL,rememberLogin BOOLEAN NOT NULL DEFAULT FALSE,attempts INT NOT NULL DEFAULT 0,sends INT NOT NULL DEFAULT 1,expiresAt DATETIME(3) NOT NULL,sentAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),usedAt DATETIME(3) NULL,KEY account_challenge_expiry(expiresAt)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS AccountSession(tokenHash CHAR(64) PRIMARY KEY,identityId VARCHAR(100) NOT NULL,credentialVersion INT NOT NULL,FOREIGN KEY(identityId) REFERENCES AccessIdentity(id)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS AccountHandoff(codeHash CHAR(64) PRIMARY KEY,sessionHash CHAR(64) NOT NULL,identityId VARCHAR(100) NOT NULL,credentialVersion INT NOT NULL,expiresAt DATETIME(3) NOT NULL,KEY account_handoff_expiry(expiresAt)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
];
const legacyChecksum = createHash('sha256').update(JSON.stringify(tables)).digest('hex');
const browserSessionTable = `CREATE TABLE IF NOT EXISTS AccountBrowserSession(codeHash CHAR(64) PRIMARY KEY,verifierHash CHAR(64) NOT NULL,origin VARCHAR(255) NOT NULL,payloadCipher TEXT NOT NULL,expiresAt DATETIME(3) NOT NULL,usedAt DATETIME(3) NULL,KEY account_browser_expiry(expiresAt)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`;
const version2Checksum = createHash('sha256').update(JSON.stringify([...tables,browserSessionTable])).digest('hex');
const currentTables = tables.map(sql => sql.startsWith('CREATE TABLE IF NOT EXISTS AccountSession(') ? sql.replace('credentialVersion INT NOT NULL,', 'credentialVersion INT NOT NULL,rememberLogin BOOLEAN NOT NULL DEFAULT FALSE,') : sql);
const checksum = createHash('sha256').update(JSON.stringify([...currentTables,browserSessionTable])).digest('hex');
const columns = {
  AccountCredential: ['identityId','passwordHash','version','emailVerifiedAt','updatedAt'],
  AccountChallenge: ['tokenHash','email','intent','codeHash','passwordHash','rememberLogin','attempts','sends','expiresAt','sentAt','usedAt'],
  AccountSession: ['tokenHash','identityId','credentialVersion','rememberLogin'],
  AccountHandoff: ['codeHash','sessionHash','identityId','credentialVersion','expiresAt'],
  AccountBrowserSession: ['codeHash','verifierHash','origin','payloadCipher','expiresAt','usedAt']
};

export async function applyAccountIdentitySchema(db) {
  const [adminDb] = await db.$queryRawUnsafe("SELECT version FROM `Schema` WHERE id='admin'");
  const [access] = await db.$queryRawUnsafe("SELECT version FROM AccessSchema WHERE id='central-access'");
  if (adminDb?.version !== 3 || access?.version !== 1) throw new Error('Verified admin and central-access schemas are required.');
  await db.$queryRawUnsafe("SELECT GET_LOCK('stvoo-account-identity-v1',20) locked").then(rows => { if(Number(rows[0]?.locked)!==1) throw new Error('Account schema upgrade is busy.'); });
  try {
    await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS AccountSchema(id VARCHAR(64) PRIMARY KEY,version INT NOT NULL,checksum CHAR(64) NOT NULL) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    const [saved] = await db.$queryRawUnsafe("SELECT version,checksum FROM AccountSchema WHERE id='account-identity'");
    if (saved && !((saved.version===1&&saved.checksum===legacyChecksum)||(saved.version===2&&saved.checksum===version2Checksum)||(saved.version===3&&saved.checksum===checksum))) throw new Error('Account identity schema differs; review required.');
    for (const sql of [...currentTables,browserSessionTable]) await db.$executeRawUnsafe(sql);
    const persistenceColumn=await db.$queryRawUnsafe("SELECT COLUMN_NAME name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='AccountSession' AND COLUMN_NAME='rememberLogin'");
    if(!persistenceColumn.length)await db.$executeRawUnsafe('ALTER TABLE AccountSession ADD COLUMN rememberLogin BOOLEAN NOT NULL DEFAULT FALSE AFTER credentialVersion');
    for (const [table,expected] of Object.entries(columns)) {
      const actual=await db.$queryRawUnsafe('SELECT COLUMN_NAME name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',table);
      if(JSON.stringify(actual.map(row=>row.name))!==JSON.stringify(expected))throw new Error('Account identity table differs; upgrade refused.');
    }
    await db.$executeRawUnsafe("INSERT INTO AccountSchema(id,version,checksum) VALUES ('account-identity',3,?) ON DUPLICATE KEY UPDATE version=VALUES(version),checksum=VALUES(checksum)",checksum);
  } finally { await db.$queryRawUnsafe("SELECT RELEASE_LOCK('stvoo-account-identity-v1')"); }
}

export async function requireAccountIdentitySchema(db) {
  const [row] = await db.$queryRawUnsafe("SELECT version,checksum FROM AccountSchema WHERE id='account-identity'");
  if(row?.version !== 3 || row?.checksum !== checksum) throw new Error('Apply the account identity admin upgrade before enabling central access.');
}
