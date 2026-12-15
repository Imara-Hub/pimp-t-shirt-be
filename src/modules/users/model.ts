import { model, Schema, type HydratedDocument } from 'mongoose';
import { ROLES, type Role } from '../../shared/constants/roles.ts';

interface UserRecord {
  name: string;
  /** Normalised to +255XXXXXXXXX. */
  phone: string;
  pinHash: string;
  role: Role;
  active: boolean;
  /** Wrong PINs since the last successful login or lock. */
  failedPinAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true },
    pinHash: { type: String, required: true },
    role: { type: String, enum: ROLES, required: true },
    active: { type: Boolean, required: true, default: true },
    failedPinAttempts: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<UserRecord>;

export const UserModel = model<UserRecord>('User', userSchema);
