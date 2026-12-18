import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { SIZES, type Size } from '../../shared/constants/catalogue.ts';
import { PAYMENT_METHODS, type PaymentMethod } from '../../shared/constants/payments.ts';

export const SALE_STATUSES = ['COMPLETED', 'REFUNDED'] as const;

export type SaleStatus = (typeof SALE_STATUSES)[number];

/** A line as sold: what it was called and what it cost then, so later price changes never rewrite history. */
export interface SaleLineRecord {
  variantId: Types.ObjectId;
  productId: Types.ObjectId;
  sku: string;
  productName: string;
  colour: string;
  size: Size;
  quantity: number;
  unitPrice: number;
  costAtSale: number;
}

export interface PaymentRecord {
  method: PaymentMethod;
  amount: number;
  /** Mobile money or bank transaction id; null for cash. */
  reference: string | null;
}

interface RefundRecord {
  reason: string;
  actorId: Types.ObjectId;
  actorName: string;
  /** The shift the money was paid out of; null when the cashier had none open that day. */
  shiftId: Types.ObjectId | null;
  refundedAt: Date;
}

interface SaleRecord {
  /** S-000001, S-000002… */
  number: string;
  /** Made by the till for each attempt; a retried request with the same id gets the same sale back. */
  clientRequestId: string;
  shiftId: Types.ObjectId;
  cashierId: Types.ObjectId;
  cashierName: string;
  customerId: Types.ObjectId | null;
  lines: SaleLineRecord[];
  payments: PaymentRecord[];
  total: number;
  status: SaleStatus;
  refund: RefundRecord | null;
  createdAt: Date;
}

const lineSchema = new Schema<SaleLineRecord>(
  {
    variantId: { type: Schema.Types.ObjectId, required: true, ref: 'Variant' },
    productId: { type: Schema.Types.ObjectId, required: true, ref: 'Product' },
    sku: { type: String, required: true },
    productName: { type: String, required: true },
    colour: { type: String, required: true },
    size: { type: String, enum: SIZES, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    costAtSale: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const paymentSchema = new Schema<PaymentRecord>(
  {
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amount: { type: Number, required: true, min: 1 },
    reference: { type: String, default: null },
  },
  { _id: false },
);

const refundSchema = new Schema<RefundRecord>(
  {
    reason: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    actorName: { type: String, required: true },
    shiftId: { type: Schema.Types.ObjectId, default: null, ref: 'Shift' },
    refundedAt: { type: Date, required: true },
  },
  { _id: false },
);

const saleSchema = new Schema<SaleRecord>(
  {
    number: { type: String, required: true, unique: true },
    clientRequestId: { type: String, required: true, unique: true },
    shiftId: { type: Schema.Types.ObjectId, required: true, ref: 'Shift', index: true },
    cashierId: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
    cashierName: { type: String, required: true },
    customerId: { type: Schema.Types.ObjectId, default: null, ref: 'Customer' },
    lines: { type: [lineSchema], required: true },
    payments: { type: [paymentSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: SALE_STATUSES, required: true, default: 'COMPLETED' },
    refund: { type: refundSchema, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export type SaleDoc = HydratedDocument<SaleRecord>;

export const SaleModel = model<SaleRecord>('Sale', saleSchema);
