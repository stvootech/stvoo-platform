// Log categories only: never serialize mail errors, credentials or reset tokens.
export function recoveryFailureCode(error) {
  const code = error?.code || error?.errorCode;
  if (typeof code === 'string' && /^P\d{4}$/.test(code)) return code;
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENOTFOUND', 'EDNS', 'ECONNECTION', 'RECOVERY_TIMEOUT', 'RECOVERY_NOT_READY', 'MAIL_CONFIGURATION', 'MAIL_SENDER_NOT_CONFIGURED', 'WORKSPACE_REQUEST_FINISHED', 'WORKSPACE_UNAVAILABLE', 'EAUTH', 'ESOCKET', 'EENVELOPE', 'EMESSAGE', 'ETLS'].includes(code)) return code;
  if (typeof code === 'string' && /^RECOVERY_HTTP_[1-5]\d\d$/.test(code)) return code;
  return 'RECOVERY_FAILED';
}
