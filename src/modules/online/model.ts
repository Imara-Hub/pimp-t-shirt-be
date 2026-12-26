import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { ONLINE_HOLD_STATUSES, type OnlineHoldStatus } from '../../shared/constants/online.ts';

export interface OnlineHoldLineRecord {
  variantId: Types.ObjectId;
  sku: string;
  quantity: number;
  /** Shirts of this line put back on the shelf after a return. Never more than quantity. */
  returned: number;
}

/** Shop stock held for one online order. Only the online module writes it, always with the matching stock movements. */
interface OnlineHoldRecord {
  /** The online shop's id for the order: one hold per order, so a repeated call finds the first. */
  requestId: string;
  /** What staff see, e.g. the online order number W-000123. */
  reference: string;
  status: OnlineHoldStatus;
  lines: OnlineHoldLineRecord[];
  /** When a HELD hold gives its shirts back by itself; null once confirmed. */
  expiresAt: Date | null;
  /** Returns already put back, so a repeated return call changes nothing. */
  returnIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<OnlineHoldLineRecord>(
  {
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
    sku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    returned: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false },
);

const onlineHoldSchema = new Schema<OnlineHoldRecord>(
  {
    requestId: { type: String, required: true, unique: true },
    reference: { type: String, required: true },
    status: { type: String, enum: ONLINE_HOLD_STATUSES, required: true },
    lines: { type: [lineSchema], required: true },
    expiresAt: { type: Date, default: null },
    returnIds: { type: [String], default: [] },
  },
  { collection: 'online_holds', timestamps: true },
);

// The expiry job, and staff lists filtered by status (newest first).
onlineHoldSchema.index({ status: 1, expiresAt: 1 });
onlineHoldSchema.index({ status: 1, _id: -1 });

export type OnlineHoldDoc = HydratedDocument<OnlineHoldRecord>;
export const OnlineHoldModel = model<OnlineHoldRecord>('OnlineHold', onlineHoldSchema);
