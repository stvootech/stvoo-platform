import {isAccountServiceProduct,isModularProduct,modularServiceOperations} from './service-identities.mjs';
import {randomBytes} from 'node:crypto';
import {centralOrigin,accountServiceProof,verifyAccountServiceProof} from './central-protocol.mjs';
import {emailFailureCode} from '../stvoo-email/index.mjs';
import {validateAccountEmail,validateWorkspaceMail} from './mail-delivery.mjs';
import {serviceIdentity,serviceGrant,serviceGrantsMode,DIRECTORY_OPERATIONS} from './service-identities.mjs';

export const ACCOUNT_SERVICE_PATH='/api/account-service';
const id=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const failureCode=error=>typeof error?.code==='string'&&(/^P\d{4}$/.test(error.code)||['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','ACCOUNT_HANDOFF_EXPIRED'].includes(error.code))?error.code:'SERVICE_OPERATION_FAILED';
const operations={beginWorkspaceLogin:2,resendWorkspaceLogin:3,cancelWorkspaceLogin:1,completeWorkspaceLogin:5,verify:2,changePassword:3,requestReset:3,validReset:1,resetPassword:3,redeem:1,recordEmailStatus:1,sendWorkspaceMail:1,sendAccountEmail:1,emailConfiguration:0,directoryList:0,directoryFindById:1,directoryFindByHost:1};
export function accountServiceConfig(env){
 const origin=centralOrigin(env.CENTRAL_AUTHORITY_ORIGIN,env.NODE_ENV==='production');
 const secret=env.CENTRAL_SERVICE_SECRET;
 if(typeof secret!=='string'||secret.length<32||[env.CENTRAL_SESSION_SECRET,env.CENTRAL_EXCHANGE_SECRET].includes(secret))throw Error('Use a separate account service secret.');
 if(env.CENTRAL_SERVICE_ID&&!id(env.CENTRAL_SERVICE_ID))throw Error('Invalid service identity.');
 return {origin,secret,serviceId:env.CENTRAL_SERVICE_ID};
}
async function boundedText(response,limit){
 if(Number(response.headers.get('content-length'))>limit)throw Error('Account response is too large.');
 const reader=response.body?.getReader();if(!reader)return '';
 const chunks=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('Account response is too large.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return Buffer.concat(chunks).toString('utf8');
}
export function createAccountServiceClient({env=process.env,tenantId,fetcher=fetch}={}){
 const config=accountServiceConfig(env);
 async function call(operation,args,scope){
  const workspace=scope||tenantId?.();if(!id(workspace))throw Error('Workspace context is required.');
  const body=JSON.stringify({audience:config.origin,requestId:randomBytes(24).toString('hex'),tenantId:workspace,operation,args,...(config.serviceId?{serviceId:config.serviceId}:{})});
  if(Buffer.byteLength(body)>32768)throw Error('Account request is too large.');
  const stamp=String(Date.now());
  let response,data;
  try{
   response=await fetcher(config.origin+ACCOUNT_SERVICE_PATH,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),headers:{'content-type':'application/json','x-stvoo-access-time':stamp,'x-stvoo-access-proof':accountServiceProof(config.secret,stamp,ACCOUNT_SERVICE_PATH,body)},body});
   data=JSON.parse(await boundedText(response,32768));
  }catch{throw Object.assign(Error('Account service is temporarily unavailable.'),{status:503});}
  if(!response.ok||data?.ok!==true)throw Object.assign(Error('Account service request failed.'),{status:[400,401,403,409,422,429].includes(response.status)?response.status:503,...(operation==='sendWorkspaceMail'?{code:emailFailureCode({code:data?.code})}:{}),retryAfter:Math.max(1,Math.min(86400,Number(response.headers.get('retry-after'))||900))});
  return data.value;
 }
 return {
  directoryList:()=>call('directoryList',[],'_directory'),
  directoryFindByHost:host=>call('directoryFindByHost',[host],'_directory'),
  directoryFindById:scope=>call('directoryFindById',[scope],scope),
  sendAccountEmail:event=>call('sendWorkspaceMail',[event]),
  sendWorkspaceMail:message=>call('sendWorkspaceMail',[validateWorkspaceMail(message)]),
  emailConfiguration:()=>call('emailConfiguration',[]),
  beginWorkspaceLogin:(input,flow)=>call('beginWorkspaceLogin',[input,flow]),
  resendWorkspaceLogin:(challenge,ip,scope)=>call('resendWorkspaceLogin',[challenge,ip,scope]),
  cancelWorkspaceLogin:challenge=>call('cancelWorkspaceLogin',[challenge]),
  completeWorkspaceLogin:(challenge,code,ip,flow,origin)=>call('completeWorkspaceLogin',[challenge,code,ip,flow,origin]),
  verify:(proof,workspace)=>call('verify',[proof,workspace],workspace?.tenantId),
  changePassword:(...args)=>call('changePassword',args),
  requestReset:(identifier,ip,options)=>call('requestReset',[identifier,ip,options]),
  validReset:token=>call('validReset',[token]),
  resetPassword:(...args)=>call('resetPassword',args),
  redeem:input=>call('redeem',[input],input?.tenantId),
  recordEmailStatus:event=>call('recordEmailStatus',[event],event?.workspaceId),
  close:async()=>{}
 };
}

