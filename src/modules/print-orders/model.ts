import { model, Schema, type HydratedDocument, type QueryFilter, type Types } from 'mongoose';
import { PRINT_SIZES, SIZES, type PrintSize, type Size } from '../../shared/constants/catalogue.ts';
import { PAYMENT_METHODS } from '../../shared/constants/payments.ts';
import {
  PRINT_LINE_KINDS,
  PRINT_ORDER_STATUSES,
  PRINT_POSITIONS,
  PRINT_STAGES,
  type PrintLineKind,
  type PrintOrderStatus,
  type PrintPosition,
  type PrintStage,
} from '../../shared/constants/print-orders.ts';
import type { PaymentRecord } from '../sales/model.ts';

export interface PlacementRecord {
  position: PrintPosition;
  printSize: PrintSize;
}

/**
 * A priced line, kept as it was when ordered. A SHIRT line is one size of the plain shirt at its catalogue price; the
 * printing is charged on the DTF_SHEETS line, and the fees on lines of their own. Only SHIRT lines have a shirt.
 */
export interface PrintLineRecord {
  kind: PrintLineKind;
  variantId: Types.ObjectId | null;
  sku: string | null;
  size: Size | null;
  quantity: number;
  unitPrice: number;
  costAtSale: number;
}

/** Money taken toward the order, and through whose shift. */
export interface OrderPaymentRecord extends PaymentRecord {
  /** The Add payment request that took it, so a retried request is not paid twice; null for deposits. */
  clientRequestId: string | null;
  shiftId: Types.ObjectId;
  cashierId: Types.ObjectId;
  cashierName: string;
  paidAt: Date;
}

/** A stage the job entered: who moved it and why, when they said. */
export interface StageEventRecord {
  stage: PrintStage;
  note: string | null;
  actorId: Types.ObjectId;
  actorName: string;
  at: Date;
}

/** Shirts ruined in printing, written off and replaced from the shelf. */
export interface MisprintRecord {
  size: Size;
  sku: string;
  quantity: number;
  reason: string;
  /** What the ruined shirts cost the shop: the shirt's cost on the order line, times how many. */
  wasteCost: number;
  actorId: Types.ObjectId;
  actorName: string;
  at: Date;
}

/** The order's production: its stage, how it got there, and what was spoiled on the way. */
export interface PrintJobRecord {
  stage: PrintStage;
  history: StageEventRecord[];
  misprints: MisprintRecord[];
}

export interface CollectionRecord {
  actorId: Types.ObjectId;
  actorName: string;
  at: Date;
}

interface CancellationRecord {
  reason: string;
  actorId: Types.ObjectId;
  actorName: string;
  /** What was paid back, by method; empty when nothing had been paid. */
  refunds: PaymentRecord[];
  /** The shift the refund came out of; null when nothing was paid back. */
  shiftId: Types.ObjectId | null;
  cancelledAt: Date;
}

