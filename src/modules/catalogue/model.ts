import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { PRODUCT_TYPES, type ProductType } from '../../shared/constants/catalogue.ts';

/** A group of products the shop chooses, e.g. Plain or Printed. The online shop files its products the same way. */
interface CategoryRecord {
  name: string;
  /** The name in capitals with spaces tidied: two categories cannot share it. */
  key: string;
  /** Off: no new products go in it; products already in it stay. */
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<CategoryRecord>(
  {
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, unique: true },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

export type CategoryDoc = HydratedDocument<CategoryRecord>;
export const CategoryModel = model<CategoryRecord>('Category', categorySchema);

/** One colour of a product, chosen when the product is made or on its first delivery. */
export interface ProductColourRecord {
  /** As shown, e.g. "Navy blue". */
  name: string;
  /** For matching and the SKU, e.g. "NAVY-BLUE". See colourKey(). */
  key: string;
  /** e.g. #1F2A44. Null for a colour first typed on a delivery (no colour picked yet). */
  hex: string | null;
}

const colourSchema = new Schema<ProductColourRecord>(
  {
    name: { type: String, required: true },
    key: { type: String, required: true },
    hex: { type: String, default: null },
  },
  { _id: false },
);

interface ProductRecord {
  name: string;
  type: ProductType;
  /** Older products, made when a product was only Plain or Printed, are moved into those two at startup. */
  categoryId: Types.ObjectId;
  /** In the order they were added. A delivery of a new colour adds it here. */
  colours: ProductColourRecord[];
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
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    colours: { type: [colourSchema], default: [] },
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
productSchema.index({ categoryId: 1 });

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
