import { randomInt } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { findByIdOrThrow, isDuplicateKey } from '../../lib/db/find.ts';
import { hashPin } from '../../lib/pin/pin.ts';
import { fieldError, hasChanges, parseInput } from '../../lib/validation/validation.ts';
import type { AuditAction } from '../../shared/constants/audit.ts';
import { ROLES, type Role } from '../../shared/constants/roles.ts';
import { nameSchema } from '../../shared/schemas/name.ts';
import { needsSixDigits, pinSchema, SIX_DIGITS_NEEDED } from '../../shared/schemas/pin.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { UserModel, type UserDoc } from './model.ts';

/** Name, phone and PIN of a new account. */
export const newAccountSchema = z.object({ name: nameSchema, phone: tzPhoneSchema, pin: pinSchema });

/** An Owner or Manager's PIN has 6 digits. */
function sixDigitsFor(role: Role, pin: string, context: z.RefinementCtx): void {
  if (needsSixDigits(role) && pin.length !== 6) context.addIssue({ code: 'custom', path: ['pin'], message: SIX_DIGITS_NEEDED });
}

/** The first Owner's account, at sign-up. */
export const ownerAccountSchema = newAccountSchema.superRefine(({ pin }, context) => sixDigitsFor('OWNER', pin, context));

export const OWNER_NEEDS_PHONE = 'An Owner needs a phone number: their recovery code goes with it.';

/** Staff need no phone (they tap their name to log in); Owners do. */
const createUserSchema = newAccountSchema
  .extend({ phone: tzPhoneSchema.nullish(), role: z.enum(ROLES) })
  .superRefine(({ role, pin, phone }, context) => {
    sixDigitsFor(role, pin, context);
    if (role === 'OWNER' && !phone) context.addIssue({ code: 'custom', path: ['phone'], message: OWNER_NEEDS_PHONE });
  });

const updateUserSchema = z
  .object({
    name: nameSchema.nullish(),
    // Left out: unchanged. null: removed (staff only; an Owner keeps theirs).
    phone: tzPhoneSchema.nullish(),
    pin: pinSchema.nullish(),
    role: z.enum(ROLES).nullish(),
    active: z.boolean().nullish(),
  })
  .refine((input) => hasChanges(input) || input.phone === null, 'nothing to update');

interface NewUser {
  name: string;
  phone: string | null;
  role: Role;
  pinHash: string;
  pinLength: number;
  recoveryCodeHash?: string;
}

export function listUsers(): Promise<UserDoc[]> {
  return UserModel.find().sort({ active: -1, name: 1 }).collation({ locale: 'en', strength: 2 }).exec();
}

/**
 * The Owner adds someone with a PIN they choose (the other way is an invite link, where the person picks their own).
 * `actor` null records the new user as creating their own account.
 */
export async function createUser(actor: UserDoc | null, input: unknown): Promise<UserDoc> {
  const { pin, phone, ...data } = parseInput(createUserSchema, input);
  const pinHash = await hashPin(pin);
  return writeUser((session) => insertUser({ ...data, phone: phone ?? null, pinHash, pinLength: pin.length }, actor, session));
}

/**
 * Staff log in by tapping their name, so no two active accounts may share one (case ignored). `exceptId` is the
 * account being changed.
 */
