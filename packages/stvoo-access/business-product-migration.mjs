import {randomUUID} from 'node:crypto';
import {BUSINESS_PRODUCT_ID,LEGACY_BUSINESS_PRODUCT_ID} from './business-product.mjs';
import {BUSINESS_PRODUCT_NAME} from './business-branding.mjs';

const tables=['Workspace','Plan','Subscription','Provisioning','ServiceWorkspaceGrant','EmailDeliveryStatus'];
const required=['Workspace','Plan','Subscription','Provisioning','ServiceWorkspaceGrant'];
const lockName='stvoo-business-product-id-v1';
const count=value=>Number(value||0);
const tableName=value=>'`'+value.replaceAll('`','``')+'`';

async function inspect(db){
 const [schema]=await db.$queryRawUnsafe("SELECT version FROM `Schema` WHERE id='admin'");
 if(schema?.version!==3)throw Error('Expected Admin metadata schema version 3.');
 const [grantSchema]=await db.$queryRawUnsafe("SELECT version FROM ServiceGrantSchema WHERE id='service-grants'");
 if(grantSchema?.version!==1)throw Error('Expected database-managed service workspace grants.');
 const products=await db.$queryRawUnsafe('SELECT id,name,url,serviceSecretKey,status FROM Product WHERE id IN (?,?) ORDER BY id',LEGACY_BUSINESS_PRODUCT_ID,BUSINESS_PRODUCT_ID);
 if(products.length!==1)throw Error('Exactly one Business product row is required; do not create a second product.');
 if(![LEGACY_BUSINESS_PRODUCT_ID,BUSINESS_PRODUCT_ID].includes(products[0].id))throw Error('Unexpected product ID casing requires review.');
 const columns=await db.$queryRawUnsafe("SELECT COLUMN_NAME name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='Product'");
 if(columns.length!==5||columns.some(row=>!['id','name','url','serviceSecretKey','status'].includes(row.name)))throw Error('Product columns differ from the reviewed schema; review before migrating.');
 const metadata=await db.$queryRawUnsafe("SELECT c.TABLE_NAME name,t.ENGINE engine FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_SCHEMA=DATABASE() AND c.COLUMN_NAME='productId' ORDER BY c.TABLE_NAME");
 // Windows MariaDB reports lower-case table names; Linux keeps schema casing.
 const references=metadata.map(row=>({...row,actualName:row.name,name:tables.find(name=>name.toLowerCase()===row.name.toLowerCase())||row.name}));
 if(new Set(references.map(row=>row.name)).size!==references.length)throw Error('Ambiguous product reference table casing requires review.');
 const present=new Set(references.map(row=>row.name));
 if(required.some(name=>!present.has(name)))throw Error('A required product reference table is missing: '+required.filter(name=>!present.has(name)).join(', '));
 const [productEngine]=await db.$queryRawUnsafe("SELECT ENGINE engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='Product'");
 if(productEngine?.engine!=='InnoDB')throw Error('Product migration requires transactional InnoDB tables.');
 const foreignKeys=await db.$queryRawUnsafe("SELECT TABLE_NAME name,COLUMN_NAME columnName FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME='Product' AND REFERENCED_COLUMN_NAME='id'");
 if(foreignKeys.some(row=>row.columnName.toLowerCase()!=='productid'||!tables.some(name=>name.toLowerCase()===row.name.toLowerCase())))throw Error('An unreviewed foreign key references Product; review it before migration.');
 const totals={};
 for(const row of references){
  const [result]=await db.$queryRawUnsafe(`SELECT SUM(productId=?) legacyCount,SUM(productId=?) canonicalCount FROM ${tableName(row.actualName)}`,LEGACY_BUSINESS_PRODUCT_ID,BUSINESS_PRODUCT_ID);
  const legacy=count(result.legacyCount),canonical=count(result.canonicalCount);
  if(!tables.includes(row.name)){if(legacy||canonical)throw Error('An unreviewed table contains Business product references.');continue;}
  if(row.engine!=='InnoDB')throw Error('Product migration requires transactional InnoDB reference tables.');
  if(products[0].id===LEGACY_BUSINESS_PRODUCT_ID&&canonical)throw Error('Canonical references already exist; refusing to merge product permissions or history.');
  if(products[0].id===BUSINESS_PRODUCT_ID&&legacy)throw Error('Legacy references remain after migration; review the partial state.');
  totals[row.name]={legacy,canonical};
 }
 const [running]=await db.$queryRawUnsafe("SELECT COUNT(*) n FROM Provisioning WHERE status='RUNNING' OR (leaseToken IS NOT NULL AND leaseUntil>CURRENT_TIMESTAMP(3))");
 if(count(running.n))throw Error('Pause and drain provisioning jobs before migrating.');
 return {product:products[0],totals};
}

