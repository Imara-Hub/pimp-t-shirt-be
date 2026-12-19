import mongoose, { type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { nextNumber } from '../../lib/counters/counters.ts';
import {
  findByIdOrThrow,
  findRequestRetry,
  findVisibleOrThrow,
  ownerScope,
  runOncePerRequest,
} from '../../lib/db/find.ts';
import { appError, ErrorCode, notFound } from '../../lib/errors/errors.ts';
import { createdBetween, findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { searchPattern, searchSchema } from '../../lib/search/search.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import { clientRequestIdSchema, paymentsSchema, sumAmounts } from '../../shared/schemas/payment.ts';
import { quantitySchema } from '../../shared/schemas/quantity.ts';
import { ProductModel } from '../catalogue/model.ts';
import { CustomerModel } from '../customers/model.ts';
import { customerSearchClauses } from '../customers/service.ts';
import { chargeShift, refundThroughShift } from '../shifts/service.ts';
import { VariantModel } from '../stock/model.ts';
import { applyStockMovement } from '../stock/service.ts';
import type { UserDoc } from '../users/model.ts';
import { SALE_STATUSES, SaleModel, type PaymentRecord, type SaleDoc, type SaleLineRecord, type SaleStatus } from './model.ts';

const createSaleSchema = z.object({
  clientRequestId: clientRequestIdSchema,
  customerId: objectIdSchema.nullish(),
  lines: z
    .array(z.object({ variantId: objectIdSchema, quantity: quantitySchema }))
    .min(1, 'add at least one item')
    .max(50),
  payments: paymentsSchema.min(1, 'add how the customer paid'),
});

const refundSaleSchema = z.object({ reason: noteSchema.min(3, 'say why, in at least 3 characters') });

const saleFilterSchema = z
  .object({
    shiftId: objectIdSchema.nullish(),
    cashierId: objectIdSchema.nullish(),
    status: z.enum(SALE_STATUSES).nullish(),
    from: z.date().nullish(),
    to: z.date().nullish(),
    search: searchSchema,
  })
  .nullish();

const summarySchema = z.object({ filter: saleFilterSchema });

const listSalesSchema = z.object({
  filter: saleFilterSchema,
  ...pageArgs,
});

/**
 * Sells shirts off the shelf. Prices and costs come from the catalogue, never from the till; payments must add up
 * to the total exactly. In one transaction: the number, the stock, the shift's takings and the sale itself.
 * Idempotent on clientRequestId: a retry after a lost response gets the first sale back instead of a second one.
 */
export async function createSale(actor: UserDoc, input: unknown): Promise<SaleDoc> {
  const data = parseInput(createSaleSchema, input);
  return runOncePerRequest(
    () => findRequestRetry(SaleModel, data.clientRequestId, { field: 'cashierId', actor }),
    () =>
      mongoose.connection.transaction(async (session) => {
        const lines = await priceLines(mergeLines(data.lines), session);
        const total = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
        const paid = sumAmounts(data.payments);
        if (paid !== total) throw fieldError('payments', `Payments add up to ${paid} but the sale is ${total}.`);
        if (data.customerId && !(await CustomerModel.exists({ _id: data.customerId }).session(session))) {
          throw notFound('Customer');
        }
        const payments: PaymentRecord[] = data.payments;
        const shift = await chargeShift(session, actor, payments, 'SALE');
        const number = await nextNumber('sale', 'S', session);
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
    }),
  );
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
 * Takes the whole sale back: shirts return to the shelf and the money is paid out of the drawer of the cashier who
 * made the sale, by the same methods it came in (see refundThroughShift). Audited with the reason.
 */
export async function refundSale(actor: UserDoc, id: string, input: unknown): Promise<SaleDoc> {
  const { reason } = parseInput(refundSaleSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const sale = await findByIdOrThrow(SaleModel, id, 'Sale', session);
    if (sale.status !== 'COMPLETED') throw appError(ErrorCode.BAD_USER_INPUT, `${sale.number} is already refunded.`);
    const shift = await refundThroughShift(session, sale.cashierId, sale.payments);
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
    sale.refund = { reason, actorId: actor._id, actorName: actor.name, shiftId: shift?._id ?? null, refundedAt: new Date() };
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
  const { filter, first, offset } = parseInput(listSalesSchema, input);
  return findPage(SaleModel, await salesQuery(actor, filter, seeAll), { first, offset });
}

/** The most customers a search looks among; a search that matches more is too loose to be useful anyway. */
const SEARCHED_CUSTOMERS = 200;

/** The sales a filter matches, within what the person may see. `search` matches the sale number or the customer's name or phone. */
async function salesQuery(actor: UserDoc, filter: z.output<typeof saleFilterSchema>, seeAll: boolean): Promise<QueryFilter<SaleDoc>> {
  const query: QueryFilter<SaleDoc> = ownerScope('cashierId', actor, seeAll, filter?.cashierId);
  if (filter?.shiftId) query.shiftId = filter.shiftId;
  if (filter?.status) query.status = filter.status;
  const created = createdBetween(filter?.from, filter?.to);
  if (created) query.createdAt = created;
  if (filter?.search) {
    const customers = await CustomerModel.find({ $or: customerSearchClauses(filter.search) }, { _id: 1 }).limit(SEARCHED_CUSTOMERS).lean();
    query.$or = [{ number: searchPattern(filter.search) }, { customerId: { $in: customers.map((customer) => customer._id) } }];
  }
  return query;
}

export interface SalesSummary {
  completedCount: number;
  completedTotal: number;
  shirtsSold: number;
  refundedCount: number;
  refundedTotal: number;
}

/** What the sales `listSales` would list add up to, over every page, completed and refunded apart. */
export async function summarizeSales(actor: UserDoc, input: unknown, seeAll: boolean): Promise<SalesSummary> {
  const { filter } = parseInput(summarySchema, input);
  const rows = await SaleModel.aggregate<{ _id: SaleStatus; count: number; total: number; shirts: number }>([
    // Cast as find would: ids given as text become ObjectIds, which an aggregation does not do by itself.
    { $match: SaleModel.find().cast(SaleModel, await salesQuery(actor, filter, seeAll)) },
    { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$total' }, shirts: { $sum: { $sum: '$lines.quantity' } } } },
  ]);
  const completed = rows.find((row) => row._id === 'COMPLETED');
  const refunded = rows.find((row) => row._id === 'REFUNDED');
  return {
    completedCount: completed?.count ?? 0,
    completedTotal: completed?.total ?? 0,
    shirtsSold: completed?.shirts ?? 0,
    refundedCount: refunded?.count ?? 0,
    refundedTotal: refunded?.total ?? 0,
  };
}

/** One sale; a Cashier gets NOT_FOUND for someone else's. */
export async function getSale(actor: UserDoc, id: string, seeAll: boolean): Promise<SaleDoc> {
  return findVisibleOrThrow(SaleModel, id, 'Sale', { field: 'cashierId', actor, seeAll });
}

export interface SalesTotals {
  count: number;
  total: number;
}

/** Each cashier's completed sales (refunded ones left out) since `from`: how many and what they took. */
export async function salesByCashier(cashierIds: readonly string[], from: Date): Promise<Map<string, SalesTotals>> {
  const rows = await SaleModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number; total: number }>([
    {
      $match: {
        cashierId: { $in: cashierIds.map((id) => new mongoose.Types.ObjectId(id)) },
        status: 'COMPLETED',
        createdAt: { $gte: from },
      },
    },
    { $group: { _id: '$cashierId', count: { $sum: 1 }, total: { $sum: '$total' } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), { count: row.count, total: row.total }]));
}
