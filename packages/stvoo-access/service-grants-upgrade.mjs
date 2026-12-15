import {randomUUID} from 'node:crypto';
import {serviceIdentity} from './service-identities.mjs';
import {BUSINESS_PRODUCT_ID,LEGACY_BUSINESS_PRODUCT_ID,isBusinessProduct} from './business-product.mjs';

const statements=[
 `CREATE TABLE IF NOT EXISTS ServiceGrantSchema (id VARCHAR(32) PRIMARY KEY,version INT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
 `CREATE TABLE IF NOT EXISTS ServiceWorkspaceGrant (
 serviceId VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 productId VARCHAR(64) NOT NULL,workspaceId VARCHAR(100) NOT NULL,status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
 createdAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),updatedAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 PRIMARY KEY(serviceId,productId,workspaceId),KEY service_grant_workspace(workspaceId),
 CONSTRAINT service_grant_workspace_fk FOREIGN KEY(workspaceId) REFERENCES Workspace(id) ON DELETE RESTRICT ON UPDATE RESTRICT
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];
export async function upgradeServiceWorkspaceGrants(db,env,{backupConfirmed=false,actor='operator-upgrade'}={}){
 if(!backupConfirmed)throw Error('Confirm a fresh Admin database backup before upgrading service grants.');
 const [schema]=await db.$queryRawUnsafe("SELECT version FROM `Schema` WHERE id='admin'");
 if(schema?.version!==3)throw Error('Expected Admin metadata schema version 3.');
 serviceIdentity({...env,CENTRAL_SERVICE_GRANTS_MODE:'database'},undefined);
 if(!env.CENTRAL_SERVICE_CLIENTS)throw Error('Configure scoped app identities before importing workspace grants.');
 // All statements must use the same session; a caller supplies one connection.
 const [lock]=await db.$queryRawUnsafe("SELECT GET_LOCK('stvoo-service-grants-v1',15) acquired");
 if(Number(lock?.acquired)!==1)throw Error('Another service-grants upgrade is running.');
 try{
  for(const sql of statements)await db.$executeRawUnsafe(sql);
  return await db.$transaction(async tx=>{
   const [marker]=await tx.$queryRawUnsafe("SELECT version FROM ServiceGrantSchema WHERE id='service-grants' FOR UPDATE");
   if(marker){if(marker.version!==1)throw Error('Unknown service grant schema.');return {alreadyInitialized:true,imported:0};}
   const [existing]=await tx.$queryRawUnsafe('SELECT COUNT(*) n FROM ServiceWorkspaceGrant');
   if(Number(existing?.n))throw Error('Uninitialized grant records require review; no access was changed.');
   let imported=0;
   for(const entry of JSON.parse(env.CENTRAL_SERVICE_CLIENTS)){
    if(!Array.isArray(entry.workspaces))throw Error('Initial grant import requires the explicit existing workspace snapshot.');
    for(const externalId of entry.workspaces){
    const productIds=isBusinessProduct(entry.productId)?[BUSINESS_PRODUCT_ID,LEGACY_BUSINESS_PRODUCT_ID]:[entry.productId,entry.productId];
    const workspaces=await tx.$queryRawUnsafe('SELECT id,productId FROM Workspace WHERE productId IN (?,?) AND externalId=?',...productIds,externalId);
    if(workspaces.length!==1)throw Error('A configured service workspace does not exist or is ambiguous.');
    const [workspace]=workspaces;
    if(!workspace)throw Error('A configured service workspace does not exist.');
    await tx.$executeRawUnsafe("INSERT INTO ServiceWorkspaceGrant(serviceId,productId,workspaceId,status) VALUES (?,?,?,'ACTIVE')",entry.id,workspace.productId,workspace.id);imported++;
    }
   }
   await tx.$executeRawUnsafe("INSERT INTO ServiceGrantSchema(id,version) VALUES ('service-grants',1)");
   await tx.$executeRawUnsafe('INSERT INTO Audit(id,actor,action,target,detail) VALUES (?,?,?,?,?)',randomUUID(),actor,'SERVICE_GRANTS_INITIALIZED','service-grants',JSON.stringify({imported}));
   return {alreadyInitialized:false,imported};
  },{timeout:15000});
 }finally{await db.$queryRawUnsafe("SELECT RELEASE_LOCK('stvoo-service-grants-v1')");}
}