// Explicit Admin-only operator task. The caller supplies one pooled connection
// (connection_limit=1), so the advisory lock spans the transaction COMMIT.
// Dry run is the default. No tenant databases, credentials or account rows change.
export async function migrateBusinessProductId(db,{apply=false,rollback=false,backupConfirmed=false,compatibilityConfirmed=false,maintenanceConfirmed=false,actor='operator-product-migration'}={}){
 if(apply&&(!backupConfirmed||!compatibilityConfirmed||!maintenanceConfirmed))throw Error('Confirm a restorable Admin backup, compatible Admin/Business deployments, maintenance and paused jobs before applying.');
 if(typeof actor!=='string'||!actor||actor.length>191)throw Error('Use a valid audit actor.');
 const from=rollback?BUSINESS_PRODUCT_ID:LEGACY_BUSINESS_PRODUCT_ID,to=rollback?LEGACY_BUSINESS_PRODUCT_ID:BUSINESS_PRODUCT_ID;
 const sourceCount=rollback?'canonical':'legacy',targetCount=rollback?'legacy':'canonical';
 const [lock]=await db.$queryRawUnsafe('SELECT GET_LOCK(?,0) acquired,CONNECTION_ID() connectionId',lockName);
 if(count(lock.acquired)!==1)throw Error('Another Business product migration is running.');
 try{
  return await db.$transaction(async tx=>{
   const [session]=await tx.$queryRawUnsafe('SELECT CONNECTION_ID() connectionId');
   if(String(session.connectionId)!==String(lock.connectionId))throw Error('Migration requires a single-connection client.');
   // Lock the existing product against onboarding/access mutations. An absent
   // target ID is also protected by its primary-key range lock in InnoDB.
   await tx.$queryRawUnsafe('SELECT id FROM Product WHERE id IN (?,?) ORDER BY id FOR UPDATE',LEGACY_BUSINESS_PRODUCT_ID,BUSINESS_PRODUCT_ID);
   const before=await inspect(tx);
   if(before.product.id===to)return {applied:false,alreadyMigrated:true,productId:to,counts:before.totals};
   if(!apply)return {applied:false,alreadyMigrated:false,from,to,counts:before.totals};
   // Keep FK checks ON. The temporary reference is never visible outside this
   // transaction, and the exact existing service credential reference is restored.
   const temporaryReference='BUSINESS_MIGRATION_'+randomUUID().replaceAll('-','');
   await tx.$executeRawUnsafe('INSERT INTO Product(id,name,url,serviceSecretKey,status) VALUES (?,?,?,?,?)',to,BUSINESS_PRODUCT_NAME,before.product.url,temporaryReference,before.product.status);
   for(const name of tables.filter(name=>before.totals[name])){
    const changed=await tx.$executeRawUnsafe(`UPDATE ${tableName(name)} SET productId=? WHERE productId=?`,to,from);
    if(Number(changed)!==before.totals[name][sourceCount])throw Error('Product references changed concurrently; migration rolled back.');
   }
   await tx.$executeRawUnsafe('DELETE FROM Product WHERE id=?',from);
   await tx.$executeRawUnsafe('UPDATE Product SET serviceSecretKey=? WHERE id=?',before.product.serviceSecretKey,to);
   const after=await inspect(tx);
   for(const[name,totals]of Object.entries(before.totals))if(after.totals[name]?.[targetCount]!==totals[sourceCount])throw Error('Product reference verification failed; migration rolled back.');
   await tx.$executeRawUnsafe('INSERT INTO Audit(id,actor,action,target,detail) VALUES (?,?,?,?,?)',randomUUID(),actor,rollback?'BUSINESS_PRODUCT_ID_RESTORED':'BUSINESS_PRODUCT_ID_RENAMED',to,JSON.stringify({from,to,counts:after.totals}));
   return {applied:true,alreadyMigrated:false,productId:to,counts:after.totals};
  },{timeout:30000,maxWait:10000});
 }finally{await db.$queryRawUnsafe('SELECT RELEASE_LOCK(?) released',lockName);}
}
