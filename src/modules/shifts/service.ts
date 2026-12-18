import mongoose, { type ClientSession, type QueryFilter, type Types } from 'mongoose';
import { z } from 'zod';
import { findByIdOrThrow, findVisibleOrThrow, isDuplicateKey, ownerScope } from '../../lib/db/find.ts';
import { appError, ErrorCode } from '../../lib/errors/errors.ts';
import { findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { shopDate, shopDayStart } from '../../lib/time/shop-time.ts';
import { parseInput } from '../../lib/validation/validation.ts';
import { PAYMENT_METHODS, type PaymentMethod } from '../../shared/constants/payments.ts';
import { moneySchema } from '../../shared/schemas/money.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import type { UserDoc } from '../users/model.ts';
import { SHIFT_STATUSES, ShiftModel, type ShiftDoc } from './model.ts';

const closeShiftSchema = z.object({
  countedCash: moneySchema,
  note: noteSchema.nullish().transform((note) => note || null),
});

const listShiftsSchema = z.object({
  filter: z
    .object({ userId: objectIdSchema.nullish(), status: z.enum(SHIFT_STATUSES).nullish() })
    .nullish(),
  ...pageArgs,
});

/** The person's shift for today, or null: a shift left open from an earlier day does not count. */
export function findTodayShift(user: UserDoc): Promise<ShiftDoc | null> {
  return ShiftModel.findOne(openToday(user._id)).exec();
}

/** Matches the person's shift that is open and was started today. */
function openToday(userId: Types.ObjectId): QueryFilter<ShiftDoc> {
  return { userId, status: 'OPEN', createdAt: { $gte: startOfToday() } };
}

/** Midnight at the start of today, shop time: shifts opened before it belong to an earlier day. */
function startOfToday(): Date {
  return shopDayStart(shopDate(new Date()));
}

/**
 * The person's shift for today, inside the caller's transaction, started with nothing in the drawer so each day
 * counts from 0. Once a Manager has counted and closed it, the next sale that day starts a fresh one. A shift left
 * open from an earlier day is closed first, uncounted: a Manager sees it on the Shifts page without a count.
 */
async function todayShift(session: ClientSession, user: UserDoc): Promise<ShiftDoc> {
  const open = await ShiftModel.findOne({ userId: user._id, status: 'OPEN' }).session(session);
  if (open && open.createdAt >= startOfToday()) return open;
  if (open) {
    open.status = 'CLOSED';
    open.expectedCash = expectedCash(open);
    open.closedAt = new Date();
    await open.save({ session });
  }
  const [shift] = await ShiftModel.create([{ userId: user._id, userName: user.name, openingFloat: 0 }], { session });
  if (!shift) throw new Error('Shift was not created.');
  return shift;
}

/** Starts the person's day at the till when they open the app: their shift for today, opened if need be. */
export async function startShift(actor: UserDoc): Promise<ShiftDoc> {
  try {
    return await mongoose.connection.transaction((session) => todayShift(session, actor));
  } catch (error) {
    // Two devices opening the app at once: the other one opened today's shift.
    const shift = isDuplicateKey(error) ? await findTodayShift(actor) : null;
    if (shift) return shift;
    throw error;
  }
}

/** A Manager closes a shift with the cash counted in the drawer. */
export async function closeShift(actor: UserDoc, id: string, input: unknown): Promise<ShiftDoc> {
  const { countedCash, note } = parseInput(closeShiftSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const shift = await findByIdOrThrow(ShiftModel, id, 'Shift', session);
    if (shift.status !== 'OPEN') throw appError(ErrorCode.BAD_USER_INPUT, 'This shift is already closed.');
    // Written in the transaction, so a sale racing this close conflicts with it and retries: it then finds the
    // shift closed and starts a fresh one. No sale can slip into a shift after its cash was counted.
    shift.status = 'CLOSED';
    shift.expectedCash = expectedCash(shift);
    shift.countedCash = countedCash;
    shift.closedAt = new Date();
    shift.closedByName = actor.name;
    shift.note = note;
    return shift.save({ session });
  });
}

/** What the drawer should hold: the float plus cash taken, less cash refunded. */
export function expectedCash(shift: ShiftDoc): number {
  return shift.expectedCash ?? shift.openingFloat + shift.takings.CASH;
}

/** Counted less expected cash once the shift is closed (negative is short); null while it is open. */
export function cashDifference(shift: ShiftDoc): number | null {
  return shift.countedCash === null ? null : shift.countedCash - expectedCash(shift);
}

/** Newest first. Without `seeAll` only the person's own shifts. */
export async function listShifts(actor: UserDoc, input: unknown, seeAll: boolean): Promise<Page<ShiftDoc>> {
  const { filter, first, offset } = parseInput(listShiftsSchema, input);
  const query: QueryFilter<ShiftDoc> = ownerScope('userId', actor, seeAll, filter?.userId);
  if (filter?.status) query.status = filter.status;
  return findPage(ShiftModel, query, { first, offset });
}

/** One shift; someone without `seeAll` gets NOT_FOUND for another person's. */
export async function getShift(actor: UserDoc, id: string, seeAll: boolean): Promise<ShiftDoc> {
  return findVisibleOrThrow(ShiftModel, id, 'Shift', { field: 'userId', actor, seeAll });
}

type MethodAmounts = readonly { method: PaymentMethod; amount: number }[];

/** The update adding (or for a refund taking off) the takings, and counting the sale or refund. */
function takingsUpdate(payments: MethodAmounts, charge: 'SALE' | 'PAYMENT' | 'REFUND'): Record<string, number> {
  const sign = charge === 'REFUND' ? -1 : 1;
  const inc: Record<string, number> = {};
  if (charge === 'SALE') inc.salesCount = 1;
  if (charge === 'REFUND') inc.refundsCount = 1;
  for (const { method, amount } of payments) inc[`takings.${method}`] = (inc[`takings.${method}`] ?? 0) + sign * amount;
  return inc;
}

/**
 * Records money taken through the person's shift for today (started if need be), inside the caller's transaction.
 * A sale counts as a sale; a payment toward an order only adds its takings. The guarded write also makes a racing
 * close conflict (see closeShift).
 */
export async function chargeShift(
  session: ClientSession,
  user: UserDoc,
  payments: MethodAmounts,
  charge: 'SALE' | 'PAYMENT',
): Promise<ShiftDoc> {
  const shift = await todayShift(session, user);
  const charged = await ShiftModel.findOneAndUpdate(
    { _id: shift._id, status: 'OPEN' },
    { $inc: takingsUpdate(payments, charge) },
    { returnDocument: 'after', session },
  );
  if (!charged) throw new Error(`Shift ${shift.id} closed while charging it.`);
  return charged;
}

/**
 * Pays money back out of the drawer of the cashier who took it: their shift for today, if they have one open. Without
 * one the refund is kept on the sale or order alone (null here) and still counts in the reports.
 */
export async function refundThroughShift(
  session: ClientSession,
  cashierId: Types.ObjectId,
  refunds: MethodAmounts,
): Promise<ShiftDoc | null> {
  return ShiftModel.findOneAndUpdate(
    openToday(cashierId),
    { $inc: takingsUpdate(refunds, 'REFUND') },
    { returnDocument: 'after', session },
  );
}

/** The shift's takings as a list in the usual method order. */
export function takingsList(shift: ShiftDoc): { method: PaymentMethod; amount: number }[] {
  return PAYMENT_METHODS.map((method) => ({ method, amount: shift.takings[method] }));
}
