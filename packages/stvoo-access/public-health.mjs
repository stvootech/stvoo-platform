// Process liveness only. No imports, credentials, tenant lookups or DB queries.
// Successful health checks do not assert that authentication/business DBs work.
export function publicHealthReply(method,env=process.env){
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store, max-age=0','x-content-type-options':'nosniff'};
 if(env.STVOO_MAINTENANCE_MODE==='true')return {status:503,headers:{...headers,'x-stvoo-maintenance':'true','retry-after':'600'},body:method==='HEAD'?null:'{"status":"maintenance"}'};
 if(!['GET','HEAD'].includes(method))return {status:405,headers:{...headers,allow:'GET, HEAD'},body:'{"status":"method_not_allowed"}'};
 return {status:200,headers,body:method==='HEAD'?null:'{"status":"ok"}'};
}
