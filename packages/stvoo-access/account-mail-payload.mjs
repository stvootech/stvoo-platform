// Project only the fields allowed by the account email service.
export function loginAlertPayload(recipient, signIn) {
  return {
    kind: 'login-alert',
    name: recipient.name,
    email: recipient.email,
    deviceLabel: signIn.deviceLabel,
    ipAddress: signIn.ipAddress,
    signedInAt: signIn.signedInAt.toISOString(),
  };
}

export function workspaceInvitationPayload(recipient, { centralAccount, token }) {
  return {
    kind: 'workspace-invitation',
    name: recipient.name,
    email: recipient.email,
    centralAccount,
    token,
  };
}
