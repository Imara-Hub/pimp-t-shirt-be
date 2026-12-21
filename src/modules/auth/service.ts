import mongoose from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { isDuplicateKey } from '../../lib/db/find.ts';
import { ErrorCode, appError, unauthenticated } from '../../lib/errors/errors.ts';
import { signToken, type SignedToken } from '../../lib/jwt/jwt.ts';
import { hashPin, verifyPin } from '../../lib/pin/pin.ts';
import { hashRecoveryCode, newRecoveryCode, recoveryCodeMatches } from '../../lib/recovery/recovery-code.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { needsSixDigits, pinSchema, SIX_DIGITS_NEEDED } from '../../shared/schemas/pin.ts';
import { RateLimiter } from '../../lib/rate-limit/rate-limit.ts';
import { UserModel, type UserDoc } from '../users/model.ts';
import { insertUser, ownerAccountSchema } from '../users/service.ts';
import { ShopSetupModel } from './model.ts';

const MAX_FAILED_PINS = 5;
/** Each lock in a row lasts longer: 15 minutes, then 1 hour, then 24 hours (and 24 hours from then on). */
const LOCK_STEPS_MS = [15 * 60_000, 60 * 60_000, 24 * 60 * 60_000];
const LOCK_STEP_NAMES = ['15 minutes', '1 hour', '24 hours'];

/**
 * The one answer to every failed login: wrong PIN, unknown or deactivated account, or a locked account. A separate
 * "locked" answer would help someone guessing; this one still tells staff about the lock.
 */
export const INVALID_CREDENTIALS = `Wrong PIN. After ${MAX_FAILED_PINS} wrong PINs in a row the account is locked: ${LOCK_STEP_NAMES.join(', then ')}.`;

/** Checked when the account is unknown, so that answer takes as long as a real PIN check. */
const DUMMY_PIN_HASH = hashPin('000000');

const loginSchema = z.object({ userId: z.string().min(1).max(100), pin: pinSchema });

export interface LoginResult extends SignedToken {
  user: UserDoc;
  /** Only when a new recovery code was made: shown to the Owner once. */
  recoveryCode?: string;
}

const ALREADY_SET_UP = 'The shop is already set up. Log in instead.';

/** True until the first account exists: the app then shows sign-up instead of login. */
export async function needsSetup(): Promise<boolean> {
  return !(await UserModel.exists({}));
}

/**
 * Public. Creates the first Owner and logs them in. Works only while the shop has no accounts:
 * after that, the Owner adds staff. Two sign-ups at the same moment both write the one ShopSetup
 * record, so only one of them can commit.
 */
export async function signUpOwner(input: unknown): Promise<LoginResult> {
  const { pin, ...data } = parseInput(ownerAccountSchema, input);
  const pinHash = await hashPin(pin);
  const recoveryCode = newRecoveryCode();

  try {
    const user = await mongoose.connection.transaction(async (session) => {
      if (await UserModel.exists({}).session(session)) throw appError(ErrorCode.FORBIDDEN, ALREADY_SET_UP);
      await ShopSetupModel.create([{ _id: 'shop', completedAt: new Date() }], { session });
      return insertUser(
        { ...data, role: 'OWNER', pinHash, pinLength: pin.length, recoveryCodeHash: hashRecoveryCode(recoveryCode) },
        null,
        session,
      );
    });
    return { ...signToken(user), user, recoveryCode };
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw appError(ErrorCode.FORBIDDEN, ALREADY_SET_UP);
    }
    throw error;
  }
}

/**
 * Wrong logins per client address per minute, on top of the per-account lock. Only failures count, so staff who
 * type the right PIN never use it up; an address that keeps getting it wrong waits out the minute.
 */
export const FAILED_LOGINS_PER_MINUTE = 10;
const failedLogins = new RateLimiter('failed-logins', FAILED_LOGINS_PER_MINUTE, 60_000);

/** Runs `attempt` for `clientAddress` unless that address has had too many failures this minute; a failure counts. */
export async function limitFailures<T>(clientAddress: string, attempt: () => Promise<T>): Promise<T> {
  if (await failedLogins.isBlocked(clientAddress)) {
    throw appError(ErrorCode.RATE_LIMITED, 'Too many attempts, try again in a minute.');
  }
  try {
    return await attempt();
  } catch (error) {
    await failedLogins.record(clientAddress);
    throw error;
  }
}

/** Logs in from `clientAddress`, refusing an address that has had too many wrong logins this minute. */
export function loginFrom(input: unknown, clientAddress: string): Promise<LoginResult> {
  return limitFailures(clientAddress, () => login(input));
}

