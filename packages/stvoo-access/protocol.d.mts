export function sha256(value:string|Uint8Array):string;
export function pkceChallenge(value:string):string;
export function accountServiceProof(secret:string,stamp:string,path:string,body:string):string;
export function verifyAccountServiceProof(secret:string,stamp:string,path:string,body:string,proof:string,now?:number):boolean;
