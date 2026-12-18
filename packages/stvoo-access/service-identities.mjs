import {isBusinessProduct} from './business-product.mjs';
export const isModularProduct=value=>value==='stvoo-modular';
export const isAccountServiceProduct=value=>isBusinessProduct(value)||isModularProduct(value);
export const modularServiceOperations=Object.freeze(['redeem','verify','beginWorkspaceLogin','resendWorkspaceLogin','cancelWorkspaceLogin','completeWorkspaceLogin','requestReset','validReset','resetPassword','sendAccountEmail']);
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
export const DIRECTORY_OPERATIONS=Object.freeze(['directoryList','directoryFindById','directoryFindByHost']);
export function serviceGrantsMode(env){
 const mode=env.CENTRAL_SERVICE_GRANTS_MODE||'environment';
 if(!['environment','database'].includes(mode))throw Error('Invalid service grant mode.');
 return mode;
}
export function serviceIdentity(env,serviceId){
 const database=serviceGrantsMode(env)==='database';
 if(!env.CENTRAL_SERVICE_CLIENTS){
  if(env.CENTRAL_LEGACY_SERVICE_ENABLED==='false'||serviceId!==undefined)return null;
  if(typeof env.CENTRAL_SERVICE_SECRET!=='string'||env.CENTRAL_SERVICE_SECRET.length<32||[env.CENTRAL_SESSION_SECRET,env.CENTRAL_EXCHANGE_SECRET].includes(env.CENTRAL_SERVICE_SECRET))throw Error('Invalid legacy service configuration.');
  return {id:'legacy',secret:env.CENTRAL_SERVICE_SECRET,legacy:true};
 }
 let entries;try{entries=JSON.parse(env.CENTRAL_SERVICE_CLIENTS);}catch{throw Error('Invalid service identity configuration.');}
 if(!Array.isArray(entries)||!entries.length||entries.length>100)throw Error('Invalid service identity configuration.');
 const ids=new Set(),secrets=new Set();
 for(const entry of entries){
  const workspaces=database&&entry?.workspaces===undefined?[]:entry?.workspaces;
  if(!entry||!identifier(entry.id)||ids.has(entry.id)||typeof entry.secret!=='string'||!/^[A-Za-z0-9_-]{32,256}$/.test(entry.secret)||secrets.has(entry.secret)||[env.CENTRAL_SESSION_SECRET,env.CENTRAL_EXCHANGE_SECRET].includes(entry.secret)||!identifier(entry.productId)||!Array.isArray(workspaces)||(!database&&!workspaces.length)||workspaces.length>1000||!workspaces.every(value=>identifier(value)&&value!=='_directory')||new Set(workspaces).size!==workspaces.length||!Array.isArray(entry.operations)||!entry.operations.length||!entry.operations.every(identifier)||new Set(entry.operations).size!==entry.operations.length||(entry.enabled!==undefined&&typeof entry.enabled!=='boolean'))throw Error('Invalid service identity configuration.');
  ids.add(entry.id);secrets.add(entry.secret);
 }
 return entries.find(entry=>entry.id===serviceId&&entry.enabled!==false)||null;
}
export function serviceGrant(principal,operation,tenantId,env={}){
 if(principal?.legacy)return !DIRECTORY_OPERATIONS.includes(operation);
 return Boolean(principal&&isAccountServiceProduct(principal.productId)&&(!isModularProduct(principal.productId)||modularServiceOperations.includes(operation)||(env.ADMIN_MODULAR_DATABASE_ISOLATION==='true'&&DIRECTORY_OPERATIONS.includes(operation)))&&principal.operations.includes(operation)&&(DIRECTORY_OPERATIONS.includes(operation)&&tenantId==='_directory'||principal.workspaces?.includes(tenantId)));
}
