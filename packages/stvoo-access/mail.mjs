import {createAccountMailTemplates} from './mail-templates.mjs';
import {emailFailureCode} from '../stvoo-email/index.mjs';
import {DEFAULT_LOGO_DATA_URL} from './default-logo.mjs';
import {createSmtpDelivery} from './mail-delivery.mjs';
import {DEFAULT_EMAIL_BRAND,workspaceDisplayName} from './business-branding.mjs';
import {recoveryFailureCode} from './recovery-diagnostics.mjs';

export function createAuthorityMail({env,directory,modularBranding=async()=>null,createTransport,recordEmailStatus,logFailure=record=>console.error('[stvoo-access] account_mail_failed',record),defaultBranding={name:DEFAULT_EMAIL_BRAND,logoDataUrl:DEFAULT_LOGO_DATA_URL,senderEmail:env.SMTP_FROM?.trim()||env.SMTP_USER?.trim()||null}}){
 const deliver=createSmtpDelivery({env,createTransport});
 return async({kind,email,value,workspace,central,origin,event})=>{
  const typeId={otp:'login-otp',reset:'password-reset',changed:'password-changed','login-alert':'login-alert','workspace-invitation':'workspace-invitation'}[kind];
  if(!typeId)throw Error('Unsupported account mail.');
  const startedAt=Date.now();let stage='branding';
  const report=async outcome=>{if(workspace?.appId==='stvoo-modular')return;try{await recordEmailStatus({workspaceId:workspace.tenantId,typeId,outcome:outcome.outcome,code:outcome.code});}catch{console.error('[stvoo-access] mail_status_unavailable');}};
  try{
   const modular=workspace?.appId==='stvoo-modular';
   const saved=central?defaultBranding:modular?await modularBranding(workspace):await directory.branding(workspace.tenantId);
   stage='template';
   const branding=modular?{...defaultBranding,name:saved?.name,logoDataUrl:saved?.logoDataUrl}:saved;
   const appOrigin=central?origin:workspace.origin;
   const templates=createAccountMailTemplates({
    getAppBranding:async()=>({...branding,name:workspaceDisplayName(modular?'modular':'business',branding.name),logoDataUrl:branding.logoDataUrl||defaultBranding.logoDataUrl,senderEmail:branding.senderEmail?.trim()||defaultBranding.senderEmail}),
    DEFAULT_APP_BRANDING:{...defaultBranding,name:DEFAULT_EMAIL_BRAND},crmTitle:name=>name,
    displayDateTimeValue:date=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(date),
    appUrl:()=>appOrigin,resetUrl:(token,base)=>`${base||appOrigin}/reset-password?token=${encodeURIComponent(token)}`,
    reportEmailAttempt:async()=>{},
    sendMail:(message,sender)=>{stage='smtp';return deliver(message,sender,{retryRejectedSender:true});}
   });
   if(kind==='otp')await templates.sendLoginOtpEmail({name:'there',email},value,central);
   else if(kind==='reset')await templates.sendPasswordResetEmail({name:'there',email},value,appOrigin,central,30);
   else if(kind==='changed')await templates.sendPasswordChangedEmail({name:'there',email},new Date(),appOrigin,central);
   else if(kind==='login-alert')await templates.sendLoginAlertEmail({name:event.name,email},{deviceLabel:event.deviceLabel,ipAddress:event.ipAddress,signedInAt:new Date(event.signedInAt)},modular?'/workspace?tab=profile':'/profile');
   else {
    const link=modular?appOrigin+'/join?token='+encodeURIComponent(event.token)
      :event.centralAccount?appOrigin+'/forgot-password':appOrigin+'/reset-password?token='+encodeURIComponent(event.token);
    await templates.sendWorkspaceInvitationEmail({name:event.name,email},link,event.centralAccount||modular);
   }
   await report({outcome:'accepted'});
  }catch(error){
   const workspaceId=typeof workspace?.tenantId==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(workspace.tenantId)?workspace.tenantId:undefined;
   const responseCode=error?.responseCode;
   const smtpCommand=['MAIL FROM','RCPT TO','DATA'].includes(error?.command)?error.command:undefined;
   // Closed diagnostic fields only; SMTP response text can contain addresses,
   // credentials or provider details and must never be serialized here.
   try{logFailure({workspaceId,typeId,stage,code:recoveryFailureCode(error),elapsedMs:Date.now()-startedAt,
    ...(stage==='smtp'&&smtpCommand?{smtpCommand}:{}),
    ...(stage==='smtp'&&Number.isInteger(responseCode)&&responseCode>=400&&responseCode<=599?{responseCode}:{})});}catch{/* Diagnostics must preserve the original failure. */}
   await report({outcome:'failed',code:emailFailureCode(error)});throw error;
  }
 };
}
