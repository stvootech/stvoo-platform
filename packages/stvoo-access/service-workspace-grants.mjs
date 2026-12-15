import {BUSINESS_PRODUCT_ID,BUSINESS_PRODUCT_SQL,LEGACY_BUSINESS_PRODUCT_ID,isBusinessProduct,sameProduct} from './business-product.mjs';
import {randomUUID} from 'node:crypto';
import {serviceIdentity,serviceGrantsMode,isAccountServiceProduct} from './service-identities.mjs';

const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
export class ServiceGrantError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export function serviceDeploymentChoices(env,productId=BUSINESS_PRODUCT_ID,{hostingOnly=false}={}){
 if(serviceGrantsMode(env)!=='database')return [];
 serviceIdentity(env,undefined); // Validate the whole credential policy, never return secrets.
 return JSON.parse(env.CENTRAL_SERVICE_CLIENTS||'[]').filter(row=>row.enabled!==false&&sameProduct(row.productId,productId)&&(!hostingOnly||['directoryList','directoryFindById','directoryFindByHost'].every(op=>row.operations.includes(op)))).map(({id,productId})=>({id,productId}));
}
export function selectedServiceDeployment(env,id,productId=BUSINESS_PRODUCT_ID,{hostingOnly=true}={}){
 if(serviceGrantsMode(env)!=='database')return null;
 if(!identifier(id)||!serviceDeploymentChoices(env,productId,{hostingOnly}).some(row=>row.id===id))throw new ServiceGrantError('Choose an enabled app deployment for this workspace.');
 return id;
}
export async function requireServiceGrantSchema(db){
 const [schema]=await db.$queryRawUnsafe("SELECT version FROM ServiceGrantSchema WHERE id='service-grants'");
 if(schema?.version!==1)throw new ServiceGrantError('Service workspace permissions require the reviewed Admin-only upgrade.',503);
}
export async function loadServiceWorkspaceGrants(db,principal){
 await requireServiceGrantSchema(db);
 const productIds=isBusinessProduct(principal.productId)?[BUSINESS_PRODUCT_ID,LEGACY_BUSINESS_PRODUCT_ID]:[principal.productId,principal.productId];
 const rows=await db.$queryRawUnsafe("SELECT w.externalId FROM ServiceWorkspaceGrant g JOIN Workspace w ON w.id=g.workspaceId AND w.productId=g.productId WHERE g.serviceId=? AND g.productId IN (?,?) AND g.status='ACTIVE' ORDER BY w.externalId",principal.id,...productIds);
 return rows.map(row=>row.externalId);
}
export async function serviceWorkspaceGrantView(db,env,workspaceIds){
 await requireServiceGrantSchema(db);
 const deployments=[...serviceDeploymentChoices(env),...serviceDeploymentChoices(env,'stvoo-modular')];
 if(!Array.isArray(workspaceIds)||workspaceIds.length>25||!workspaceIds.every(identifier))throw new ServiceGrantError('Invalid workspace directory page.');
 if(!workspaceIds.length)return {deployments,rows:[],workspaces:[]};
 const placeholders=workspaceIds.map(()=>'?').join(',');
 const rows=await db.$queryRawUnsafe(`SELECT g.serviceId,g.status,g.workspaceId,w.externalId,w.origin FROM ServiceWorkspaceGrant g JOIN Workspace w ON w.id=g.workspaceId WHERE g.productId IN (${BUSINESS_PRODUCT_SQL},'stvoo-modular') AND w.id IN (${placeholders}) ORDER BY w.origin,g.serviceId`,...workspaceIds);
 const workspaces=await db.$queryRawUnsafe(`SELECT w.id,w.origin,w.externalId FROM Workspace w WHERE w.productId IN (${BUSINESS_PRODUCT_SQL},'stvoo-modular') AND w.id IN (${placeholders}) ORDER BY w.origin`,...workspaceIds);
 return {deployments,rows,workspaces};
}
const audit=(tx,actor,action,workspaceId,detail)=>tx.$executeRawUnsafe('INSERT INTO Audit(id,actor,action,target,detail) VALUES (?,?,?,?,?)',randomUUID(),actor,action,workspaceId,JSON.stringify(detail));
// Call inside the operator/onboarding transaction. Service APIs never expose writes.
export async function setServiceWorkspaceGrant(tx,env,{serviceId,workspaceId,actor,reason,status='ACTIVE'}){
 if(!identifier(serviceId)||!identifier(workspaceId)||typeof actor!=='string'||!actor||!reason?.trim()||reason.length>500||!['ACTIVE','REVOKED'].includes(status))throw new ServiceGrantError('Choose a workspace, app deployment and reason.');
 if(serviceGrantsMode(env)!=='database')throw new ServiceGrantError('Database-managed app permissions are not enabled.');
 await requireServiceGrantSchema(tx);
 const [workspace]=await tx.$queryRawUnsafe('SELECT id,productId FROM Workspace WHERE id=? FOR UPDATE',workspaceId);
 if(!workspace||!isAccountServiceProduct(workspace.productId))throw new ServiceGrantError('Product workspace not found.',404);
 if(status==='ACTIVE')selectedServiceDeployment(env,serviceId,workspace.productId,{hostingOnly:false});
 const [existing]=await tx.$queryRawUnsafe('SELECT status FROM ServiceWorkspaceGrant WHERE serviceId=? AND productId=? AND workspaceId=? FOR UPDATE',serviceId,workspace.productId,workspaceId);
 if(existing?.status===status||(!existing&&status==='REVOKED'))return false;
 await tx.$executeRawUnsafe('INSERT INTO ServiceWorkspaceGrant(serviceId,productId,workspaceId,status) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)',serviceId,workspace.productId,workspaceId,status);
 await audit(tx,actor,status==='ACTIVE'?'SERVICE_WORKSPACE_GRANTED':'SERVICE_WORKSPACE_REVOKED',workspaceId,{serviceId,reason:reason.trim()});
 return true;
}
