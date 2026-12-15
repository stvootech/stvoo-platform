import {createAccountMailTemplates} from './mail-templates.mjs';
import {emailFailureCode} from '../stvoo-email/index.mjs';
import {DEFAULT_LOGO_DATA_URL} from './default-logo.mjs';
import {createSmtpDelivery} from './mail-delivery.mjs';
import {recoveryFailureCode} from './recovery-diagnostics.mjs';

export function createAuthorityMail({env,directory,createTransport,recordEmailStatus,logFailure=record=>console.error('[stvoo-access] account_mail_failed',record),defaultBranding={name:'Stvoo',logoDataUrl:DEFAULT_LOGO_DATA_URL,senderEmail:null}}){
 const deliver=createSmtpDelivery({env,createTransport});
 return async({kind,email,value,workspace,central,origin})=>{
  const typeId={otp:'login-otp',reset:'password-reset',changed:'password-changed'}[kind];
  if(!typeId)throw Error('Unsupported account mail.');
  const startedAt=Date.now();let stage='branding';
  const report=async outcome=>{if(workspace?.appId==='stvoo-modular')return;try{await recordEmailStatus({workspaceId:workspace.tenantId,typeId,outcome:outcome.outcome,code:outcome.code});}catch{console.error('[stvoo-access] mail_status_unavailable');}};
  try{
   const branding=workspace?.appId==='stvoo-modular'?defaultBranding:await directory.branding(workspace.tenantId);
   stage='template';
   const appOrigin=kind==='reset'&&!central?workspace.origin:origin;
   const templates=createAccountMailTemplates({
    getAppBranding:async()=>branding,DEFAULT_APP_BRANDING:defaultBranding,crmTitle:name=>name?.trim()||'Stvoo',
    displayDateTimeValue:date=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(date),
    appUrl:()=>appOrigin,resetUrl:(token,base)=>`${base||appOrigin}/reset-password?token=${encodeURIComponent(token)}`,
    reportEmailAttempt:async()=>{},
    sendMail:(...args)=>{stage='smtp';return deliver(...args);}
   });
   if(kind==='otp')await templates.sendLoginOtpEmail({name:'there',email},value,central);
   else if(kind==='reset')await templates.sendPasswordResetEmail({name:'there',email},value,appOrigin,central,30);
   else await templates.sendPasswordChangedEmail({name:'there',email},new Date(),appOrigin,true);
   await report({outcome:'accepted'});
  }catch(error){
   const workspaceId=typeof workspace?.tenantId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(workspace.tenantId)?workspace.tenantId:undefined;
   const responseCode=error?.responseCode;
   // Closed diagnostic fields only; SMTP response text can contain addresses,
   // credentials or provider details and must never be serialized here.
   try{logFailure({workspaceId,typeId,stage,code:recoveryFailureCode(error),elapsedMs:Date.now()-startedAt,
    ...(stage==='smtp'&&Number.isInteger(responseCode)&&responseCode>=400&&responseCode<=599?{responseCode}:{})});}catch{/* Diagnostics must preserve the original failure. */}
   await report({outcome:'failed',code:emailFailureCode(error)});throw error;
  }
 };
}
