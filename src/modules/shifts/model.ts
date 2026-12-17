import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { PAYMENT_METHODS, type PaymentMethod } from '../../shared/constants/payments.ts';

export const SHIFT_STATUSES = ['OPEN', 'CLOSED'] as const;

export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** TZS per payment method. */
export type Takings = Record<PaymentMethod, number>;

interface ShiftRecord {
  userId: Types.ObjectId;
  userName: string;
  status: ShiftStatus;
  /** Cash put in the drawer at the start. */
  openingFloat: number;
  /** Money in from sales less money out for refunds, per method. Kept up to date by every sale and refund. */
  takings: Takings;
  salesCount: number;
  refundsCount: number;
  /** Set when the shift closes: what the drawer should hold, what was counted, by whom, and any note. */
  expectedCash: number | null;
  countedCash: number | null;
  closedAt: Date | null;
  closedByName: string | null;
  note: string | null;
  createdAt: Date;
}

const takingsSchema = new Schema<Takings>(
  Object.fromEntries(PAYMENT_METHODS.map((method) => [method, { type: Number, required: true, default: 0 }])),
  { _id: false },
);

const shiftSchema = new Schema<ShiftRecord>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    userName: { type: String, required: true },
    status: { type: String, enum: SHIFT_STATUSES, required: true, default: 'OPEN' },
    openingFloat: { type: Number, required: true, min: 0 },
    takings: { type: takingsSchema, required: true, default: () => ({}) },
    salesCount: { type: Number, required: true, default: 0 },
    refundsCount: { type: Number, required: true, default: 0 },
    expectedCash: { type: Number, default: null },
    countedCash: { type: Number, default: null },
    closedAt: { type: Date, default: null },
    closedByName: { type: String, default: null },
    note: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
// One open shift per person: a second "open" loses the race at the index.
shiftSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: 'OPEN' } });

export type ShiftDoc = HydratedDocument<ShiftRecord>;

export const ShiftModel = model<ShiftRecord>('Shift', shiftSchema);
