// One app-independent catalog. Admin discovers this list through the signed
// status protocol; it never maintains its own copy of the email types.
export const EMAIL_TYPES = Object.freeze([
  { id: 'login-otp', label: 'Login OTP', requiresBrandingSender: true },
  { id: 'login-alert', label: 'Login alert' },
  { id: 'password-reset', label: 'Password reset' },
  { id: 'password-changed', label: 'Password changed' },
  { id: 'workspace-invitation', label: 'Workspace invitation' }
].map(Object.freeze));

export function emailConfiguration(env, branding = {}) {
  return EMAIL_TYPES.map(type => {
    const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'].filter(key => !env[key]?.trim());
    const port = Number(env.SMTP_PORT || 587);
    if (!Number.isInteger(port) || port < 1 || port > 65535) missing.push('SMTP_PORT');
    if (env.SMTP_SECURE && !['true', 'false'].includes(env.SMTP_SECURE)) missing.push('SMTP_SECURE');
    if (type.requiresBrandingSender && !branding.senderEmail?.trim()) missing.push('BRANDING_SENDER');
    return { id: type.id, label: type.label, configured: missing.length === 0, missing };
  });
}

export function emailFailureCode(error) {
  return ['MAIL_CONFIGURATION','MAIL_SENDER_NOT_CONFIGURED','EAUTH','ECONNREFUSED','ECONNRESET','ETIMEDOUT','EHOSTUNREACH','ENOTFOUND','ESOCKET','EENVELOPE','EMESSAGE','ETLS'].includes(error?.code) ? error.code : 'DELIVERY_FAILED';
}