/** recoverOwnerPin under the same limit per address as logins. */
export function recoverOwnerPinFrom(input: unknown, clientAddress: string): Promise<LoginResult> {
  return limitFailures(clientAddress, () => recoverOwnerPin(input));
}

/** Public: who can log in, by name only (no phone or role), for the login page's buttons. */
export async function loginNames(): Promise<{ id: string; name: string }[]> {
  const users = await UserModel.find({ active: true }, { name: 1 }).sort({ name: 1 }).collation({ locale: 'en', strength: 2 }).lean();
  return users.map((user) => ({ id: user._id.toString(), name: user.name }));
}

/** Logs in the account tapped on the login page with its PIN. */
export async function login(input: unknown): Promise<LoginResult> {
  const { userId, pin } = parseInput(loginSchema, input);

  // Unknown and deactivated accounts get the same answer as a wrong PIN.
  const user = mongoose.isValidObjectId(userId) ? await UserModel.findById(userId) : null;
  if (!user?.active) {
    await verifyPin(pin, await DUMMY_PIN_HASH);
    throw unauthenticated(INVALID_CREDENTIALS);
  }

  if ((await checkPin(user, pin)) !== 'right') throw unauthenticated(INVALID_CREDENTIALS);

  // The PIN typed tells its length, so accounts from before pinLength was kept get it now.
  await UserModel.updateOne(
    { _id: user._id },
    { failedPinAttempts: 0, lockedUntil: null, lockCount: 0, pinLength: pin.length },
  );
  user.pinLength = pin.length;
  return { ...signToken(user), user };
}

const changePinSchema = z.object({ currentPin: z.string(), newPin: pinSchema });

/**
 * Lets the logged-in user choose a new PIN, proving the current one first (wrong guesses count towards the lock, as at
 * login). Every other session ends; this one carries on with the token returned.
 */
export async function changeMyPin(user: UserDoc, input: unknown): Promise<LoginResult> {
  const { currentPin, newPin } = parseInput(changePinSchema, input);
  if (needsSixDigits(user.role) && newPin.length !== 6) throw fieldError('newPin', SIX_DIGITS_NEEDED);
  if (newPin === currentPin) throw fieldError('newPin', 'Choose a PIN different from the one you have now.');

  await proveCurrentPin(user, currentPin, 'currentPin');

  const pinHash = await hashPin(newPin);
  const updated = await mongoose.connection.transaction(async (session) => {
    const changed = await UserModel.findByIdAndUpdate(
      user._id,
      {
        $set: { pinHash, pinLength: newPin.length, failedPinAttempts: 0, lockedUntil: null, lockCount: 0 },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: 'after', session },
    ).orFail();
    await recordAudit(
      { actor: changed, action: 'USER_UPDATED', entityType: 'USER', entityId: changed._id, changes: auditChanges([['pin', null, 'changed']]) },
      session,
    );
    return changed;
  });
  return { ...signToken(updated), user: updated };
}

const recoverSchema = z.object({
  phone: tzPhoneSchema,
  recoveryCode: z.string().trim().min(1, 'Enter your recovery code').max(40),
  newPin: pinSchema.refine((pin) => pin.length === 6, SIX_DIGITS_NEEDED),
});

/** The one answer for an unknown phone, a staff phone or a wrong code, so the form tells nothing away. */
export const RECOVERY_REFUSED = 'That phone number and recovery code do not match an Owner.';

/**
 * An Owner who forgot their PIN sets a new 6-digit one with their recovery code. Works while the account is locked
 * (that is what it is for), and lifts the lock. The code is used up and a new one is returned; every other session
 * ends.
 */
export async function recoverOwnerPin(input: unknown): Promise<LoginResult> {
  const { phone, recoveryCode, newPin } = parseInput(recoverSchema, input);
  const owner = await UserModel.findOne({ phone, role: 'OWNER', active: true });
  if (!owner?.recoveryCodeHash || !recoveryCodeMatches(recoveryCode, owner.recoveryCodeHash)) {
    throw unauthenticated(RECOVERY_REFUSED);
  }

  const pinHash = await hashPin(newPin);
  const nextCode = newRecoveryCode();
  const updated = await mongoose.connection.transaction(async (session) => {
    // Matched on the old hash, so the same code can never be used twice, even by two requests at once.
    const changed = await UserModel.findOneAndUpdate(
      { _id: owner._id, recoveryCodeHash: owner.recoveryCodeHash },
      {
        $set: {
          pinHash,
          pinLength: 6,
          failedPinAttempts: 0,
          lockedUntil: null,
          lockCount: 0,
          recoveryCodeHash: hashRecoveryCode(nextCode),
        },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: 'after', session },
    );
    if (!changed) throw unauthenticated(RECOVERY_REFUSED);
    await recordAudit(
      {
        actor: changed,
        action: 'USER_UPDATED',
        entityType: 'USER',
        entityId: changed._id,
        changes: auditChanges([['pin', null, 'changed'], ['recoveryCode', null, 'changed']]),
        reason: 'Forgot PIN: new PIN set with the recovery code',
      },
      session,
    );
    return changed;
  });
  return { ...signToken(updated), user: updated, recoveryCode: nextCode };
}

