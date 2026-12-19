import { model, Schema, type HydratedDocument } from 'mongoose';
import { ROLES, type Role } from '../../shared/constants/roles.ts';

interface UserRecord {
  name: string;
  /** Normalised to +255XXXXXXXXX. */
  phone: string;
  pinHash: string;
  /** How many digits the PIN has (4 or 6), so Owners and Managers can be held to 6. Never the PIN itself. */
  pinLength: number;
  role: Role;
  active: boolean;
  /** Wrong PINs since the last successful login or lock. */
  failedPinAttempts: number;
  lockedUntil: Date | null;
  /** Locks in a row without a successful login since: each lock lasts longer than the one before. */
  lockCount: number;
  /** Goes up when the PIN changes, the account is deactivated or the user logs out, ending every older token. */
  sessionVersion: number;
  /** An Owner's way back in after forgetting the PIN (hashed; the code itself is shown once). Null for everyone else. */
  recoveryCodeHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true },
    pinHash: { type: String, required: true },
    // Accounts from before this field get it at their next login, from the PIN typed.
    pinLength: { type: Number, enum: [4, 6], required: true, default: 4 },
    role: { type: String, enum: ROLES, required: true },
    active: { type: Boolean, required: true, default: true },
    failedPinAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
    lockCount: { type: Number, required: true, default: 0 },
    sessionVersion: { type: Number, required: true, default: 0 },
    recoveryCodeHash: { type: String, default: null },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<UserRecord>;

export const UserModel = model<UserRecord>('User', userSchema);
