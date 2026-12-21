import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { ROLES, type Role } from '../../shared/constants/roles.ts';

/** JOIN: a new staff member makes their account. PIN_RESET: an existing one chooses a new PIN. */
export const INVITE_KINDS = ['JOIN', 'PIN_RESET'] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

/** A one-time link the Owner sends, so staff type their own phone number and PIN. */
interface InviteRecord {
  kind: InviteKind;
  /** Of the code in the link; the code itself is shown once and never kept. */
  tokenHash: string;
  /** JOIN: the name and role the account gets. PIN_RESET: the user's, when the link was made. */
  name: string;
  role: Role;
  /** PIN_RESET only: whose PIN. */
  userId: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  expiresAt: Date;
  usedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const inviteSchema = new Schema<InviteRecord>(
  {
    kind: { type: String, enum: INVITE_KINDS, required: true },
    tokenHash: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    role: { type: String, enum: ROLES, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);
inviteSchema.index({ usedAt: 1, cancelledAt: 1, expiresAt: 1 });

export type InviteDoc = HydratedDocument<InviteRecord>;
export const InviteModel = model<InviteRecord>('Invite', inviteSchema);
