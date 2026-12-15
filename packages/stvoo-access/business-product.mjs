export const BUSINESS_PRODUCT_ID = 'stvoo-business';
export const LEGACY_BUSINESS_PRODUCT_ID = 'stvoo-crm';
export const isBusinessProduct = value => value===BUSINESS_PRODUCT_ID||value===LEGACY_BUSINESS_PRODUCT_ID;
export const sameProduct = (left,right) => left===right||(isBusinessProduct(left)&&isBusinessProduct(right));

// Fixed, trusted SQL expression. A scalar subquery deliberately fails if both
// IDs exist, rather than combining two independently configured products.
// Before migration it resolves the legacy row; after commit it resolves the new row.
export const BUSINESS_PRODUCT_SQL = "(SELECT id FROM Product WHERE id IN ('stvoo-crm','stvoo-business'))";
