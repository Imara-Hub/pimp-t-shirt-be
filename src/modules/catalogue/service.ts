import mongoose, { type ClientSession, type QueryFilter } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { nextSequence } from '../../lib/counters/counters.ts';
import { findByIdOrThrow } from '../../lib/db/find.ts';
import { searchPattern, searchSchema } from '../../lib/search/search.ts';
import { fieldError, forItem, hasChanges, parseInput } from '../../lib/validation/validation.ts';
import { PRODUCT_CODE_PREFIX, PRODUCT_TYPES } from '../../shared/constants/catalogue.ts';
import { productColoursSchema } from '../../shared/schemas/colour.ts';
import { VariantModel } from '../stock/model.ts';
import { colourKey } from '../stock/sku.ts';
import { moneySchema } from '../../shared/schemas/money.ts';
import { nameSchema } from '../../shared/schemas/name.ts';
import type { UserDoc } from '../users/model.ts';
import { categoryForProduct } from './categories.ts';
import {
  CategoryModel,
  PRICING_KEY,
  PricingSettingsModel,
  ProductModel,
  type ProductColourRecord,
  type ProductDoc,
} from './model.ts';

const lowStockLevelSchema = z.number().int('must be a whole number').min(0, 'cannot be negative');

const listProductsSchema = z.object({
  search: searchSchema,
  type: z.enum(PRODUCT_TYPES).nullish(),
  categoryId: z.string().nullish(),
  includeInactive: z.boolean().nullish(),
});

const createProductSchema = z.object({
  name: nameSchema,
  type: z.enum(PRODUCT_TYPES),
  categoryId: z.string(),
  colours: productColoursSchema,
  price: moneySchema,
  cost: moneySchema,
  lowStockLevel: lowStockLevelSchema,
});

const updateProductSchema = z
  .object({
    name: nameSchema.nullish(),
    categoryId: z.string().nullish(),
    /** The whole list: colours left out are removed (only if never stocked). */
    colours: productColoursSchema.nullish(),
    price: moneySchema.nullish(),
    cost: moneySchema.nullish(),
    lowStockLevel: lowStockLevelSchema.nullish(),
    active: z.boolean().nullish(),
  })
  .refine(hasChanges, 'nothing to update');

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
  const { search, type, categoryId, includeInactive } = parseInput(listProductsSchema, input);
  const query: QueryFilter<ProductDoc> = {};
  if (!includeInactive) query.active = true;
  if (type) query.type = type;
  if (categoryId) {
    if (!mongoose.isValidObjectId(categoryId)) return Promise.resolve([]);
    query.categoryId = categoryId;
  }
  if (search) {
    const pattern = searchPattern(search);
    query.$or = [{ name: pattern }, { code: pattern }];
  }
  return ProductModel.find(query).sort({ name: 1 }).collation({ locale: 'en', strength: 2 }).exec();
}

export function getProduct(id: string, session?: ClientSession): Promise<ProductDoc> {
  return findByIdOrThrow(ProductModel, id, 'Product', session);
}

/** At most this many products in one imported list. */
export const MAX_IMPORT_PRODUCTS = 500;

/** How a product name is compared for an import: case, spaces and accents do not count. */
export function productNameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const importProductsSchema = z.object({
  products: z
    .array(createProductSchema)
    .min(1, 'the list has no products')
    .max(MAX_IMPORT_PRODUCTS, `at most ${MAX_IMPORT_PRODUCTS} products at a time`)
    .superRefine((products, ctx) => {
      const seen = new Set<string>();
      products.forEach((product, index) => {
        const key = productNameKey(product.name);
        if (seen.has(key)) ctx.addIssue({ code: 'custom', path: [index, 'name'], message: 'is in the list twice' });
        seen.add(key);
      });
    }),
});

export interface ProductImport {
  created: ProductDoc[];
  /** Names already in the POS: left as they are. */
  skipped: string[];
}

/**
 * A list of products (e.g. from Excel), all or nothing in one transaction. A name already in the POS (case and
 * spaces aside) is skipped and reported, never changed. A refused row names its place: "products.3.categoryId".
 */
export async function importProducts(actor: UserDoc, input: unknown): Promise<ProductImport> {
  const { products } = parseInput(importProductsSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const existing = await ProductModel.find({}, { name: 1 }).session(session).lean();
    const taken = new Set(existing.map((product) => productNameKey(product.name)));
    const result: ProductImport = { created: [], skipped: [] };
    for (const [index, data] of products.entries()) {
      if (taken.has(productNameKey(data.name))) {
        result.skipped.push(data.name);
        continue;
      }
      result.created.push(await forItem(`products.${index}`, () => insertProduct(session, actor, data)));
    }
    return result;
  });
}

export async function createProduct(actor: UserDoc, input: unknown): Promise<ProductDoc> {
  const data = parseInput(createProductSchema, input);
  return mongoose.connection.transaction((session) => insertProduct(session, actor, data));
}

