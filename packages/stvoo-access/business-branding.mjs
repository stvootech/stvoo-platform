import {isBusinessProduct} from './business-product.mjs';
// Product identity for the Business app; central/company branding is separate.
export const BUSINESS_PRODUCT_NAME = 'Stvoo Business';
export const MODULAR_PRODUCT_NAME = 'Stvoo Modular';
export const BUSINESS_PRODUCT_SLUG = 'stvoo-business';
export const BUSINESS_PRODUCT_INITIALS = 'ST';
export const DEFAULT_EMAIL_BRAND = 'Stvoo';

export function businessDisplayName(name) {
 const value=name?.trim()||'';
 return !value||/^(crm|stvoo|stvoo crm|stvoo business)$/i.test(value)?BUSINESS_PRODUCT_NAME:value;
}

export function workspaceDisplayName(product, name) {
 return product === 'business' ? businessDisplayName(name) : name?.trim() || MODULAR_PRODUCT_NAME;
}

export function businessEmailName(name) {
 const value=name?.trim()||'';
 return !value||/^(crm|stvoo|stvoo crm|stvoo business)$/i.test(value)?DEFAULT_EMAIL_BRAND:value;
}

// Public catalog naming is separate from the existing database/service identity.
export const businessCatalogName = (productId, name) => isBusinessProduct(productId)?BUSINESS_PRODUCT_NAME:name;
export const businessCatalogSlug = productId => isBusinessProduct(productId)?BUSINESS_PRODUCT_SLUG:productId;
