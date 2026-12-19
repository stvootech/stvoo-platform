type Recipient = { name: string; email: string };
type SignIn = { deviceLabel: string; ipAddress: string | null; signedInAt: Date };
type Invitation = { centralAccount: true; token?: string } | { centralAccount: false; token: string };

type LoginAlertPayload = Recipient & Omit<SignIn, 'signedInAt'> & {
  kind: 'login-alert';
  signedInAt: string;
};
type WorkspaceInvitationPayload = Recipient & Invitation & { kind: 'workspace-invitation' };

export type AccountEmailPayload = LoginAlertPayload | WorkspaceInvitationPayload;
export function loginAlertPayload(recipient: Recipient, signIn: SignIn): LoginAlertPayload;
export function workspaceInvitationPayload(recipient: Recipient, invitation: Invitation): WorkspaceInvitationPayload;