export async function requireNameFree(name: string, exceptId: string | null, session?: ClientSession): Promise<void> {
  const taken = await UserModel.exists({ name, active: true, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .collation({ locale: 'en', strength: 2 })
    .session(session ?? null);
  if (taken) throw fieldError('name', `${name} is already on the team: add something to tell them apart, like a surname.`);
}

/**
 * Saves a new user and its USER_CREATED audit entry in the caller's transaction, once no active account has the
 * name. With `actor` null, the new user is recorded as the actor (they created their own account).
 */
export async function insertUser(data: NewUser, actor: UserDoc | null, session: ClientSession): Promise<UserDoc> {
  await requireNameFree(data.name, null, session);
  const [user] = await UserModel.create([data], { session });
  if (!user) throw new Error('User was not created.');
  await recordAudit(
    {
      actor: actor ?? user,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: user._id,
      changes: auditChanges([
        ['name', null, user.name],
        ['phone', null, user.phone],
        ['role', null, user.role],
      ]),
    },
    session,
  );
  return user;
}

export function updateUser(actor: UserDoc, id: string, input: unknown): Promise<UserDoc> {
  return applyUserChanges(actor, id, input, 'USER_UPDATED');
}

export function deactivateUser(actor: UserDoc, id: string): Promise<UserDoc> {
  return applyUserChanges(actor, id, { active: false }, 'USER_DEACTIVATED');
}

async function applyUserChanges(
  actor: UserDoc,
  id: string,
  input: unknown,
  action: AuditAction,
): Promise<UserDoc> {
  const changes = parseInput(updateUserSchema, input);
  // Hashing is slow; do it before the transaction so the transaction stays short.
  const pinHash = changes.pin != null ? await hashPin(changes.pin) : null;

  return writeUser(async (session) => {
    const user = await findUser(id, session);

    // Promotion on a 4-digit PIN is allowed: the app reminds them to choose 6 digits (mustChangePin).
    const role = changes.role ?? user.role;
    if (changes.pin != null && needsSixDigits(role) && changes.pin.length !== 6) throw fieldError('pin', SIX_DIGITS_NEEDED);
    const phone = changes.phone === undefined ? user.phone : changes.phone;
    if (role === 'OWNER' && !phone) throw fieldError('phone', OWNER_NEEDS_PHONE);
    const name = changes.name ?? user.name;
    const active = changes.active ?? user.active;
    if (active && (name !== user.name || !user.active)) await requireNameFree(name, user.id, session);

    if (changes.active === false && user.id === actor.id) {
      throw fieldError('active', 'You cannot deactivate your own account.');
    }
    const losesOwner =
      user.role === 'OWNER' &&
      user.active &&
      (changes.active === false || (changes.role != null && changes.role !== 'OWNER'));
    if (losesOwner && !(await claimOtherActiveOwner(user, session))) {
      throw fieldError(
        changes.active === false ? 'active' : 'role',
        'The shop must keep at least one active Owner.',
      );
    }

    const audited = auditChanges([
      ['name', user.name, changes.name ?? user.name],
      ['phone', user.phone, phone],
      ['role', user.role, changes.role ?? user.role],
      ['active', user.active, changes.active ?? user.active],
      // Never the PIN or its hash: only the fact that it changed.
      ['pin', null, pinHash ? 'changed' : null],
    ]);
    if (audited.length === 0) return user;

    if (changes.name != null) user.name = changes.name;
    user.phone = phone;
    if (changes.role != null) user.role = changes.role;
    if (changes.active != null) user.active = changes.active;
    if (pinHash && changes.pin) {
      user.pinHash = pinHash;
      user.pinLength = changes.pin.length;
      user.failedPinAttempts = 0;
      user.lockedUntil = null;
      user.lockCount = 0;
    }
    // A new PIN or a deactivation logs the user out everywhere; reactivating does not revive old tokens.
    if (pinHash || changes.active === false) user.sessionVersion += 1;
    await user.save({ session });
    await recordAudit({ actor, action, entityType: 'USER', entityId: user._id, changes: audited }, session);
    return user;
  });
}

function findUser(id: string, session: ClientSession): Promise<UserDoc> {
  return findByIdOrThrow(UserModel, id, 'User', session);
}

/**
 * True if another active Owner exists. It also writes to those Owners (a version bump), so two
 * transactions removing different Owners at the same moment conflict, and the retried one sees
 * the other's change. Without that write, both could pass and leave the shop with no Owner.
 */
async function claimOtherActiveOwner(user: UserDoc, session: ClientSession): Promise<boolean> {
  const others = await UserModel.updateMany(
    { role: 'OWNER', active: true, _id: { $ne: user._id } },
    { $inc: { __v: 1 } },
    { session },
  );
  return others.modifiedCount > 0;
}

/**
 * Runs a user write and its audit entry in one transaction, and turns the unique-index violation
 * on phone into a clear BAD_USER_INPUT.
 */
export async function writeUser(write: (session: ClientSession) => Promise<UserDoc>): Promise<UserDoc> {
  try {
    return await mongoose.connection.transaction(write);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw fieldError('phone', 'A user with this phone number already exists.');
    }
    throw error;
  }
}

const resetPinSchema = z.object({ phone: tzPhoneSchema });

/**
 * The way back in for an Owner who forgot their PIN, run on the server (`yarn reset-pin <phone>`), since only an Owner
 * can reset PINs in the app. Sets a random 6-digit PIN, unlocks the account and logs it out everywhere, like any PIN
 * change, recorded in the audit log as the Owner's own change. The Owner then picks their own PIN on the Settings page.
 */
export async function resetOwnerPin(phone: string): Promise<{ name: string; pin: string }> {
  const parsed = parseInput(resetPinSchema, { phone });
  const owner = await UserModel.findOne({ phone: parsed.phone, role: 'OWNER', active: true });
  if (!owner) throw fieldError('phone', 'No active Owner has this phone number.');
  const pin = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await updateUser(owner, owner.id, { pin });
  return { name: owner.name, pin };
}
