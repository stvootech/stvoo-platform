const denied=()=>Object.assign(Error('Workspace directory access denied.'),{status:403});
export function directoryHost(value){
 if(typeof value!=='string'||value.length>253||!value||value!==value.trim()||!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(value))throw denied();
 return value.toLowerCase();
}
export function createServiceDirectory({registry,eligible,findHost,productId,allowProvisioning=false}){
 async function find(principal,id,connection=true){
  if((productId&&principal.productId!==productId)||!principal.workspaces.includes(id))throw denied();
  if(!await eligible(id,principal.productId))return null;
  const tenant=await registry.findById(id);if(!tenant||!(tenant.status==='ACTIVE'||connection&&allowProvisioning&&tenant.status==='PROVISIONING'))return null;
  const result={id:tenant.id,slug:tenant.slug,name:tenant.name,status:tenant.status,origin:tenant.origin,...(tenant.productId?{productId:tenant.productId,clientId:tenant.clientId}:{})};
  if(connection)Object.assign(result,{databaseUrl:tenant.databaseUrl,databaseIdentityHash:tenant.databaseIdentityHash,databaseSecretKey:'REMOTE_MANAGED'});
  return result;
 }
 return {
  directoryFindById:(principal,id)=>find(principal,id),
  directoryFindByHost:async(principal,host)=>{
   const id=await findHost(directoryHost(host));
   // Unknown and unassigned domains have the same response; no inventory leak.
   return id&&principal.workspaces.includes(id)?find(principal,id):null;
  },
  directoryList:async principal=>{
   const result=[];
   for(const id of principal.workspaces){const tenant=await find(principal,id,false);if(tenant)result.push(tenant);}
   return result;
  }
 };
}
