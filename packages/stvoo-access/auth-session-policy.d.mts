export const LOGIN_OTP_SECONDS: number;
export const SESSION_IDLE_SECONDS: number;
export const SESSION_HEARTBEAT_SECONDS: number;
export const SESSION_RECORD_RETENTION_SECONDS: number;
export const MAX_SESSION_SECONDS: number;
export function loginSessionSeconds(remember?: boolean): number;
export function sessionLifetime(expiresAt: string | Date, now?: number): { expiresAtSeconds: number; maxAge: number };

export function loginCookieLifetime(remember: boolean | undefined, maxAge: number): { maxAge?: number };
export function workspaceSessionDeadline(expiresAt: Date, remember?: boolean, now?: number): Date;
export function startSessionHeartbeat(browser?: Window, fetcher?: typeof fetch): () => void;
