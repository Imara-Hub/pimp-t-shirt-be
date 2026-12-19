import mongoose from 'mongoose';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit/audit.ts';
import { isDuplicateKey } from '../../lib/db/find.ts';
import { ErrorCode, appError, unauthenticated } from '../../lib/errors/errors.ts';
import { signToken, type SignedToken } from '../../lib/jwt/jwt.ts';
import { hashPin, verifyPin } from '../../lib/pin/pin.ts';
import { parseInput } from '../../lib/validation/validation.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { pinSchema } from '../../shared/schemas/pin.ts';
import { RateLimiter } from '../../lib/rate-limit/rate-limit.ts';
import { UserModel, type UserDoc } from '../users/model.ts';
import { insertUser, newAccountSchema } from '../users/service.ts';
import { ShopSetupModel } from './model.ts';

const MAX_FAILED_PINS = 5;
const LOCK_MS = 15 * 60_000;

/**
 * The one answer to every failed login: wrong PIN, unknown or deactivated phone, or a locked account. A separate "locked"
 * answer would tell anyone trying numbers which ones belong to staff; this one still tells staff about the lock.
 */
export const INVALID_CREDENTIALS = `Invalid phone number or PIN. After ${MAX_FAILED_PINS} wrong PINs in a row the account is locked for ${LOCK_MS / 60_000} minutes.`;

/** Checked when the phone is unknown, so that answer takes as long as a real PIN check. */
const DUMMY_PIN_HASH = hashPin('000000');

const loginSchema = z.object({ phone: tzPhoneSchema, pin: pinSchema });

interface LoginResult extends SignedToken {
  user: UserDoc;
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
  const { pin, ...data } = parseInput(newAccountSchema, input);
  const pinHash = await hashPin(pin);

  try {
    const user = await mongoose.connection.transaction(async (session) => {
      if (await UserModel.exists({}).session(session)) throw appError(ErrorCode.FORBIDDEN, ALREADY_SET_UP);
      await ShopSetupModel.create([{ _id: 'shop', completedAt: new Date() }], { session });
      return insertUser({ ...data, role: 'OWNER', pinHash }, null, session);
    });
    return { ...signToken(user), user };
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
const failedLogins = new RateLimiter(FAILED_LOGINS_PER_MINUTE, 60_000);

/** Logs in from `clientAddress`, refusing an address that has had too many wrong logins this minute. */
export async function loginFrom(input: unknown, clientAddress: string): Promise<LoginResult> {
  if (failedLogins.isBlocked(clientAddress)) {
    throw appError(ErrorCode.RATE_LIMITED, 'Too many attempts, try again in a minute.');
  }
  try {
    return await login(input);
  } catch (error) {
    failedLogins.record(clientAddress);
    throw error;
  }
}

export async function login(input: unknown): Promise<LoginResult> {
  const { phone, pin } = parseInput(loginSchema, input);

  // Unknown and deactivated accounts get the same answer, so phone numbers can't be probed.
  const user = await UserModel.findOne({ phone });
  if (!user?.active) {
    await verifyPin(pin, await DUMMY_PIN_HASH);
    throw unauthenticated(INVALID_CREDENTIALS);
  }

  const claim = await claimAttempt(user);
  // Checked even while locked, so a locked account answers as slowly as any other.
  const rightPin = await verifyPin(pin, user.pinHash);
  if (!claim) throw unauthenticated(INVALID_CREDENTIALS);
  if (!rightPin) {
    if (claim.lockedUntil) {
      // The claim that used up the last try has already locked the account.
      await recordAudit({
        actor: null,
        action: 'USER_LOCKED',
        entityType: 'USER',
        entityId: user._id,
        reason: `${MAX_FAILED_PINS} wrong PINs in a row`,
      });
    }
    throw unauthenticated(INVALID_CREDENTIALS);
  }

  await UserModel.updateOne({ _id: user._id }, { failedPinAttempts: 0, lockedUntil: null });
  return { ...signToken(user), user };
}

/**
 * Claims one try in a single atomic update, *before* the PIN is checked, so parallel requests can
 * never test more than MAX_FAILED_PINS PINs. The claim that reaches the limit also sets the lock in
 * that same update, so a lock can never be left without an end time. An expired lock starts a fresh
 * count. Null while the account is locked: no try is left to claim.
 */
async function claimAttempt(user: UserDoc): Promise<{ lockedUntil: Date | null } | null> {
  const now = new Date();
  // Only reached when not locked, so any lock still stored has expired.
  const hadExpiredLock = { $gt: [{ $ifNull: ['$lockedUntil', null] }, null] };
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
            $cond: [{ $gte: ['$failedPinAttempts', MAX_FAILED_PINS] }, lockEndFrom(now.getTime()), null],
          },
        },
      },
    ],
    { returnDocument: 'after', projection: { lockedUntil: 1 }, updatePipeline: true },
  );
  return claimed && { lockedUntil: claimed.lockedUntil };
}

function lockEndFrom(time: number): Date {
  return new Date(time + LOCK_MS);
}
