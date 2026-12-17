import mongoose, { type ClientSession, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { nextNumber } from '../../lib/counters/counters.ts';
import { findByIdOrThrow, findRequestRetry, runOncePerRequest } from '../../lib/db/find.ts';
import { appError, ErrorCode, notFound } from '../../lib/errors/errors.ts';
import { createdBetween, findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { PRINT_SIZES, SIZES, type PrintSize } from '../../shared/constants/catalogue.ts';
import type { PaymentMethod } from '../../shared/constants/payments.ts';
import {
  DEFAULT_DEPOSIT_PERCENT,
  PRINT_ORDER_STATUSES,
  PRINT_POSITIONS,
  PRINT_STAGES,
  type PrintStage,
} from '../../shared/constants/print-orders.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import { clientRequestIdSchema, paymentsSchema, sumAmounts } from '../../shared/schemas/payment.ts';
import { distinct, quantitySchema } from '../../shared/schemas/quantity.ts';
import { PrintPriceModel, ProductModel, type ProductDoc } from '../catalogue/model.ts';
import { getPricingSettings } from '../catalogue/service.ts';
import { CustomerModel } from '../customers/model.ts';
import type { PaymentRecord } from '../sales/model.ts';
import { chargeOpenShift } from '../shifts/service.ts';
import { VariantModel } from '../stock/model.ts';
import { applyStockMovement } from '../stock/service.ts';
import { colourKey, tidyColour } from '../stock/sku.ts';
import type { UserDoc } from '../users/model.ts';
import {
  PrintOrderModel,
  type OrderPaymentRecord,
  type PrintLineRecord,
  type PrintOrderDoc,
  type StageEventRecord,
} from './model.ts';
import { uncollectedBefore } from './flags.ts';

/** What decides the price: the shirt, how many of each size, the prints, rush and the deposit share. */
const specSchema = z.object({
  productId: objectIdSchema,
  sizes: z
    .array(
      z.object({
        size: z.enum(SIZES),
        quantity: quantitySchema,
      }),
    )
    .min(1, 'add at least one size')
    .refine(distinct('size'), 'list each size only once'),
  placements: z
    .array(z.object({ position: z.enum(PRINT_POSITIONS), printSize: z.enum(PRINT_SIZES) }))
    .min(1, 'add where the design goes')
    .refine(distinct('position'), 'print each position only once'),
  rush: z.boolean().default(false),
  depositPercent: z.number().int('must be a whole number').min(0).max(100).default(DEFAULT_DEPOSIT_PERCENT),
});

const createPrintOrderSchema = specSchema.extend({
  clientRequestId: clientRequestIdSchema,
  customerId: objectIdSchema,
  colour: z.string().trim().min(1, 'is required').max(30),
  designUrl: z.url({ protocol: /^https?$/, message: 'must be a web link (http or https)' }).max(500).nullish(),
  notes: noteSchema.nullish(),
  dueDate: z.date(),
  payments: paymentsSchema,
});

const addPaymentSchema = z.object({
  clientRequestId: clientRequestIdSchema,
  payments: paymentsSchema.min(1, 'add how the customer paid'),
});

const collectSchema = z.object({ payments: paymentsSchema.default([]) });

const cancelSchema = z.object({ reason: noteSchema.min(3, 'say why, in at least 3 characters') });

const listSchema = z.object({
  filter: z
    .object({
      status: z.enum(PRINT_ORDER_STATUSES).nullish(),
      customerId: objectIdSchema.nullish(),
      unpaidOnly: z.boolean().nullish(),
      stage: z.enum(PRINT_STAGES).nullish(),
      uncollectedOnly: z.boolean().nullish(),
      from: z.date().nullish(),
      to: z.date().nullish(),
    })
    .nullish(),
  ...pageArgs,
});

type Spec = z.infer<typeof specSchema>;

/** A priced order before it has a colour: shirt lines carry the size but no stock item yet. */
export interface Quote {
  product: ProductDoc;
  lines: PrintLineRecord[];
  total: number;
  depositDue: number;
}

/** Below this share up front, only the Owner or a Manager may take the order. */
function checkDeposit(spec: Spec, canLowerDeposit: boolean): void {
  if (spec.depositPercent < DEFAULT_DEPOSIT_PERCENT && !canLowerDeposit) {
    throw fieldError(
      'depositPercent',
      `Only the Owner or a Manager can take less than ${DEFAULT_DEPOSIT_PERCENT}% up front.`,
    );
  }
}

/**
 * Prices an order from the catalogue. Each shirt costs its price plus its prints. Placements of the same print size
 * are charged in pairs at the 2-sided price, any one left over at the 1-sided price. The design fee and, for rush,
 * the rush fee are lines of their own.
 */
async function priceSpec(spec: Spec, session?: ClientSession): Promise<Quote> {
  const product = await findByIdOrThrow(ProductModel, spec.productId, 'Product', session);
  if (!product.active) throw fieldError('productId', `${product.name} is no longer sold.`);

  const prices = await PrintPriceModel.find().session(session ?? null);
  const priceOf = (printSize: PrintSize, sides: 1 | 2) => {
    const price = prices.find((p) => p.printSize === printSize && p.sides === sides);
    if (!price) {
      throw fieldError('placements', `No price is set for an ${printSize} print on ${sides} side${sides === 1 ? '' : 's'}.`);
    }
    return price;
  };
  let printPrice = 0;
  let printCost = 0;
  for (const printSize of PRINT_SIZES) {
    const count = spec.placements.filter((placement) => placement.printSize === printSize).length;
    const pairs = Math.floor(count / 2);
    if (pairs > 0) {
      const twoSided = priceOf(printSize, 2);
      printPrice += pairs * twoSided.price;
      printCost += pairs * twoSided.cost;
    }
    if (count % 2 === 1) {
      const oneSided = priceOf(printSize, 1);
      printPrice += oneSided.price;
      printCost += oneSided.cost;
    }
  }

  const lines: Quote['lines'] = [...spec.sizes]
    .sort((a, b) => SIZES.indexOf(a.size) - SIZES.indexOf(b.size))
    .map(({ size, quantity }) => ({
      kind: 'SHIRT',
      variantId: null,
      sku: null,
      size,
      quantity,
      unitPrice: product.price + printPrice,
      costAtSale: product.cost + printCost,
    }));
  const { designFee, rushFee } = await getPricingSettings();
  if (designFee > 0) lines.push({ kind: 'DESIGN_FEE', variantId: null, sku: null, size: null, quantity: 1, unitPrice: designFee, costAtSale: 0 });
  if (spec.rush && rushFee > 0) lines.push({ kind: 'RUSH_FEE', variantId: null, sku: null, size: null, quantity: 1, unitPrice: rushFee, costAtSale: 0 });

  const total = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  return { product, lines, total, depositDue: Math.ceil((total * spec.depositPercent) / 100) };
}

/** The price and deposit the order would have, for the screen while it is being filled in. Nothing is saved. */
export async function quotePrintOrder(input: unknown, canLowerDeposit: boolean): Promise<Quote> {
  const spec = parseInput(specSchema, input);
  checkDeposit(spec, canLowerDeposit);
  return priceSpec(spec);
}

/**
 * Takes a print order. In one transaction: the price from the catalogue, at least the deposit through the person's
 * open shift (no shift needed when nothing is paid), the shirts reserved so they cannot be sold, and the P- number.
 * Idempotent on clientRequestId, like createSale.
 */
export async function createPrintOrder(actor: UserDoc, input: unknown, canLowerDeposit: boolean): Promise<PrintOrderDoc> {
  const data = parseInput(createPrintOrderSchema, input);
  return runOncePerRequest(
    () => findRequestRetry(PrintOrderModel, data.clientRequestId, { field: 'createdById', actor }),
    () => takeOrder(actor, data, canLowerDeposit),
  );
}

async function takeOrder(
  actor: UserDoc,
  data: z.output<typeof createPrintOrderSchema>,
  canLowerDeposit: boolean,
): Promise<PrintOrderDoc> {
  checkDeposit(data, canLowerDeposit);
  if (data.dueDate.getTime() <= Date.now()) throw fieldError('dueDate', 'must be in the future');
  return mongoose.connection.transaction(async (session) => {
    const quote = await priceSpec(data, session);
    const paid = sumAmounts(data.payments);
    if (paid < quote.depositDue) {
      throw fieldError('payments', `Take at least the deposit of ${quote.depositDue}; ${paid} was entered.`);
    }
    if (paid > quote.total) throw fieldError('payments', `Payments add up to ${paid} but the order is ${quote.total}.`);
    if (!(await CustomerModel.exists({ _id: data.customerId }).session(session))) throw notFound('Customer');

    const variants = await VariantModel.find({
      productId: quote.product._id,
      colourKey: colourKey(data.colour),
      size: { $in: data.sizes.map((line) => line.size) },
    }).session(session);
    // A colour keeps the spelling it was first received with.
    const colour = variants[0]?.colour ?? tidyColour(data.colour);
    const number = await nextNumber('printOrder', 'P', session);
    const lines: PrintLineRecord[] = [];
    for (const line of quote.lines) {
      if (line.kind !== 'SHIRT') {
        lines.push(line);
        continue;
      }
      const variant = variants.find((candidate) => candidate.size === line.size);
      if (!variant) {
        throw appError(ErrorCode.INSUFFICIENT_STOCK, `There are no ${colour} ${line.size} ${quote.product.name} shirts.`);
      }
      await applyStockMovement(session, {
        variantId: variant.id,
        reason: 'RESERVE',
        quantity: line.quantity,
        actor,
        note: number,
      });
      lines.push({ ...line, variantId: variant._id, sku: variant.sku });
    }

    const payments = data.payments.length > 0 ? await takePayments(session, actor, data.payments, 'SALE') : [];
    const [order] = await PrintOrderModel.create(
      [
        {
          number,
          clientRequestId: data.clientRequestId,
          customerId: data.customerId,
          productId: quote.product._id,
          productName: quote.product.name,
          colour,
          placements: data.placements,
          designUrl: data.designUrl ?? null,
          notes: data.notes ?? null,
          dueDate: data.dueDate,
          rush: data.rush,
          depositPercent: data.depositPercent,
          depositDue: quote.depositDue,
          lines,
          total: quote.total,
          paid,
          payments,
          job: { stage: 'WAITING', history: [stageEvent('WAITING', actor, null)], misprints: [] },
          createdById: actor._id,
          createdByName: actor.name,
        },
      ],
      { session },
    );
    if (!order) throw new Error('Print order was not created.');
    return order;
  });
}

/** Charges the payments to the person's open shift and returns them as kept on the order. */
async function takePayments(
  session: ClientSession,
  actor: UserDoc,
  payments: readonly PaymentRecord[],
  charge: 'SALE' | 'PAYMENT',
  clientRequestId: string | null = null,
): Promise<OrderPaymentRecord[]> {
  const shift = await chargeOpenShift(session, actor, payments, charge);
  const paidAt = new Date();
  return payments.map((payment) => ({
    ...payment,
    clientRequestId,
    shiftId: shift._id,
    cashierId: actor._id,
    cashierName: actor.name,
    paidAt,
  }));
}

/** Money toward an open order's balance, through the person's open shift. Never more than is left to pay. */
export async function addPrintOrderPayment(actor: UserDoc, id: string, input: unknown): Promise<PrintOrderDoc> {
  const { clientRequestId, payments } = parseInput(addPaymentSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpenOrder(id, session);
    // A retry of a payment already taken (say the answer was lost on a bad connection) gets the order back unchanged.
    const earlier = order.payments.find((payment) => payment.clientRequestId === clientRequestId);
    if (earlier) {
      if (!earlier.cashierId.equals(actor._id)) {
        throw fieldError('clientRequestId', 'This request id was already used by someone else.');
      }
      return order;
    }
    const balance = order.total - order.paid;
    const amount = sumAmounts(payments);
    if (balance === 0) throw appError(ErrorCode.BAD_USER_INPUT, `${order.number} is already paid in full.`);
    if (amount > balance) throw fieldError('payments', `Only ${balance} is left to pay, but ${amount} was entered.`);
    order.payments.push(...(await takePayments(session, actor, payments, 'PAYMENT', clientRequestId)));
    order.paid += amount;
    // Saving the changed order inside the transaction makes a racing payment conflict and retry with the new balance.
    await order.save({ session });
    return order;
  });
}

/**
 * Hands a ready order to the customer. Any balance can be paid in the same step, through the shift; nothing may be
 * left to pay after it. The held shirts leave the shelf as sold.
 */
export async function collectPrintOrder(actor: UserDoc, id: string, input: unknown): Promise<PrintOrderDoc> {
  const { payments } = parseInput(collectSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpenOrder(id, session);
    if (order.job.stage !== 'READY') {
      throw appError(ErrorCode.BAD_USER_INPUT, `${order.number} is not ready yet, so it cannot be collected.`);
    }
    const balance = order.total - order.paid;
    const amount = sumAmounts(payments);
    if (amount > balance) throw fieldError('payments', `Only ${balance} is left to pay, but ${amount} was entered.`);
    if (amount < balance) {
      throw fieldError('payments', `${balance - amount} is still to pay: take the full balance before handing it over.`);
    }
    if (payments.length > 0) {
      order.payments.push(...(await takePayments(session, actor, payments, 'PAYMENT')));
      order.paid += amount;
    }
    for (const line of order.lines) {
      if (!line.variantId) continue;
      const movement = { variantId: line.variantId.toString(), quantity: line.quantity, actor, note: `Collected ${order.number}` };
      await applyStockMovement(session, { ...movement, reason: 'RELEASE' });
      await applyStockMovement(session, { ...movement, reason: 'SALE' });
    }
    order.status = 'COLLECTED';
    order.collected = actorStamp(actor);
    await order.save({ session });
    return order;
  });
}

