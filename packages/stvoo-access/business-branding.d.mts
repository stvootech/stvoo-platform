export const BUSINESS_PRODUCT_NAME: 'Stvoo Business';
export const BUSINESS_PRODUCT_SLUG: 'stvoo-business';
export const BUSINESS_PRODUCT_INITIALS: 'ST';
export const DEFAULT_EMAIL_BRAND: 'Stvoo';
export function businessDisplayName(name?: string | null): string;
export function businessEmailName(name?: string | null): string;
export function businessCatalogName(productId: string, name: string): string;
export function businessCatalogSlug(productId: string): string;
