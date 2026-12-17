import mongoose, { isValidObjectId, type ClientSession, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { nextSequence } from '../../lib/counters/counters.ts';
import { notFound } from '../../lib/errors/errors.ts';
import { hasChanges, parseInput } from '../../lib/validation/validation.ts';
import {
  PRINT_SIDES,
  PRINT_SIZES,
  PRODUCT_CODE_PREFIX,
  PRODUCT_TYPES,
} from '../../shared/constants/catalogue.ts';
import { moneySchema } from '../../shared/schemas/money.ts';
import { nameSchema } from '../../shared/schemas/name.ts';
import type { UserDoc } from '../users/model.ts';
import {
  PRICING_KEY,
  PricingSettingsModel,
  PrintPriceModel,
  ProductModel,
  type PrintPriceDoc,
  type ProductDoc,
} from './model.ts';

const lowStockLevelSchema = z.number().int('must be a whole number').min(0, 'cannot be negative');

const listProductsSchema = z.object({
  search: z.string().trim().max(80).nullish(),
  type: z.enum(PRODUCT_TYPES).nullish(),
  includeInactive: z.boolean().nullish(),
});

const createProductSchema = z.object({
  name: nameSchema,
  type: z.enum(PRODUCT_TYPES),
  price: moneySchema,
  cost: moneySchema,
  lowStockLevel: lowStockLevelSchema,
});

const updateProductSchema = z
  .object({
    name: nameSchema.nullish(),
    price: moneySchema.nullish(),
    cost: moneySchema.nullish(),
    lowStockLevel: lowStockLevelSchema.nullish(),
    active: z.boolean().nullish(),
  })
  .refine(hasChanges, 'nothing to update');

const setPrintPriceSchema = z.object({
  printSize: z.enum(PRINT_SIZES),
  sides: z.union(PRINT_SIDES.map((sides) => z.literal(sides)), { error: 'must be 1 or 2' }),
  price: moneySchema,
  cost: moneySchema,
});

const updatePricingSchema = z
  .object({ designFee: moneySchema.nullish(), rushFee: moneySchema.nullish() })
  .refine(hasChanges, 'nothing to update');

/** The one pricing-settings document. */
const PRICING_FILTER = { key: PRICING_KEY } as const;

interface PricingSettings {
  designFee: number;
  rushFee: number;
}

export function listProducts(input: unknown): Promise<ProductDoc[]> {
  const { search, type, includeInactive } = parseInput(listProductsSchema, input);
  const query: QueryFilter<ProductDoc> = {};
  if (!includeInactive) query.active = true;
  if (type) query.type = type;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: pattern }, { code: pattern }];
  }
  return ProductModel.find(query).sort({ name: 1 }).collation({ locale: 'en', strength: 2 }).exec();
}

export async function getProduct(id: string, session?: ClientSession): Promise<ProductDoc> {
  const product = isValidObjectId(id) ? await ProductModel.findById(id).session(session ?? null) : null;
  if (!product) throw notFound('Product');
  return product;
}

export async function createProduct(actor: UserDoc, input: unknown): Promise<ProductDoc> {
  const data = parseInput(createProductSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const code = `${PRODUCT_CODE_PREFIX[data.type]}${await nextSequence(`product:${data.type}`, session)}`;
    const [product] = await ProductModel.create([{ ...data, code }], { session });
    if (!product) throw new Error('Product was not created.');
    await recordAudit(
      {
        actor,
        action: 'PRODUCT_CREATED',
        entityType: 'PRODUCT',
        entityId: product._id,
        changes: auditChanges([
          ['name', null, product.name],
          ['type', null, product.type],
          ['code', null, product.code],
          ['price', null, product.price],
          ['cost', null, product.cost],
          ['lowStockLevel', null, product.lowStockLevel],
        ]),
      },
      session,
    );
    return product;
  });
}

export async function updateProduct(actor: UserDoc, id: string, input: unknown): Promise<ProductDoc> {
  const changes = parseInput(updateProductSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const product = await getProduct(id, session);
    const audited = auditChanges([
      ['name', product.name, changes.name ?? product.name],
      ['price', product.price, changes.price ?? product.price],
      ['cost', product.cost, changes.cost ?? product.cost],
      ['lowStockLevel', product.lowStockLevel, changes.lowStockLevel ?? product.lowStockLevel],
      ['active', product.active, changes.active ?? product.active],
    ]);
    if (audited.length === 0) return product;

    if (changes.name != null) product.name = changes.name;
    if (changes.price != null) product.price = changes.price;
    if (changes.cost != null) product.cost = changes.cost;
    if (changes.lowStockLevel != null) product.lowStockLevel = changes.lowStockLevel;
    if (changes.active != null) product.active = changes.active;
    await product.save({ session });
    await recordAudit(
      { actor, action: 'PRODUCT_UPDATED', entityType: 'PRODUCT', entityId: product._id, changes: audited },
      session,
    );
    return product;
  });
}

export async function listPrintPrices(): Promise<PrintPriceDoc[]> {
  const prices = await PrintPriceModel.find().exec();
  const order = (price: PrintPriceDoc) => PRINT_SIZES.indexOf(price.printSize) * 10 + price.sides;
  return prices.sort((a, b) => order(a) - order(b));
}

export async function setPrintPrice(actor: UserDoc, input: unknown): Promise<PrintPriceDoc> {
  const { printSize, sides, price, cost } = parseInput(setPrintPriceSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const before = await PrintPriceModel.findOne({ printSize, sides }).session(session);
    // Two first-time sets at once conflict inside their transactions, and the retried one updates.
    const saved = await PrintPriceModel.findOneAndUpdate(
      { printSize, sides },
      { $set: { price, cost } },
      { upsert: true, returnDocument: 'after', session },
    );
    if (!saved) throw new Error('Print price was not saved.');
    const audited = auditChanges([
      ['price', before?.price, price],
      ['cost', before?.cost, cost],
    ]);
    if (audited.length > 0) {
      await recordAudit(
        {
          actor,
          action: 'PRINT_PRICE_SET',
          entityType: 'PRINT_PRICE',
          entityId: saved._id,
          changes: audited,
          reason: `${printSize}, ${sides} side${sides === 1 ? '' : 's'}`,
        },
        session,
      );
    }
    return saved;
  });
}

export async function getPricingSettings(): Promise<PricingSettings> {
  const settings = await PricingSettingsModel.findOne(PRICING_FILTER);
  return { designFee: settings?.designFee ?? 0, rushFee: settings?.rushFee ?? 0 };
}

export async function updatePricingSettings(actor: UserDoc, input: unknown): Promise<PricingSettings> {
  const changes = parseInput(updatePricingSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const before = await PricingSettingsModel.findOne(PRICING_FILTER).session(session);
    const designFee = changes.designFee ?? before?.designFee ?? 0;
    const rushFee = changes.rushFee ?? before?.rushFee ?? 0;
    const audited = auditChanges([
      ['designFee', before?.designFee ?? 0, designFee],
      ['rushFee', before?.rushFee ?? 0, rushFee],
    ]);
    if (audited.length === 0) return { designFee, rushFee };

    const saved = await PricingSettingsModel.findOneAndUpdate(
      PRICING_FILTER,
      { $set: { designFee, rushFee } },
      { upsert: true, returnDocument: 'after', session },
    );
    if (!saved) throw new Error('Pricing settings were not saved.');
    await recordAudit(
      { actor, action: 'PRICING_UPDATED', entityType: 'PRICING', entityId: saved._id, changes: audited },
      session,
    );
    return { designFee, rushFee };
  });
}

/** Makes a search typed by a user safe to use inside a regular expression. */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
