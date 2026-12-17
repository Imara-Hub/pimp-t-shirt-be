import mongoose, { type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { nextSequence } from '../../lib/counters/counters.ts';
import { findByIdOrThrow, findVisibleOrThrow, isDuplicateKey, ownerScope } from '../../lib/db/find.ts';
import { appError, ErrorCode, notFound } from '../../lib/errors/errors.ts';
import { createdBetween, findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { PAYMENT_METHODS } from '../../shared/constants/payments.ts';
import { MAX_STOCK_QUANTITY } from '../../shared/constants/stock.ts';
import { moneySchema } from '../../shared/schemas/money.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import { ProductModel } from '../catalogue/model.ts';
import { CustomerModel } from '../customers/model.ts';
import { chargeOpenShift } from '../shifts/service.ts';
import { VariantModel } from '../stock/model.ts';
import { applyStockMovement } from '../stock/service.ts';
import type { UserDoc } from '../users/model.ts';
import { SALE_STATUSES, SaleModel, type PaymentRecord, type SaleDoc, type SaleLineRecord } from './model.ts';

const createSaleSchema = z.object({
  clientRequestId: z.string().trim().min(8).max(64),
  customerId: objectIdSchema.nullish(),
  lines: z
    .array(z.object({ variantId: objectIdSchema, quantity: z.number().int().min(1).max(MAX_STOCK_QUANTITY) }))
    .min(1, 'add at least one item')
    .max(50),
  payments: z
    .array(
      z.object({
        method: z.enum(PAYMENT_METHODS),
        amount: moneySchema.min(1, 'must be more than 0'),
        reference: z.string().trim().max(40).nullish(),
      }),
    )
    .min(1, 'add how the customer paid')
    .max(6),
});

const refundSaleSchema = z.object({ reason: noteSchema.min(3, 'say why, in at least 3 characters') });

const listSalesSchema = z.object({
  filter: z
    .object({
      shiftId: objectIdSchema.nullish(),
      cashierId: objectIdSchema.nullish(),
      status: z.enum(SALE_STATUSES).nullish(),
      from: z.date().nullish(),
      to: z.date().nullish(),
    })
    .nullish(),
  ...pageArgs,
});

/**
 * Sells shirts off the shelf. Prices and costs come from the catalogue, never from the till; payments must add up
 * to the total exactly. In one transaction: the number, the stock, the shift's takings and the sale itself.
 * Idempotent on clientRequestId: a retry after a lost response gets the first sale back instead of a second one.
 */
export async function createSale(actor: UserDoc, input: unknown): Promise<SaleDoc> {
  const data = parseInput(createSaleSchema, input);
  const earlier = await findRetry(actor, data.clientRequestId);
  if (earlier) return earlier;

  try {
    return await mongoose.connection.transaction(async (session) => {
      const lines = await priceLines(mergeLines(data.lines), session);
      const total = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
      const paid = data.payments.reduce((sum, payment) => sum + payment.amount, 0);
      if (paid !== total) throw fieldError('payments', `Payments add up to ${paid} but the sale is ${total}.`);
      if (data.customerId && !(await CustomerModel.exists({ _id: data.customerId }).session(session))) {
        throw notFound('Customer');
      }
      // Cash has no transaction id; anything typed there is dropped.
      const payments: PaymentRecord[] = data.payments.map(({ method, amount, reference }) => ({
        method,
        amount,
        reference: method === 'CASH' ? null : reference || null,
      }));

      const shift = await chargeOpenShift(session, actor, payments, 1);
      const number = `S-${String(await nextSequence('sale', session)).padStart(6, '0')}`;
      for (const line of lines) {
        await applyStockMovement(session, {
          variantId: line.variantId.toString(),
          reason: 'SALE',
          quantity: line.quantity,
          actor,
          note: number,
        });
      }
      const [sale] = await SaleModel.create(
        [
          {
            number,
            clientRequestId: data.clientRequestId,
            shiftId: shift._id,
            cashierId: actor._id,
            cashierName: actor.name,
            customerId: data.customerId ?? null,
            lines,
            payments,
            total,
          },
        ],
        { session },
      );
      if (!sale) throw new Error('Sale was not created.');
      return sale;
    });
  } catch (error) {
    // Two copies of the same request raced: the other one won, so this one returns its sale.
    const winner = isDuplicateKey(error) ? await findRetry(actor, data.clientRequestId) : null;
    if (winner) return winner;
    throw error;
  }
}

/** The sale an earlier attempt of this request made, if any. Someone else's id is refused, never returned. */
async function findRetry(actor: UserDoc, clientRequestId: string): Promise<SaleDoc | null> {
  const sale = await SaleModel.findOne({ clientRequestId }).exec();
  if (sale && !sale.cashierId.equals(actor._id)) {
    throw fieldError('clientRequestId', 'This request id was already used by another sale.');
  }
  return sale;
}

/** One line per variant: the till may send the same shirt twice. */
function mergeLines(lines: readonly { variantId: string; quantity: number }[]): Map<string, number> {
  const merged = new Map<string, number>();
  for (const { variantId, quantity } of lines) merged.set(variantId, (merged.get(variantId) ?? 0) + quantity);
  return merged;
}

/** Each line with its name, price and cost from the catalogue. Unknown shirts are NOT_FOUND; inactive products are refused. */
async function priceLines(quantities: Map<string, number>, session: mongoose.ClientSession): Promise<SaleLineRecord[]> {
  const variants = await VariantModel.find({ _id: { $in: [...quantities.keys()] } }).session(session);
  if (variants.length !== quantities.size) throw notFound('Stock item');
  const products = await ProductModel.find({ _id: { $in: variants.map((v) => v.productId) } }).session(session);
  const productById = new Map(products.map((product) => [product.id, product]));

  return variants.map((variant) => {
    const product = productById.get(variant.productId.toString());
    if (!product) throw new Error(`Product of ${variant.sku} is missing.`);
    if (!product.active) throw fieldError('lines', `${product.name} is no longer sold.`);
    return {
      variantId: variant._id,
      productId: product._id,
      sku: variant.sku,
      productName: product.name,
      colour: variant.colour,
      size: variant.size,
      quantity: quantities.get(variant.id) ?? 0,
      unitPrice: product.price,
      costAtSale: product.cost,
    };
  });
}

/**
 * Takes the whole sale back: shirts return to the shelf and the money is paid out of the refunder's open shift,
 * by the same methods it came in. Audited with the reason.
 */
export async function refundSale(actor: UserDoc, id: string, input: unknown): Promise<SaleDoc> {
  const { reason } = parseInput(refundSaleSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const sale = await findByIdOrThrow(SaleModel, id, 'Sale', session);
    if (sale.status !== 'COMPLETED') throw appError(ErrorCode.BAD_USER_INPUT, `${sale.number} is already refunded.`);
    const shift = await chargeOpenShift(session, actor, sale.payments, -1);
    for (const line of sale.lines) {
      await applyStockMovement(session, {
        variantId: line.variantId.toString(),
        reason: 'RETURN',
        quantity: line.quantity,
        actor,
        note: `Refund of ${sale.number}`,
      });
    }
    sale.status = 'REFUNDED';
    sale.refund = { reason, actorId: actor._id, actorName: actor.name, shiftId: shift._id, refundedAt: new Date() };
    // Saving a changed sale in the transaction makes a second refund racing this one conflict and retry,
    // when it sees REFUNDED and stops.
    await sale.save({ session });
    await recordAudit(
      {
        actor,
        action: 'SALE_REFUNDED',
        entityType: 'SALE',
        entityId: sale._id,
        changes: auditChanges([
          ['number', null, sale.number],
          ['total', null, sale.total],
        ]),
        reason,
      },
      session,
    );
    return sale;
  });
}

/** Newest first. Without `seeAll` (a Cashier) only the person's own sales. */
export async function listSales(actor: UserDoc, input: unknown, seeAll: boolean): Promise<Page<SaleDoc>> {
  const { filter, first, after } = parseInput(listSalesSchema, input);
  const query: QueryFilter<SaleDoc> = ownerScope('cashierId', actor, seeAll, filter?.cashierId);
  if (filter?.shiftId) query.shiftId = filter.shiftId;
  if (filter?.status) query.status = filter.status;
  const created = createdBetween(filter?.from, filter?.to);
  if (created) query.createdAt = created;
  return findPage(SaleModel, query, { first, after });
}

/** One sale; a Cashier gets NOT_FOUND for someone else's. */
export async function getSale(actor: UserDoc, id: string, seeAll: boolean): Promise<SaleDoc> {
  return findVisibleOrThrow(SaleModel, id, 'Sale', { field: 'cashierId', actor, seeAll });
}
