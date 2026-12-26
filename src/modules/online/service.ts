import mongoose, { type ClientSession, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { isDuplicateKey } from '../../lib/db/find.ts';
import { appError, ErrorCode, notFound } from '../../lib/errors/errors.ts';
import { findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import {
  DEFAULT_ONLINE_HOLD_MINUTES,
  MAX_ONLINE_LINE_QUANTITY,
  MAX_ONLINE_LINES,
  ONLINE_HOLD_STATUSES,
  type OnlineHoldStatus,
} from '../../shared/constants/online.ts';
import { listCategories } from '../catalogue/categories.ts';
import { ProductModel, type CategoryDoc, type ProductDoc } from '../catalogue/model.ts';
import { VariantModel, type VariantDoc } from '../stock/model.ts';
import { applyStockMovement, ONLINE_SHOP_ACTOR } from '../stock/service.ts';
import { OnlineHoldModel, type OnlineHoldDoc, type OnlineHoldLineRecord } from './model.ts';

const HOLD = 'Online hold';

/** The online shop's ids: order ids, request ids. Letters, digits and - _ : only. */
const idSchema = z
  .string()
  .trim()
  .regex(/^[\w:-]{1,100}$/, 'must be 1-100 letters, digits, "-", "_" or ":"');

const linesSchema = z
  .array(
    z.object({
      sku: z.string().trim().min(1, 'is required').max(80),
      quantity: z.number().int().min(1).max(MAX_ONLINE_LINE_QUANTITY),
    }),
  )
  .min(1, 'add at least one line')
  .max(MAX_ONLINE_LINES);

/** The same SKU twice becomes one line, so a hold is always one movement per variant. */
function mergeLines(lines: { sku: string; quantity: number }[]): { sku: string; quantity: number }[] {
  const totals = new Map<string, number>();
  for (const { sku, quantity } of lines) totals.set(sku, (totals.get(sku) ?? 0) + quantity);
  return [...totals].map(([sku, quantity]) => ({ sku, quantity }));
}

const sameLines = (a: { sku: string; quantity: number }[], b: { sku: string; quantity: number }[]) =>
  a.length === b.length && a.every((line) => b.some((other) => other.sku === line.sku && other.quantity === line.quantity));

// ---------------------------------------------------------------------------------------------------------------
// Catalogue feed

const catalogueSchema = z.object({ since: z.date().nullish() });

export interface OnlineCatalogueData {
  categories: CategoryDoc[];
  products: ProductDoc[];
  variants: VariantDoc[];
  /** The time the read started: pass it back (minus a margin) as `since` to get only what changed after. */
  until: Date;
}

/**
 * Products and variants changed at or after `since` (everything without it). Inactive products are included, so the
 * online shop can hide them. A stock change touches the variant's updatedAt, so it shows up here too.
 */
export async function onlineCatalogue(input: unknown): Promise<OnlineCatalogueData> {
  const { since } = parseInput(catalogueSchema, input);
  const until = new Date();
  const changed = since ? { updatedAt: { $gte: since } } : {};
  const [categories, products, variants] = await Promise.all([
    listCategories({ includeInactive: true }),
    ProductModel.find(changed).sort({ code: 1 }).exec(),
    VariantModel.find(changed).sort({ sku: 1 }).exec(),
  ]);
  return { categories, products, variants, until };
}

// ---------------------------------------------------------------------------------------------------------------
// Holds

const holdSchema = z.object({
  requestId: idSchema,
  reference: z.string().trim().min(1, 'is required').max(40),
  lines: linesSchema,
  holdMinutes: z.number().int().min(5).max(120).nullish(),
});

/** Takes the shirts of `lines` off what can be sold, for the online order. All lines or none. */
async function holdLines(
  session: ClientSession,
  lines: { sku: string; quantity: number }[],
  reference: string,
): Promise<OnlineHoldLineRecord[]> {
  const held: OnlineHoldLineRecord[] = [];
  for (const { sku, quantity } of lines) {
    const variant = await VariantModel.findOne({ sku }).session(session);
    if (!variant) throw notFound(`Stock item ${sku}`);
    const product = await ProductModel.findById(variant.productId).session(session);
    // A product taken off sale in the shop is off sale online too.
    if (!product?.active) {
      throw appError(ErrorCode.INSUFFICIENT_STOCK, `${sku} is not for sale.`, {
        extensions: { sku, available: 0, reserved: variant.reserved },
      });
    }
    await applyStockMovement(session, {
      variantId: variant.id,
      reason: 'ONLINE_HOLD',
      quantity,
      actor: ONLINE_SHOP_ACTOR,
      note: reference,
    });
    held.push({ variantId: variant._id, sku, quantity, returned: 0 });
  }
  return held;
}

/** Gives back the shirts a hold still keeps. */
async function releaseLines(session: ClientSession, hold: OnlineHoldDoc): Promise<void> {
  for (const line of hold.lines) {
    await applyStockMovement(session, {
      variantId: line.variantId.toString(),
      reason: 'ONLINE_RELEASE',
      quantity: line.quantity,
      actor: ONLINE_SHOP_ACTOR,
      note: hold.reference,
    });
  }
}

async function findHold(requestId: string, session?: ClientSession): Promise<OnlineHoldDoc | null> {
  return OnlineHoldModel.findOne({ requestId }).session(session ?? null);
}

/**
 * Holds shop stock for an online order (status HELD, expiring after `holdMinutes`). Safe to repeat: the same
 * requestId returns the first hold, whatever happened to it since; a different order of lines under the same id is
 * refused. Not enough stock: INSUFFICIENT_STOCK with the SKU and how many are available, and nothing is held.
 */
export async function holdForOnlineOrder(input: unknown): Promise<OnlineHoldDoc> {
  const data = parseInput(holdSchema, input);
  const lines = mergeLines(data.lines);
  const earlier = async () => {
    const hold = await findHold(data.requestId);
    if (hold && !sameLines(hold.lines, lines)) {
      throw fieldError('requestId', 'This request id already holds different shirts.');
    }
    return hold;
  };
  const existing = await earlier();
  if (existing) return existing;
  try {
    return await mongoose.connection.transaction(async (session) => {
      const held = await holdLines(session, lines, data.reference);
      const minutes = data.holdMinutes ?? DEFAULT_ONLINE_HOLD_MINUTES;
      const [hold] = await OnlineHoldModel.create(
        [
          {
            requestId: data.requestId,
            reference: data.reference,
            status: 'HELD',
            lines: held,
            expiresAt: new Date(Date.now() + minutes * 60_000),
          },
        ],
        { session },
      );
      if (!hold) throw new Error('Online hold was not saved.');
      return hold;
    });
  } catch (error) {
    // Two copies of the same call at once: the loser returns the winner's hold.
    const winner = isDuplicateKey(error) ? await earlier() : null;
    if (winner) return winner;
    throw error;
  }
}

/**
 * The order is paid or phone-confirmed: the hold stops expiring. A hold that already expired is taken again
 * (INSUFFICIENT_STOCK if the shirts went meanwhile). Repeating it changes nothing.
 */
export async function confirmOnlineHold(requestId: unknown): Promise<OnlineHoldDoc> {
  const id = parseInput(idSchema, requestId);
  return mongoose.connection.transaction(async (session) => {
    const hold = await findHold(id, session);
    if (!hold) throw notFound(HOLD);
    if (hold.status === 'CONFIRMED' || hold.status === 'SOLD') return hold;
    if (hold.status === 'RELEASED') await holdLines(session, hold.lines, hold.reference);
    hold.status = 'CONFIRMED';
    hold.expiresAt = null;
    await hold.save({ session });
    return hold;
  });
}

/** The order shipped or was picked up: the shirts leave the shelf. Repeating it changes nothing. */
export async function sellOnlineHold(requestId: unknown): Promise<OnlineHoldDoc> {
  const id = parseInput(idSchema, requestId);
  return mongoose.connection.transaction(async (session) => {
    const hold = await findHold(id, session);
    if (!hold) throw notFound(HOLD);
    if (hold.status === 'SOLD') return hold;
    if (hold.status === 'RELEASED') {
      throw appError(ErrorCode.BAD_USER_INPUT, `The hold for ${hold.reference} was released: confirm it again first.`);
    }
    await releaseLines(session, hold);
    for (const line of hold.lines) {
      await applyStockMovement(session, {
        variantId: line.variantId.toString(),
        reason: 'ONLINE_SALE',
        quantity: line.quantity,
        actor: ONLINE_SHOP_ACTOR,
        note: hold.reference,
      });
    }
    hold.status = 'SOLD';
    hold.expiresAt = null;
    await hold.save({ session });
    return hold;
  });
}

/**
 * The order expired or was cancelled: the shirts can be sold again. Null when the order never held anything (its
 * hold call failed). Repeating it changes nothing; a sold hold is refused (returns go through onlineReturn).
 */
export async function releaseOnlineHold(requestId: unknown): Promise<OnlineHoldDoc | null> {
  const id = parseInput(idSchema, requestId);
  return mongoose.connection.transaction(async (session) => {
    const hold = await findHold(id, session);
    if (!hold || hold.status === 'RELEASED') return hold;
    if (hold.status === 'SOLD') {
      throw appError(ErrorCode.BAD_USER_INPUT, `${hold.reference} was already sold: record a return instead.`);
    }
    await releaseLines(session, hold);
    hold.status = 'RELEASED';
    hold.expiresAt = null;
    await hold.save({ session });
    return hold;
  });
}

const returnSchema = z.object({ requestId: idSchema, returnId: idSchema, lines: linesSchema });

/**
 * Shirts of a sold online order came back and staff marked them sellable: back on the shelf. Never more than the
 * order sold. Repeating the same returnId changes nothing.
 */
export async function returnOnlineSale(input: unknown): Promise<OnlineHoldDoc> {
  const data = parseInput(returnSchema, input);
  const lines = mergeLines(data.lines);
  return mongoose.connection.transaction(async (session) => {
    const hold = await findHold(data.requestId, session);
    if (!hold) throw notFound(HOLD);
    if (hold.returnIds.includes(data.returnId)) return hold;
    if (hold.status !== 'SOLD') {
      throw appError(ErrorCode.BAD_USER_INPUT, `${hold.reference} was not sold, so nothing can be returned.`);
    }
    for (const { sku, quantity } of lines) {
      const line = hold.lines.find((l) => l.sku === sku);
      if (!line) throw fieldError('lines', `${hold.reference} did not sell ${sku}.`);
      if (line.returned + quantity > line.quantity) {
        throw fieldError('lines', `${hold.reference} sold ${line.quantity} of ${sku}; ${line.returned} already came back.`);
      }
      await applyStockMovement(session, {
        variantId: line.variantId.toString(),
        reason: 'ONLINE_RETURN',
        quantity,
        actor: ONLINE_SHOP_ACTOR,
        note: hold.reference,
      });
      line.returned += quantity;
    }
    hold.returnIds.push(data.returnId);
    await hold.save({ session });
    return hold;
  });
}

/**
 * Gives back the shirts of HELD holds past their expiry, e.g. when the online shop went down before it could
 * confirm or release them. Safe on several servers at once: each hold is re-read and changed in its own transaction,
 * so only one of them releases it. Returns how many holds were released.
 */
export async function releaseExpiredOnlineHolds(now = new Date(), limit = 100): Promise<number> {
  const due = await OnlineHoldModel.find({ status: 'HELD', expiresAt: { $lte: now } }, { _id: 1 })
    .sort({ expiresAt: 1 })
    .limit(limit)
    .exec();
  let released = 0;
  for (const { _id } of due) {
    const done = await mongoose.connection.transaction(async (session) => {
      const hold = await OnlineHoldModel.findOne({ _id, status: 'HELD', expiresAt: { $lte: now } }).session(session);
      if (!hold) return false;
      await releaseLines(session, hold);
      hold.status = 'RELEASED';
      hold.expiresAt = null;
      await hold.save({ session });
      return true;
    });
    if (done) released += 1;
  }
  return released;
}

// ---------------------------------------------------------------------------------------------------------------
// Staff list

const listSchema = z.object({ status: z.enum(ONLINE_HOLD_STATUSES).nullish(), ...pageArgs });

/** Online holds, newest first, for the POS stock pages. */
export async function listOnlineHolds(input: unknown): Promise<Page<OnlineHoldDoc>> {
  const { status, first, offset } = parseInput(listSchema, input);
  const query: QueryFilter<OnlineHoldDoc> = {};
  if (status) query.status = status satisfies OnlineHoldStatus;
  return findPage(OnlineHoldModel, query, { first, offset });
}
