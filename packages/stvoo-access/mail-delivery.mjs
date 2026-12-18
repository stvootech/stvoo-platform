import {EMAIL_TYPES,emailConfiguration,emailFailureCode} from '../stvoo-email/index.mjs';

const invalid=()=>Object.assign(Error('Invalid email request.'),{status:422});
export function validateWorkspaceMail(message) {
 if(!message||typeof message!=='object'||Array.isArray(message)||Object.keys(message).some(key=>!['typeId','to','subject','text','html'].includes(key)))throw invalid();
 if(!EMAIL_TYPES.some(type=>type.id===message.typeId))throw invalid();
 if(typeof message.to!=='string'||message.to.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(message.to)||/[\r\n,;<>]/.test(message.to))throw invalid();
 if(typeof message.subject!=='string'||!message.subject.trim()||message.subject.length>300||/[\r\n]/.test(message.subject))throw invalid();
 if(typeof message.text!=='string'||!message.text||Buffer.byteLength(message.text)>8192||typeof message.html!=='string'||!message.html||Buffer.byteLength(message.html)>24576)throw invalid();
 return message;
}

const eventFields = Object.freeze({
 'login-alert': ['deviceLabel','ipAddress','signedInAt'],
 'workspace-invitation': ['centralAccount','token'],
});
const cleanText = (value, max) =>
 typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\r\n]/.test(value);
export function validateAccountEmail(event) {
 if(!event||typeof event!=='object'||Array.isArray(event)||!Object.hasOwn(eventFields,event.kind))throw invalid();
 const fields=['kind','email','name',...eventFields[event.kind]];
 if(Object.keys(event).some(key=>!fields.includes(key))||!cleanText(event.name,120)||
   !cleanText(event.email,254)||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(event.email))throw invalid();
 if(event.kind==='login-alert'){
  if(!cleanText(event.deviceLabel,200)||(event.ipAddress!==null&&!cleanText(event.ipAddress,64))||
    typeof event.signedInAt!=='string'||event.signedInAt.length>40||!Number.isFinite(Date.parse(event.signedInAt)))throw invalid();
 }else{
  if(typeof event.centralAccount!=='boolean'||
    (event.token!==undefined&&(typeof event.token!=='string'||!/^[a-f0-9]{64}$/.test(event.token)))||
    (!event.centralAccount&&!event.token))throw invalid();
 }
 return event;
}

// Only Admin supplies SMTP settings and sender/attachment data. Callers can
// never supply a transport, envelope, file path, URL attachment, cc or bcc.
export function createSmtpDelivery({env,createTransport}) {
 return async(message,branding,{retryRejectedSender=false}={})=>{
  if(['SMTP_HOST','SMTP_USER','SMTP_PASSWORD'].some(key=>!env[key]?.trim()))throw Object.assign(Error('Mail unavailable.'),{code:'MAIL_CONFIGURATION'});
  const port=Number(env.SMTP_PORT||587);
  if(!Number.isInteger(port)||port<1||port>65535||(env.SMTP_SECURE&&!['true','false'].includes(env.SMTP_SECURE)))throw Object.assign(Error('Mail unavailable.'),{code:'MAIL_CONFIGURATION'});
  const configured=branding.senderEmail?.trim()||env.SMTP_FROM?.trim()||env.SMTP_USER;
  const address=configured.match(/<\s*([^<>]+)\s*>$/)?.[1]?.trim()||configured;
  const match=branding.logoDataUrl?.match(/^data:(image\/(png|jpeg|webp|gif));base64,([a-zA-Z0-9+/=]+)$/);
  const attachments=match?[{filename:'branding-logo',content:Buffer.from(match[3],'base64'),contentType:match[1],cid:'crm-branding-logo'}]:[];
  const transport=createTransport({host:env.SMTP_HOST,port,secure:env.SMTP_SECURE?env.SMTP_SECURE==='true':port===465,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},disableFileAccess:true,disableUrlAccess:true});
  try{
   const send=sender=>transport.sendMail({from:{name:branding.name,address:sender},to:message.to,subject:message.subject,text:message.text,html:message.html,attachments,disableFileAccess:true,disableUrlAccess:true});
   const result=await send(address).catch(error=>{
    const authenticatedSender=env.SMTP_USER.trim();
    // MAIL FROM was rejected before the server could accept any recipient or message.
    if(retryRejectedSender&&error?.code==='EENVELOPE'&&error.command==='MAIL FROM'&&error.responseCode===501&&address.toLowerCase()!==authenticatedSender.toLowerCase()&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(authenticatedSender))return send(authenticatedSender);
    throw error;
   });
   if(!Array.isArray(result?.accepted)||!result.accepted.length||result.rejected?.length)throw Object.assign(Error('Recipient rejected.'),{code:'EENVELOPE'});
  }finally{transport.close?.();}
 };
}

export function createWorkspaceMailService({env,directory,createTransport,recordEmailStatus}) {
 const deliver=createSmtpDelivery({env,createTransport});
 const report=async event=>{try{await recordEmailStatus(event);}catch{console.error('[stvoo-mail] status_record_failed');}};
 return {
  configuration:async tenantId=>emailConfiguration(env,await directory.branding(tenantId)),
  send:async(tenantId,input)=>{
   const message=validateWorkspaceMail(input);
   try{
    // Resolve trusted workspace identity afresh; never trust caller branding.
    const branding=await directory.branding(tenantId);
    if(EMAIL_TYPES.find(type=>type.id===message.typeId).requiresBrandingSender&&!branding.senderEmail?.trim())throw Object.assign(Error('Workspace sender is not configured.'),{code:'MAIL_SENDER_NOT_CONFIGURED'});
    await deliver(message,branding);
    await report({workspaceId:tenantId,typeId:message.typeId,outcome:'accepted'});
   }catch(error){await report({workspaceId:tenantId,typeId:message.typeId,outcome:'failed',code:emailFailureCode(error)});throw error;}
  }
 };
}
