import { model, Schema, type HydratedDocument } from 'mongoose';
import { PRODUCT_TYPES, type ProductType } from '../../shared/constants/catalogue.ts';

interface ProductRecord {
  name: string;
  type: ProductType;
  /** Generated: type prefix + number, e.g. RN1. */
  code: string;
  /** TZS per shirt; the same for every size and colour. */
  price: number;
  /** TZS the shop pays per shirt. */
  cost: number;
  /** Stock at or below this counts as low. */
  lowStockLevel: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<ProductRecord>(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: PRODUCT_TYPES, required: true },
    code: { type: String, required: true, unique: true },
    price: { type: Number, required: true, min: 0 },
    cost: { type: Number, required: true, min: 0 },
    lowStockLevel: { type: Number, required: true, min: 0 },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

// The online shop's "what changed since" feed.
productSchema.index({ updatedAt: 1 });

export type ProductDoc = HydratedDocument<ProductRecord>;
export const ProductModel = model<ProductRecord>('Product', productSchema);

/** The key of the one pricing-settings document. */
export const PRICING_KEY = 'pricing';

/** The shop's fixed fees. One document, found by its key. */
interface PricingSettingsRecord {
  key: typeof PRICING_KEY;
  /** TZS added once to every print order. */
  designFee: number;
  /** TZS added once to a rush print order. */
  rushFee: number;
}

const pricingSettingsSchema = new Schema<PricingSettingsRecord>(
  {
    key: { type: String, enum: [PRICING_KEY], required: true, unique: true },
    designFee: { type: Number, required: true, min: 0 },
    rushFee: { type: Number, required: true, min: 0 },
  },
  { collection: 'pricing_settings', versionKey: false },
);

export const PricingSettingsModel = model<PricingSettingsRecord>('PricingSettings', pricingSettingsSchema);
