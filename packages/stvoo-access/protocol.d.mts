export function sha256(value:string|Uint8Array):string;
export function pkceChallenge(value:string):string;
export function accountServiceProof(secret:string,stamp:string,path:string,body:string):string;
export function verifyAccountServiceProof(secret:string,stamp:string,path:string,body:string,proof:string,now?:number):boolean;
export function isWorkspaceAccountPage(url?: string): boolean;
export function proxyWorkspaceAccountUi(
  request: import('node:http').IncomingMessage,
  response: import('node:http').ServerResponse,
  options: {
    origin?: string;
    product: 'business' | 'modular';
    workspace?: boolean;
    hasSession: boolean;
    hasPendingOtp: boolean;
    readBranding?: () => Promise<{name?: string | null; logoDataUrl?: string | null} | null>;
    fetcher?: typeof fetch;
  },
): Promise<boolean>;
export function loginSessionSeconds(remember?: boolean): number;
export function sessionLifetime(expiresAt: string | Date, now?: number): { expiresAtSeconds: number; maxAge: number };
export function loginCookieLifetime(remember: boolean | undefined, maxAge: number): { maxAge?: number };
