import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { findByIdOrThrow } from '../../lib/db/find.ts';
import { appError, ErrorCode } from '../../lib/errors/errors.ts';
import { signToken } from '../../lib/jwt/jwt.ts';
import { hashPin } from '../../lib/pin/pin.ts';
import { newUrlToken, sha256Hex } from '../../lib/secret/secret.ts';
import { fieldError, parseInput } from '../../lib/validation/validation.ts';
import { ROLES, type Role } from '../../shared/constants/roles.ts';
import { nameSchema } from '../../shared/schemas/name.ts';
import { tzPhoneSchema } from '../../shared/schemas/phone.ts';
import { needsSixDigits, pinSchema, SIX_DIGITS_NEEDED } from '../../shared/schemas/pin.ts';
import type { LoginResult } from '../auth/service.ts';
import { UserModel, type UserDoc } from '../users/model.ts';
import { insertUser, OWNER_NEEDS_PHONE, requireNameFree, writeUser } from '../users/service.ts';
import { InviteModel, type InviteDoc, type InviteKind } from './model.ts';

/** How long a link works. */
export const INVITE_LIFETIME_MS = 48 * 60 * 60_000;

/** The one answer for a link that is unknown, used, cancelled or expired. */
export const LINK_GONE = 'This link has expired or was already used. Ask the Owner for a new one.';

/** Not used, not cancelled, not expired. */
function pending(now = new Date()) {
  return { usedAt: null, cancelledAt: null, expiresAt: { $gt: now } };
}

export interface CreatedLink {
  invite: InviteDoc;
  /** Goes in the link; shown once. */
  token: string;
}

/** Links still waiting to be used, newest first. */
export function listPendingInvites(): Promise<InviteDoc[]> {
  return InviteModel.find(pending()).sort({ createdAt: -1 }).exec();
}

const inviteStaffSchema = z.object({ name: nameSchema, role: z.enum(ROLES) });

/** A link for someone new: they choose their own PIN (and give a phone number if they like; Owners must). */
export async function inviteStaff(actor: UserDoc, input: unknown): Promise<CreatedLink> {
  const { name, role } = parseInput(inviteStaffSchema, input);
  // Checked again when they join, in case someone with the name is added meanwhile.
  await requireNameFree(name, null);
  return createLink(actor, { kind: 'JOIN', name, role, userId: null });
}

/** A link for `userId` to choose a new PIN. An earlier reset link for them stops working. */
export async function pinResetLink(actor: UserDoc, userId: string): Promise<CreatedLink> {
  const user = await findByIdOrThrow(UserModel, userId, 'User');
  if (!user.active) throw fieldError('userId', `${user.name} is deactivated: reactivate them first.`);
  return createLink(actor, { kind: 'PIN_RESET', name: user.name, role: user.role, userId: user._id });
}

async function createLink(
  actor: UserDoc,
  data: { kind: InviteKind; name: string; role: Role; userId: Types.ObjectId | null },
): Promise<CreatedLink> {
  const token = newUrlToken();
  const invite = await mongoose.connection.transaction(async (session) => {
    if (data.userId) {
      await InviteModel.updateMany({ kind: 'PIN_RESET', userId: data.userId, ...pending() }, { cancelledAt: new Date() }, { session });
    }
    const [created] = await InviteModel.create(
      [{ ...data, tokenHash: sha256Hex(token), createdBy: actor._id, expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS) }],
      { session },
    );
    if (!created) throw new Error('Invite was not created.');
    await recordAudit(
      {
        actor,
        action: 'LINK_CREATED',
        entityType: 'INVITE',
        entityId: created._id,
        changes: auditChanges([['kind', null, data.kind], ['name', null, data.name], ['role', null, data.role]]),
      },
      session,
    );
    return created;
  });
  return { invite, token };
}

/** Stops a waiting link from working. */
export async function cancelInvite(actor: UserDoc, id: string): Promise<InviteDoc> {
  const invite = await findByIdOrThrow(InviteModel, id, 'Invite');
  return mongoose.connection.transaction(async (session) => {
    const cancelled = await InviteModel.findOneAndUpdate(
      { _id: invite._id, ...pending() },
      { cancelledAt: new Date() },
      { session, returnDocument: 'after' },
    );
    if (!cancelled) throw fieldError('id', 'This link was already used, cancelled or has expired.');
    await recordAudit(
      { actor, action: 'LINK_CANCELLED', entityType: 'INVITE', entityId: cancelled._id, changes: auditChanges([['name', cancelled.name, null]]) },
      session,
    );
    return cancelled;
  });
}

/** Public: what a link is for, so the page can greet the person. */
export async function pendingInvite(token: string): Promise<InviteDoc> {
  const invite = await InviteModel.findOne({ tokenHash: sha256Hex(token), ...pending() });
  if (!invite) throw appError(ErrorCode.NOT_FOUND, LINK_GONE);
  return invite;
}

const acceptSchema = z.object({ token: z.string().min(1).max(100), phone: tzPhoneSchema.nullish(), pin: pinSchema });

/**
 * Public: uses a link. JOIN makes the account with the phone and PIN typed; PIN_RESET sets the new PIN, unlocks the
 * account and ends its other sessions. Either way the person is logged in, and the link never works again.
 */
export async function acceptInvite(input: unknown): Promise<LoginResult> {
  const { token, phone, pin } = parseInput(acceptSchema, input);
  const invite = await pendingInvite(token);
  if (invite.kind === 'JOIN' && invite.role === 'OWNER' && !phone) throw fieldError('phone', OWNER_NEEDS_PHONE);
  if (needsSixDigits(invite.role) && pin.length !== 6) throw fieldError('pin', SIX_DIGITS_NEEDED);
  const pinHash = await hashPin(pin);

  // A phone already in use rolls everything back, so the link stays unused.
  const user = await writeUser(async (session) => {
    // Claimed while still waiting, so a link works once even when it is opened twice at the same moment.
    const claimed = await InviteModel.updateOne({ _id: invite._id, ...pending() }, { usedAt: new Date() }, { session });
    if (claimed.modifiedCount === 0) throw appError(ErrorCode.NOT_FOUND, LINK_GONE);
    return invite.kind === 'JOIN'
      ? join(invite, phone ?? null, pinHash, pin.length, session)
      : resetPin(invite, pinHash, pin.length, session);
  });
  return { ...signToken(user), user };
}

async function join(invite: InviteDoc, phone: string | null, pinHash: string, pinLength: number, session: ClientSession): Promise<UserDoc> {
  // The audit log shows the Owner who sent the link as the one who added them.
  const inviter = await UserModel.findById(invite.createdBy).session(session);
  return insertUser({ name: invite.name, phone, role: invite.role, pinHash, pinLength }, inviter, session);
}

async function resetPin(invite: InviteDoc, pinHash: string, pinLength: number, session: ClientSession): Promise<UserDoc> {
  const user = await UserModel.findOne({ _id: invite.userId, active: true }).session(session);
  if (!user) throw appError(ErrorCode.NOT_FOUND, LINK_GONE);
  // Their role may have changed since the link was made.
  if (needsSixDigits(user.role) && pinLength !== 6) throw fieldError('pin', SIX_DIGITS_NEEDED);
  user.pinHash = pinHash;
  user.pinLength = pinLength;
  user.failedPinAttempts = 0;
  user.lockedUntil = null;
  user.lockCount = 0;
  user.sessionVersion += 1;
  await user.save({ session });
  await recordAudit(
    {
      actor: user,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: user._id,
      changes: auditChanges([['pin', null, 'changed']]),
      reason: 'New PIN from a reset link',
    },
    session,
  );
  return user;
}
