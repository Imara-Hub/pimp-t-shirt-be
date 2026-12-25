import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { SIZES, type Size } from '../../shared/constants/catalogue.ts';
import { STOCK_REASONS, type StockReason } from '../../shared/constants/stock.ts';

/** One size and colour of a product, and how many are in the shop. Created on its first delivery. */
interface VariantRecord {
  productId: Types.ObjectId;
  /** As first typed, e.g. "Navy blue". */
  colour: string;
  /** For matching and the SKU, e.g. "NAVY-BLUE". See colourKey(). */
  colourKey: string;
  size: Size;
  /** Product code, colour key and size, e.g. RN1-NAVY-BLUE-M. */
  sku: string;
  /** Shirts physically in the shop. */
  onHand: number;
  /** Of those, how many are held for print orders. Never more than onHand. */
  reserved: number;
  /**
   * Goes up by one with every stock change (applyStockMovement), so the online shop keeps only the newest numbers
   * when answers reach it out of order. 0 before the first change.
   */
  stockVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const variantSchema = new Schema<VariantRecord>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    colour: { type: String, required: true },
    colourKey: { type: String, required: true },
    size: { type: String, enum: SIZES, required: true },
    sku: { type: String, required: true, unique: true },
    onHand: { type: Number, required: true, min: 0 },
    reserved: { type: Number, required: true, min: 0 },
    stockVersion: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

variantSchema.index({ productId: 1, colourKey: 1, size: 1 }, { unique: true });
// The online shop's "what changed since" feed.
variantSchema.index({ updatedAt: 1 });

export type VariantDoc = HydratedDocument<VariantRecord>;
export const VariantModel = model<VariantRecord>('Variant', variantSchema);

/** One change to one variant's stock. Append-only, written only by applyStockMovement(). */
interface StockMovementRecord {
  variantId: Types.ObjectId;
  /** Copied from the variant, to filter a product's history without a join. */
  productId: Types.ObjectId;
  sku: string;
  reason: StockReason;
  /** Signed change: to onHand, or to reserved for RESERVE and RELEASE. */
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  note: string | null;
  /** Null when the online shop made the change (it is not a POS account). */
  actorId: Types.ObjectId | null;
  /** Snapshot, so the row still reads correctly after the user is renamed. */
  actorName: string;
  createdAt: Date;
}

const stockMovementSchema = new Schema<StockMovementRecord>(
  {
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    reason: { type: String, enum: STOCK_REASONS, required: true },
    quantity: { type: Number, required: true },
    onHandAfter: { type: Number, required: true },
    reservedAfter: { type: Number, required: true },
    note: { type: String, default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Newest-first lists use _id; these serve the filters.
stockMovementSchema.index({ variantId: 1, _id: -1 });
stockMovementSchema.index({ productId: 1, _id: -1 });
stockMovementSchema.index({ reason: 1, _id: -1 });

export type StockMovementDoc = HydratedDocument<StockMovementRecord>;
export const StockMovementModel = model<StockMovementRecord>('StockMovement', stockMovementSchema);
