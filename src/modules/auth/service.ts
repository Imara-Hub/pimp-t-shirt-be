import { z } from 'zod';
import { recordAudit } from '../../lib/audit/audit.ts';
import { unauthenticated } from '../../lib/errors/errors.ts';
import { signToken, type SignedToken } from '../../lib/jwt/jwt.ts';
import { hashPin, verifyPin } from '../../lib/pin/pin.ts';
import { parseInput } from '../../lib/validation/validation.ts';
import { pinSchema } from '../../shared/schemas/pin.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { UserModel, type UserDoc } from '../users/model.ts';

const MAX_FAILED_PINS = 5;
const LOCK_MS = 15 * 60_000;

const INVALID_CREDENTIALS = 'Invalid phone number or PIN.';

/** Checked when the phone is unknown, so that answer takes as long as a real PIN check. */
const DUMMY_PIN_HASH = hashPin('000000');

const loginSchema = z.object({ phone: tzPhoneSchema, pin: pinSchema });

interface LoginResult extends SignedToken {
  user: UserDoc;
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
  if (!(await verifyPin(pin, user.pinHash))) {
    if (!claim.lockedUntil) throw unauthenticated(INVALID_CREDENTIALS);
    // The claim that used up the last try has already locked the account.
    await recordAudit({
      actor: null,
      action: 'USER_LOCKED',
      entityType: 'USER',
      entityId: user._id,
      reason: `${MAX_FAILED_PINS} wrong PINs in a row`,
    });
    throw unauthenticated(lockedMessage(claim.lockedUntil));
  }

  await UserModel.updateOne({ _id: user._id }, { failedPinAttempts: 0, lockedUntil: null });
  return { ...signToken(user.id), user };
}

/**
 * Claims one try in a single atomic update, *before* the PIN is checked, so parallel requests can
 * never test more than MAX_FAILED_PINS PINs. The claim that reaches the limit also sets the lock in
 * that same update, so a lock can never be left without an end time. An expired lock starts a fresh
 * count. Throws while the account is locked.
 */
async function claimAttempt(user: UserDoc): Promise<{ lockedUntil: Date | null }> {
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
  if (!claimed) {
    const current = await UserModel.findById(user._id, { lockedUntil: 1 });
    throw unauthenticated(lockedMessage(current?.lockedUntil ?? lockEndFrom(now.getTime())));
  }
  return { lockedUntil: claimed.lockedUntil };
}

function lockEndFrom(time: number): Date {
  return new Date(time + LOCK_MS);
}

function lockedMessage(lockedUntil: Date): string {
  const minutes = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000));
  return `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}