/**
 * Cancels an open order: the shirts are freed for sale and everything paid goes back out of the person's open shift,
 * by the methods it came in. Audited with the reason.
 */
export async function cancelPrintOrder(actor: UserDoc, id: string, input: unknown): Promise<PrintOrderDoc> {
  const { reason } = parseInput(cancelSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const order = await findOpenOrder(id, session);
    if (order.job.stage !== 'WAITING') {
      throw appError(ErrorCode.BAD_USER_INPUT, `${order.number} is already being printed, so it cannot be cancelled.`);
    }
    for (const line of order.lines) {
      if (!line.variantId) continue;
      await applyStockMovement(session, {
        variantId: line.variantId.toString(),
        reason: 'RELEASE',
        quantity: line.quantity,
        actor,
        note: `Cancelled ${order.number}`,
      });
    }
    const refunds = totalsByMethod(order.payments);
    const shift = refunds.length > 0 ? await chargeOpenShift(session, actor, refunds, 'REFUND') : null;
    order.status = 'CANCELLED';
    order.cancellation = {
      reason,
      actorId: actor._id,
      actorName: actor.name,
      refunds,
      shiftId: shift?._id ?? null,
      cancelledAt: new Date(),
    };
    await order.save({ session });
    await recordAudit(
      {
        actor,
        action: 'PRINT_ORDER_CANCELLED',
        entityType: 'PRINT_ORDER',
        entityId: order._id,
        changes: auditChanges([
          ['number', null, order.number],
          ['total', null, order.total],
          ['refunded', null, order.paid],
        ]),
        reason,
      },
      session,
    );
    return order;
  });
}

