import type { Prisma } from '@prisma/client';
import { ConflictError } from '../../shared/errors.js';
import { ADJUST_MAX_IDR } from '../billing/wallet.js';

/** What one admin key may move in 24 hours, credits and debits added up. A person at the panel, with a second factor, is not limited. */
export const KEY_DAILY_ADJUST_MAX_IDR = ADJUST_MAX_IDR;

/** Counts what this key already moved, from the audit rows written with each change. Call inside the change's transaction. */
export async function assertKeyWalletLimit(tx: Prisma.TransactionClient, key: { id: string; prefix: string }, amountIdr: number): Promise<void> {
  // Holds the key's row, so two requests at once cannot both fit under the limit.
  await tx.$queryRaw`SELECT "id" FROM "AdminApiKey" WHERE "id" = ${key.id}::uuid FOR UPDATE`;
  const [row] = await tx.$queryRaw<{ moved: bigint }[]>`
    SELECT COALESCE(SUM(ABS(("detail"->>'amountIdr')::bigint)), 0)::bigint AS "moved" FROM "AuditLog"
    WHERE "action" = 'POST /customers/:tenantId/wallet/adjust' AND "detail"->>'keyPrefix' = ${key.prefix}
      AND "createdAt" > now() - interval '24 hours'`;
  if (Number(row!.moved) + Math.abs(amountIdr) > KEY_DAILY_ADJUST_MAX_IDR) {
    throw new ConflictError('This key reached its wallet limit for 24 hours. Use the admin panel.', 'key_daily_limit');
  }
}
