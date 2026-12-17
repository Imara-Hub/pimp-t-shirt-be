import { model, Schema, type HydratedDocument } from 'mongoose';
import { PRINT_SIDES, PRINT_SIZES, PRODUCT_TYPES, type PrintSize, type ProductType } from '../../shared/constants/catalogue.ts';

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

export type ProductDoc = HydratedDocument<ProductRecord>;
export const ProductModel = model<ProductRecord>('Product', productSchema);

interface PrintPriceRecord {
  printSize: PrintSize;
  sides: (typeof PRINT_SIDES)[number];
  /** TZS charged per shirt for this print. */
  price: number;
  /** TZS this print costs the shop (film, powder, ink). */
  cost: number;
  updatedAt: Date;
}

const printPriceSchema = new Schema<PrintPriceRecord>(
  {
    printSize: { type: String, enum: PRINT_SIZES, required: true },
    sides: { type: Number, enum: PRINT_SIDES, required: true },
    price: { type: Number, required: true, min: 0 },
    cost: { type: Number, required: true, min: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);
printPriceSchema.index({ printSize: 1, sides: 1 }, { unique: true });

export type PrintPriceDoc = HydratedDocument<PrintPriceRecord>;
export const PrintPriceModel = model<PrintPriceRecord>('PrintPrice', printPriceSchema);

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