/** A new recovery code for an Owner, given their PIN (wrong PINs count towards the lock). The old code stops working. */
export async function makeRecoveryCode(owner: UserDoc, pin: string): Promise<string> {
  await proveCurrentPin(owner, pin, 'pin');

  const code = newRecoveryCode();
  await mongoose.connection.transaction(async (session) => {
    await UserModel.updateOne(
      { _id: owner._id },
      { $set: { recoveryCodeHash: hashRecoveryCode(code), failedPinAttempts: 0 } },
      { session },
    );
    const had = owner.recoveryCodeHash ? 'old code' : null;
    await recordAudit(
      { actor: owner, action: 'USER_UPDATED', entityType: 'USER', entityId: owner._id, changes: auditChanges([['recoveryCode', had, 'new code']]) },
      session,
    );
  });
  return code;
}

/** Ends every session of `user`, on every device: their tokens stop working at once. */
export async function logout(user: UserDoc | null): Promise<void> {
  if (user) await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
}

/** For a change a logged-in user makes to their own account: throws on `field` unless `pin` is their PIN. */
async function proveCurrentPin(user: UserDoc, pin: string, field: string): Promise<void> {
  const check = await checkPin(user, pin);
  if (check === 'locked') throw fieldError(field, 'Too many wrong PINs: the account is locked for now. Try again later.');
  if (check === 'wrong') throw fieldError(field, 'That is not your current PIN.');
}

/**
 * Checks `pin` against the account under the lock rules. A try is claimed before the PIN is checked, and the PIN is
 * checked even while locked, so a locked account answers as slowly as any other. The wrong PIN that locks the account
 * is audited.
 */
async function checkPin(user: UserDoc, pin: string): Promise<'right' | 'wrong' | 'locked'> {
  const claim = await claimAttempt(user);
  const rightPin = await verifyPin(pin, user.pinHash);
  if (!claim) return 'locked';
  if (rightPin) return 'right';
  if (claim.lockedUntil) {
    // The claim that used up the last try has already locked the account.
    const step = LOCK_STEP_NAMES[Math.min(claim.lockCount, LOCK_STEP_NAMES.length) - 1];
    await recordAudit({
      actor: null,
      action: 'USER_LOCKED',
      entityType: 'USER',
      entityId: user._id,
      reason: `${MAX_FAILED_PINS} wrong PINs in a row: locked for ${step}`,
    });
  }
  return 'wrong';
}

/**
 * Claims one try in a single atomic update, *before* the PIN is checked, so parallel requests can
 * never test more than MAX_FAILED_PINS PINs. The claim that reaches the limit also sets the lock, for the next step
 * of LOCK_STEPS_MS, in that same update, so a lock can never be left without an end time. An expired lock starts a
 * fresh count of tries but not of locks. Null while the account is locked: no try is left to claim.
 */
async function claimAttempt(user: UserDoc): Promise<{ lockedUntil: Date | null; lockCount: number } | null> {
  const now = new Date();
  // Only reached when not locked, so any lock still stored has expired.
  const hadExpiredLock = { $gt: [{ $ifNull: ['$lockedUntil', null] }, null] };
  const locksNow = { $gte: ['$failedPinAttempts', MAX_FAILED_PINS] };
  const locksSoFar = { $ifNull: ['$lockCount', 0] };
  const claimed = await UserModel.findOneAndUpdate(
    { _id: user._id, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
    [
      {
        $set: {
          failedPinAttempts: { $add: [{ $cond: [hadExpiredLock, 0, '$failedPinAttempts'] }, 1] },
        },
      },
      {
        $set: {
          lockedUntil: {
            $cond: [
              locksNow,
              { $add: [now, { $arrayElemAt: [LOCK_STEPS_MS, { $min: [locksSoFar, LOCK_STEPS_MS.length - 1] }] }] },
              null,
            ],
          },
          lockCount: { $cond: [locksNow, { $add: [locksSoFar, 1] }, locksSoFar] },
        },
      },
    ],
    { returnDocument: 'after', projection: { lockedUntil: 1, lockCount: 1 }, updatePipeline: true },
  );
  return claimed && { lockedUntil: claimed.lockedUntil, lockCount: claimed.lockCount };
}