// Authentication precedes database initialization. Nonces must be claimed in
// durable storage, so replay prevention also works across managed app workers.
export function createAccountServiceHandler({env,getAuthority,getMailService,getDirectory,loadWorkspaceGrants,claimNonce,authorizeWorkspace,logFailure=record=>console.error('[stvoo-access] service_failed',record)}){
 const config={origin:centralOrigin(env.CENTRAL_AUTHORITY_ORIGIN,env.NODE_ENV==='production')};
 return async request=>{
  const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
  if(request.method!=='POST')return json({ok:false},405);
  const url=new URL(request.url);
  if(url.origin!==config.origin||url.pathname!==ACCOUNT_SERVICE_PATH||url.search||request.headers.get('origin'))return json({ok:false},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({ok:false},415);
  let body;try{body=await boundedText(request,32768);}catch{return json({ok:false},413);}
  let frame;try{frame=JSON.parse(body);}catch{return json({ok:false},422);}
  let principal;try{principal=serviceIdentity(env,frame?.serviceId);}catch{return json({ok:false},503);}
  if(!principal||typeof principal.secret!=='string'||principal.secret.length<32||!verifyAccountServiceProof(principal.secret,request.headers.get('x-stvoo-access-time'),ACCOUNT_SERVICE_PATH,body,request.headers.get('x-stvoo-access-proof')))return json({ok:false},401);
  if(frame?.audience!==config.origin||!id(frame?.tenantId)||!/^[a-f0-9]{48}$/.test(frame?.requestId||'')||typeof frame?.operation!=='string'||!Object.hasOwn(operations,frame.operation)||!Array.isArray(frame.args)||frame.args.length!==operations[frame.operation])return json({ok:false},422);
  try{
   if(!principal.legacy&&(!isAccountServiceProduct(principal.productId)||!principal.operations.includes(frame.operation)||(isModularProduct(principal.productId)&&!modularServiceOperations.includes(frame.operation)&&!(env.ADMIN_MODULAR_DATABASE_ISOLATION==='true'&&DIRECTORY_OPERATIONS.includes(frame.operation)))))return json({ok:false},403);
   if(serviceGrantsMode(env)==='database'){
    if(principal.legacy)return json({ok:false},403);
    const workspaces=await loadWorkspaceGrants(principal);
    if(!Array.isArray(workspaces)||workspaces.some(workspace=>!id(workspace)))throw Error('Invalid database service grants.');
    principal={...principal,workspaces};
   }
   if(!serviceGrant(principal,frame.operation,frame.tenantId,env))return json({ok:false},403);
   if(!await claimNonce(frame.requestId,principal.id))return json({ok:false},409);
   if(DIRECTORY_OPERATIONS.includes(frame.operation)){
    if(principal.legacy)return json({ok:false},403);
    if(frame.operation==='directoryFindById'&&frame.args[0]!==frame.tenantId)return json({ok:false},403);
    if(frame.operation!=='directoryFindById'&&frame.tenantId!=='_directory')return json({ok:false},403);
    const directory=await getDirectory(principal);
    const value=await directory[frame.operation](principal,frame.args[0]);
    return json({ok:true,value:value??null});
   }
   const binding=await authorizeWorkspace(frame.tenantId,principal);if(!binding||(isModularProduct(principal.productId)&&binding.productId!==principal.productId))return json({ok:false},403);
   const args=frame.args,op=frame.operation;
   if(op==='sendAccountEmail'||(op==='sendWorkspaceMail'&&args[0]?.kind)){
    const event=validateAccountEmail(args[0]);
    await (await getMailService()).sendAccountEmail({
     tenantId:frame.tenantId,origin:binding.origin,appId:isModularProduct(principal.productId)?'stvoo-modular':'crm',
    },event);
    return json({ok:true,value:null});
   }
   if(op==='sendWorkspaceMail'){
    validateWorkspaceMail(args[0]);
    await (await getMailService()).send(frame.tenantId,args[0]);
    return json({ok:true,value:null});
   }
   if(op==='emailConfiguration')return json({ok:true,value:await (await getMailService()).configuration(frame.tenantId)});
   if(op==='beginWorkspaceLogin'&&args[1]?.tenantId!==frame.tenantId)return json({ok:false},403);
   if(op==='resendWorkspaceLogin'&&args[2]!==frame.tenantId)return json({ok:false},403);
   if(op==='completeWorkspaceLogin'&&(args[3]?.tenantId!==frame.tenantId||!(binding.origins||[binding.origin]).includes(args[4])))return json({ok:false},403);
   if(op==='verify'&&args[1]?.tenantId!==frame.tenantId)return json({ok:false},403);
   if(op==='requestReset'&&args[2]?.tenantId!==frame.tenantId)return json({ok:false},403);
   if(op==='redeem'&&args[0]?.tenantId!==frame.tenantId)return json({ok:false},403);
   if(op==='recordEmailStatus'&&args[0]?.workspaceId!==frame.tenantId)return json({ok:false},403);
   const authority=await getAuthority();
   const value=op==='resetPassword'||op==='changePassword'?await authority[op](...args,{tenantId:frame.tenantId}):await authority[op](...args);
   return json({ok:true,value:value??null});
  }catch(error){const status=[400,401,403,409,422,429].includes(error?.status)?error.status:503;try{logFailure({operation:frame.operation,status,code:failureCode(error)});}catch{/* diagnostics cannot change authorization or the response */}return json({ok:false,...(frame.operation==='sendWorkspaceMail'?{code:emailFailureCode(error)}:{})},status,status===429?{'retry-after':String(Math.max(1,Math.min(86400,Number(error.retryAfter)||900)))}:{});}
 };
}
