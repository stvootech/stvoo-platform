import {sha256} from './central-protocol.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {workspaceDisplayName} from './business-branding.mjs';

// Admin owns registry decryption; this adapter receives only verified bindings.
// Every short-lived client closes before its operation/request returns. No CRM model client, timers,
// password cache, role mutation or unregistered connection URL is accepted.
export function createWorkspaceDirectory({registry,createClient}){
 const requests=new AsyncLocalStorage();
 async function withRequest(tenantId,task){
  const current=requests.getStore();
  if(current?.active&&current.tenantId===tenantId)return task();
  const scope={tenantId,active:true,client:null,url:null,pending:new Set()};
  return requests.run(scope,async()=>{
   try{return await task();}
   finally{
    scope.active=false;
    await Promise.allSettled([...scope.pending]);
    try{if(scope.client)await scope.client.$disconnect();}
    finally{scope.client=null;scope.url=null;}
   }
  });
 }
 function withWorkspace(tenantId,fn,metadataClient){
  const scope=requests.getStore();
  if(scope&&!scope.active)return Promise.reject(Object.assign(Error('Workspace request has finished.'),{code:'WORKSPACE_REQUEST_FINISHED'}));
  const operation=(async()=>{
  // Reuse only the connection, never registry eligibility or user/password data.
  const tenant=await registry.findById(tenantId,metadataClient);
  if(!tenant||tenant.status!=='ACTIVE')throw Object.assign(Error('Workspace unavailable.'),{code:'WORKSPACE_UNAVAILABLE'});
  if(scope?.tenantId===tenantId){
   if(!scope.client){scope.client=createClient(tenant.databaseUrl);scope.url=tenant.databaseUrl;}
   if(scope.url===tenant.databaseUrl)return fn(scope.client,tenant);
  }
  const db=createClient(tenant.databaseUrl);
  try{return await fn(db,tenant);}finally{await db.$disconnect();}
  })();
  if(scope){
   scope.pending.add(operation);
   const completed=()=>scope.pending.delete(operation);
   void operation.then(completed,completed);
  }
  return operation;
 }
 return {
  withRequest,
  discover:(tenant,identifier,{legacyWorkspacePasswords=false}={})=>withWorkspace(tenant.id,db=>db.$queryRawUnsafe(`SELECT id,email FROM User WHERE (email=? OR username=?) AND deletedAt IS NULL AND status IN (${legacyWorkspacePasswords?"'ACTIVE'":"'ACTIVE','INVITED'"}) LIMIT 2`,identifier,identifier)),
  verify:(workspace,password,acceptInvitation,passwords,metadataClient)=>withWorkspace(workspace.tenantId,async(db,tenant)=>{
   if(tenant.origin!==workspace.origin)return null;
   const [user]=await db.$queryRawUnsafe('SELECT id,email,status,deletedAt,passwordHash FROM User WHERE id=?',workspace.userId);
   if(!user||user.deletedAt||(user.status!=='ACTIVE'&&!(acceptInvitation&&user.status==='INVITED'))||user.email.toLowerCase().trim()!==workspace.email.toLowerCase().trim())return null;
   if(password!==undefined&&!await passwords.compare(password,user.passwordHash))return null;
   return {id:user.id,email:user.email,stamp:sha256(user.passwordHash)};
  },metadataClient),
  verifyEmail:(workspace,email)=>withWorkspace(workspace.tenantId,db=>db.$executeRawUnsafe("UPDATE User SET status='ACTIVE' WHERE id=? AND email=? AND status='INVITED' AND deletedAt IS NULL",workspace.userId,email)),
  branding:tenantId=>withWorkspace(tenantId,async db=>{const [row]=await db.$queryRawUnsafe("SELECT name,logoDataUrl,senderEmail FROM AppBranding WHERE id='default'");return {...(row||{senderEmail:null,logoDataUrl:null}),name:workspaceDisplayName('business',row?.name)};}),
  requestReset:async()=>{throw Error('Legacy workspace reset is disabled; use central account recovery.');}
 };
}
