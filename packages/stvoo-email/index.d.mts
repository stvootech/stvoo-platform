export const EMAIL_TYPES: ReadonlyArray<{id: string; label: string; requiresBrandingSender?: boolean}>;
export function emailConfiguration(env: Record<string,string|undefined>, branding?: {senderEmail?: string|null}): Array<{id: string;label: string;configured: boolean;missing: string[]}>;
export function emailFailureCode(error: unknown): string;