/** A new product with its code, audited, inside the caller's transaction. */
async function insertProduct(
  session: ClientSession,
  actor: UserDoc,
  data: z.output<typeof createProductSchema>,
): Promise<ProductDoc> {
  const code = `${PRODUCT_CODE_PREFIX[data.type]}${await nextSequence(`product:${data.type}`, session)}`;
  const categoryId = await categoryForProduct(data.categoryId, session);
  const colours = data.colours.map((c) => ({ name: c.name, key: colourKey(c.name), hex: c.hex }));
  const [product] = await ProductModel.create([{ ...data, categoryId, colours, code }], { session });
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
        ['category', null, await categoryName(product.categoryId, session)],
        ['colours', null, showColours(product.colours)],
        ['code', null, product.code],
        ['price', null, product.price],
        ['cost', null, product.cost],
        ['lowStockLevel', null, product.lowStockLevel],
      ]),
    },
    session,
  );
  return product;
}

export async function updateProduct(actor: UserDoc, id: string, input: unknown): Promise<ProductDoc> {
  const changes = parseInput(updateProductSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const product = await getProduct(id, session);
    const colours = changes.colours
      ? await nextColours(session, product, changes.colours)
      : product.colours;
    const moving = changes.categoryId != null && changes.categoryId !== String(product.categoryId);
    const categoryId = moving ? await categoryForProduct(changes.categoryId!, session) : product.categoryId;
    const categoryBefore = await categoryName(product.categoryId, session);
    const categoryAfter = moving ? await categoryName(categoryId, session) : categoryBefore;
    const audited = auditChanges([
      ['name', product.name, changes.name ?? product.name],
      ['category', categoryBefore, categoryAfter],
      ['colours', showColours(product.colours), showColours(colours)],
      ['price', product.price, changes.price ?? product.price],
      ['cost', product.cost, changes.cost ?? product.cost],
      ['lowStockLevel', product.lowStockLevel, changes.lowStockLevel ?? product.lowStockLevel],
      ['active', product.active, changes.active ?? product.active],
    ]);
    if (audited.length === 0) return product;

    if (changes.name != null) product.name = changes.name;
    if (moving) product.categoryId = categoryId;
    if (changes.colours) {
      product.colours = colours;
      // Stock rows show the colour's name too: keep them the same (only the spelling can change).
      for (const c of colours) {
        await VariantModel.updateMany(
          { productId: product._id, colourKey: c.key, colour: { $ne: c.name } },
          { $set: { colour: c.name } },
          { session },
        );
      }
    }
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

/** A category's name for the audit log. */
async function categoryName(id: mongoose.Types.ObjectId, session: ClientSession): Promise<string | null> {
  return (await CategoryModel.findById(id).session(session))?.name ?? null;
}

/** How a colour list reads in the audit log: "Black #000000, Navy blue #1F2A44". */
function showColours(colours: readonly ProductColourRecord[]): string {
  return colours.map((c) => (c.hex ? `${c.name} ${c.hex}` : c.name)).join(', ');
}

/**
 * The product's colours after an edit that sends the whole list. A colour is the same colour when its
 * key matches, so its SKUs never change; a colour that has stock rows cannot be left out.
 */
async function nextColours(
  session: ClientSession,
  product: ProductDoc,
  wanted: readonly { name: string; hex: string }[],
): Promise<ProductColourRecord[]> {
  const next = wanted.map((c) => ({ name: c.name, key: colourKey(c.name), hex: c.hex }));
  const keep = new Set(next.map((c) => c.key));
  const stocked: string[] = await VariantModel.distinct('colourKey', { productId: product._id }).session(session);
  const known = new Map(product.colours.map((c) => [c.key, c.name]));
  const missing = stocked.filter((key) => !keep.has(key));
  if (missing.length > 0) {
    const names = missing.map((key) => known.get(key) ?? key).join(', ');
    throw fieldError('colours', `${names} has stock records, so it cannot be removed.`);
  }
  return next;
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

/**
 * Products made before colours were kept on the product: adds each colour they have stock rows for, without a
 * picked colour (hex null). Safe to run any number of times and on several servers. Returns how many were added.
 */
export async function addStockedColours(): Promise<number> {
  const stocked = await VariantModel.aggregate<{ _id: { productId: mongoose.Types.ObjectId; key: string }; name: string }>([
    { $sort: { createdAt: 1 } },
    { $group: { _id: { productId: '$productId', key: '$colourKey' }, name: { $first: '$colour' } } },
  ]);
  let added = 0;
  for (const { _id, name } of stocked) {
    const result = await ProductModel.updateOne(
      { _id: _id.productId, 'colours.key': { $ne: _id.key } },
      { $push: { colours: { name, key: _id.key, hex: null } } },
      { timestamps: false },
    );
    added += result.modifiedCount;
  }
  return added;
}