interface PrintOrderRecord {
  /** P-000001, P-000002… */
  number: string;
  clientRequestId: string;
  customerId: Types.ObjectId;
  productId: Types.ObjectId;
  productName: string;
  colour: string;
  placements: PlacementRecord[];
  designUrl: string | null;
  notes: string | null;
  dueDate: Date;
  rush: boolean;
  /** Share of the total due up front, 0–100. */
  depositPercent: number;
  /** The total × depositPercent, rounded up to whole TZS. */
  depositDue: number;
  lines: PrintLineRecord[];
  total: number;
  /** Sum of the payments, kept in step with them. */
  paid: number;
  payments: OrderPaymentRecord[];
  status: PrintOrderStatus;
  job: PrintJobRecord;
  /** When the job last reached READY; null before that. */
  readyAt: Date | null;
  /** Who handed the order over, and when. */
  collected: CollectionRecord | null;
  cancellation: CancellationRecord | null;
  createdById: Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const placementSchema = new Schema<PlacementRecord>(
  {
    position: { type: String, enum: PRINT_POSITIONS, required: true },
    printSize: { type: String, enum: PRINT_SIZES, required: true },
  },
  { _id: false },
);

const lineSchema = new Schema<PrintLineRecord>(
  {
    kind: { type: String, enum: PRINT_LINE_KINDS, required: true },
    variantId: { type: Schema.Types.ObjectId, default: null, ref: 'Variant' },
    sku: { type: String, default: null },
    size: { type: String, enum: [...SIZES, null], default: null },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    costAtSale: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const paymentFields = {
  method: { type: String, enum: PAYMENT_METHODS, required: true },
  amount: { type: Number, required: true, min: 1 },
  reference: { type: String, default: null },
} as const;

const orderPaymentSchema = new Schema<OrderPaymentRecord>(
  {
    ...paymentFields,
    clientRequestId: { type: String, default: null },
    shiftId: { type: Schema.Types.ObjectId, required: true, ref: 'Shift' },
    cashierId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    cashierName: { type: String, required: true },
    paidAt: { type: Date, required: true },
  },
  { _id: false },
);

const refundSchema = new Schema<PaymentRecord>(paymentFields, { _id: false });

const actorFields = {
  actorId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  actorName: { type: String, required: true },
  at: { type: Date, required: true },
} as const;

const stageEventSchema = new Schema<StageEventRecord>(
  { stage: { type: String, enum: PRINT_STAGES, required: true }, note: { type: String, default: null }, ...actorFields },
  { _id: false },
);

const misprintSchema = new Schema<MisprintRecord>(
  {
    size: { type: String, enum: SIZES, required: true },
    sku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true },
    wasteCost: { type: Number, required: true, min: 0 },
    ...actorFields,
  },
  { _id: false },
);

const printJobSchema = new Schema<PrintJobRecord>(
  {
    stage: { type: String, enum: PRINT_STAGES, required: true, default: 'WAITING' },
    history: { type: [stageEventSchema], default: [] },
    misprints: { type: [misprintSchema], default: [] },
  },
  { _id: false },
);

const cancellationSchema = new Schema<CancellationRecord>(
  {
    reason: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    actorName: { type: String, required: true },
    refunds: { type: [refundSchema], required: true },
    shiftId: { type: Schema.Types.ObjectId, default: null, ref: 'Shift' },
    cancelledAt: { type: Date, required: true },
  },
  { _id: false },
);

const printOrderSchema = new Schema<PrintOrderRecord>(
  {
    number: { type: String, required: true, unique: true },
    clientRequestId: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, required: true, ref: 'Customer', index: true },
    productId: { type: Schema.Types.ObjectId, required: true, ref: 'Product' },
    productName: { type: String, required: true },
    colour: { type: String, required: true },
    placements: { type: [placementSchema], required: true },
    designUrl: { type: String, default: null },
    notes: { type: String, default: null },
    dueDate: { type: Date, required: true },
    rush: { type: Boolean, required: true },
    depositPercent: { type: Number, required: true, min: 0, max: 100 },
    depositDue: { type: Number, required: true, min: 0 },
    lines: { type: [lineSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    paid: { type: Number, required: true, min: 0 },
    payments: { type: [orderPaymentSchema], required: true },
    status: { type: String, enum: PRINT_ORDER_STATUSES, required: true, default: 'OPEN' },
    job: { type: printJobSchema, required: true, default: () => ({}) },
    readyAt: { type: Date, default: null },
    collected: { type: new Schema<CollectionRecord>(actorFields, { _id: false }), default: null },
    cancellation: { type: cancellationSchema, default: null },
    createdById: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
    createdByName: { type: String, required: true },
  },
  { timestamps: true },
);
// The production queue: open orders by stage, earliest due first.
printOrderSchema.index({ status: 1, 'job.stage': 1, dueDate: 1 });

export type PrintOrderDoc = HydratedDocument<PrintOrderRecord>;

export const PrintOrderModel = model<PrintOrderRecord>('PrintOrder', printOrderSchema);

/** Open orders that still owe money. */
export const OWING: QueryFilter<PrintOrderDoc> = { status: 'OPEN', $expr: { $gt: ['$total', '$paid'] } };

/** How many open orders still owe money, and how much they owe together. */
export async function owingTotals(): Promise<{ count: number; total: number }> {
  const [totals] = await PrintOrderModel.aggregate<{ count: number; total: number }>([
    { $match: OWING },
    { $group: { _id: null, count: { $sum: 1 }, total: { $sum: { $subtract: ['$total', '$paid'] } } } },
  ]);
  return { count: totals?.count ?? 0, total: totals?.total ?? 0 };
}
