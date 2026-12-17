import mongoose, { type ClientSession, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { findByIdOrThrow, findVisibleOrThrow, isDuplicateKey, ownerScope } from '../../lib/db/find.ts';
import { appError, ErrorCode, forbidden } from '../../lib/errors/errors.ts';
import { findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { parseInput } from '../../lib/validation/validation.ts';
import { PAYMENT_METHODS, type PaymentMethod } from '../../shared/constants/payments.ts';
import { moneySchema } from '../../shared/schemas/money.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import type { UserDoc } from '../users/model.ts';
import { SHIFT_STATUSES, ShiftModel, type ShiftDoc } from './model.ts';

const openShiftSchema = z.object({ openingFloat: moneySchema });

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

/** The person's open shift, or null. */
export function findOpenShift(user: UserDoc): Promise<ShiftDoc | null> {
  return ShiftModel.findOne({ userId: user._id, status: 'OPEN' }).exec();
}

export async function openShift(actor: UserDoc, input: unknown): Promise<ShiftDoc> {
  const { openingFloat } = parseInput(openShiftSchema, input);
  try {
    return await ShiftModel.create({ userId: actor._id, userName: actor.name, openingFloat });
  } catch (error) {
    if (isDuplicateKey(error)) throw appError(ErrorCode.BAD_USER_INPUT, 'You already have an open shift.');
    throw error;
  }
}

/** Closes a shift: your own, or anyone's when `canCloseAny` (a manager closing a forgotten shift). */
export async function closeShift(actor: UserDoc, id: string, input: unknown, canCloseAny: boolean): Promise<ShiftDoc> {
  const { countedCash, note } = parseInput(closeShiftSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const shift = await findByIdOrThrow(ShiftModel, id, 'Shift', session);
    if (!shift.userId.equals(actor._id) && !canCloseAny) throw forbidden('You can only close your own shift.');
    if (shift.status !== 'OPEN') throw appError(ErrorCode.BAD_USER_INPUT, 'This shift is already closed.');
    // Written in the transaction, so a sale racing this close conflicts with it and retries: it then finds the
    // shift closed. No sale can slip into a shift after its cash was counted.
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
  const { filter, first, after } = parseInput(listShiftsSchema, input);
  const query: QueryFilter<ShiftDoc> = ownerScope('userId', actor, seeAll, filter?.userId);
  if (filter?.status) query.status = filter.status;
  return findPage(ShiftModel, query, { first, after });
}

/** One shift; someone without `seeAll` gets NOT_FOUND for another person's. */
export async function getShift(actor: UserDoc, id: string, seeAll: boolean): Promise<ShiftDoc> {
  return findVisibleOrThrow(ShiftModel, id, 'Shift', { field: 'userId', actor, seeAll });
}

/** What money moved: a new sale or order, a later payment toward an order, or money paid back. */
export type ShiftCharge = 'SALE' | 'PAYMENT' | 'REFUND';

/**
 * Records money through the person's open shift, inside the caller's transaction. A sale counts as a sale and a
 * refund as a refund; a payment toward an order only adds its takings. The guarded write also makes a racing close
 * conflict (see closeShift). NO_OPEN_SHIFT without one.
 */
export async function chargeOpenShift(
  session: ClientSession,
  user: UserDoc,
  payments: readonly { method: PaymentMethod; amount: number }[],
  charge: ShiftCharge,
): Promise<ShiftDoc> {
  const sign = charge === 'REFUND' ? -1 : 1;
  const inc: Record<string, number> = {};
  if (charge === 'SALE') inc.salesCount = 1;
  if (charge === 'REFUND') inc.refundsCount = 1;
  for (const { method, amount } of payments) inc[`takings.${method}`] = (inc[`takings.${method}`] ?? 0) + sign * amount;
  const shift = await ShiftModel.findOneAndUpdate(
    { userId: user._id, status: 'OPEN' },
    { $inc: inc },
    { returnDocument: 'after', session },
  );
  if (!shift) {
    throw appError(
      ErrorCode.NO_OPEN_SHIFT,
      charge === 'REFUND'
        ? 'Open a shift first: the refund is paid out of your till.'
        : 'Open a shift before taking money.',
    );
  }
  return shift;
}

/** The shift's takings as a list in the usual method order. */
export function takingsList(shift: ShiftDoc): { method: PaymentMethod; amount: number }[] {
  return PAYMENT_METHODS.map((method) => ({ method, amount: shift.takings[method] }));
}