/** Who did something on a job, and when. */
export function actorStamp(actor: UserDoc) {
  return { actorId: actor._id, actorName: actor.name, at: new Date() };
}

export function stageEvent(stage: PrintStage, actor: UserDoc, note: string | null): StageEventRecord {
  return { stage, note, ...actorStamp(actor) };
}

/** The order, read in the transaction; refused unless it is still open. */
export async function findOpenOrder(id: string, session: ClientSession): Promise<PrintOrderDoc> {
  const order = await findByIdOrThrow(PrintOrderModel, id, 'Print order', session);
  if (order.status !== 'OPEN') {
    throw appError(ErrorCode.BAD_USER_INPUT, `${order.number} is ${order.status === 'COLLECTED' ? 'already collected' : 'cancelled'}.`);
  }
  return order;
}

/** One refund per method, in the order the methods were first used. */
function totalsByMethod(payments: readonly PaymentRecord[]): PaymentRecord[] {
  const totals = new Map<PaymentMethod, number>();
  for (const { method, amount } of payments) totals.set(method, (totals.get(method) ?? 0) + amount);
  return [...totals].map(([method, amount]) => ({ method, amount, reference: null }));
}

/** Newest first. Everyone who takes payment sees every order: any of them may take the balance or hand it over. */
export async function listPrintOrders(input: unknown): Promise<Page<PrintOrderDoc>> {
  const { filter, first, after } = parseInput(listSchema, input);
  const query: QueryFilter<PrintOrderDoc> = {};
  if (filter?.status) query.status = filter.status;
  if (filter?.customerId) query.customerId = filter.customerId;
  if (filter?.unpaidOnly) query.$expr = { $gt: ['$total', '$paid'] };
  if (filter?.stage) query['job.stage'] = filter.stage;
  if (filter?.uncollectedOnly) {
    query.status = 'OPEN';
    query.readyAt = { $lt: uncollectedBefore() };
  }
  const created = createdBetween(filter?.from, filter?.to);
  if (created) query.createdAt = created;
  return findPage(PrintOrderModel, query, { first, after });
}

export function getPrintOrder(id: string): Promise<PrintOrderDoc> {
  return findByIdOrThrow(PrintOrderModel, id, 'Print order');
}

/** What each customer still owes on open orders, for many customers in one query. */
export async function balancesOwed(customerIds: readonly string[]): Promise<Map<string, number>> {
  const rows = await PrintOrderModel.aggregate<{ _id: mongoose.Types.ObjectId; owed: number }>([
    {
      $match: {
        customerId: { $in: customerIds.map((id) => new mongoose.Types.ObjectId(id)) },
        status: 'OPEN',
      },
    },
    { $group: { _id: '$customerId', owed: { $sum: { $subtract: ['$total', '$paid'] } } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.owed]));
}
