import {BUSINESS_PRODUCT_SQL} from './business-product.mjs';
import { EMAIL_TYPES, emailFailureCode } from '../stvoo-email/index.mjs';

export async function recordEmailStatus(db, event) {
  if (!event || !/^[A-Za-z0-9_-]{1,100}$/.test(event.workspaceId || '') || !EMAIL_TYPES.some(type => type.id === event.typeId) || !['accepted','failed'].includes(event.outcome)) throw new Error('Invalid email status.');
  const [workspace] = await db.$queryRawUnsafe(("SELECT id FROM Workspace WHERE productId=" + BUSINESS_PRODUCT_SQL + " AND externalId=?"), event.workspaceId);
  if (!workspace) throw new Error('Unregistered email workspace.');
  // No recipient, subject, payload, credential or arbitrary exception data.
  const failed = event.outcome === 'failed';
  await db.$executeRawUnsafe(("INSERT INTO EmailDeliveryStatus(productId,workspaceId,typeId,lastAcceptedAt,lastFailedAt,lastFailureCode)\n    VALUES (" + BUSINESS_PRODUCT_SQL + ",?,?,IF(?,NULL,CURRENT_TIMESTAMP(3)),IF(?,CURRENT_TIMESTAMP(3),NULL),?)\n    ON DUPLICATE KEY UPDATE lastAcceptedAt=IF(?,lastAcceptedAt,CURRENT_TIMESTAMP(3)),\n      lastFailedAt=IF(?,CURRENT_TIMESTAMP(3),lastFailedAt),lastFailureCode=IF(?,?,lastFailureCode)"),
    event.workspaceId,event.typeId,failed,failed,failed?emailFailureCode({code:event.code}):null,failed,failed,failed,failed?emailFailureCode({code:event.code}):null);
}
