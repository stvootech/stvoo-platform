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

// Only Admin supplies SMTP settings and sender/attachment data. Callers can
// never supply a transport, envelope, file path, URL attachment, cc or bcc.
export function createSmtpDelivery({env,createTransport}) {
 return async(message,branding)=>{
  if(['SMTP_HOST','SMTP_USER','SMTP_PASSWORD'].some(key=>!env[key]?.trim()))throw Object.assign(Error('Mail unavailable.'),{code:'MAIL_CONFIGURATION'});
  const port=Number(env.SMTP_PORT||587);
  if(!Number.isInteger(port)||port<1||port>65535||(env.SMTP_SECURE&&!['true','false'].includes(env.SMTP_SECURE)))throw Object.assign(Error('Mail unavailable.'),{code:'MAIL_CONFIGURATION'});
  const configured=branding.senderEmail?.trim()||env.SMTP_FROM?.trim()||env.SMTP_USER;
  const address=configured.match(/<\s*([^<>]+)\s*>$/)?.[1]?.trim()||configured;
  const match=branding.logoDataUrl?.match(/^data:(image\/(png|jpeg|webp|gif));base64,([a-zA-Z0-9+/=]+)$/);
  const attachments=match?[{filename:'branding-logo',content:Buffer.from(match[3],'base64'),contentType:match[1],cid:'crm-branding-logo'}]:[];
  const transport=createTransport({host:env.SMTP_HOST,port,secure:env.SMTP_SECURE?env.SMTP_SECURE==='true':port===465,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},disableFileAccess:true,disableUrlAccess:true});
  try{
   const result=await transport.sendMail({from:{name:branding.name,address},to:message.to,subject:message.subject,text:message.text,html:message.html,attachments,disableFileAccess:true,disableUrlAccess:true});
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
