import mongoose, { isValidObjectId, type ClientSession, type QueryFilter, type Types } from 'mongoose';
import { z } from 'zod';
import { auditChanges, recordAudit } from '../../lib/audit/audit.ts';
import { findByIdOrThrow } from '../../lib/db/find.ts';
import { appError, ErrorCode, notFound } from '../../lib/errors/errors.ts';
import { findPage, pageArgs, type Page } from '../../lib/pagination/pagination.ts';
import { searchPattern, searchSchema } from '../../lib/search/search.ts';
import { noteSchema } from '../../shared/schemas/note.ts';
import { fieldError, forItem, parseInput } from '../../lib/validation/validation.ts';
import { MAX_PRODUCT_COLOURS, SIZES, type Size } from '../../shared/constants/catalogue.ts';
import { ADJUST_REASONS, MAX_STOCK_QUANTITY, STOCK_REASONS, type StockReason } from '../../shared/constants/stock.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import { distinct, quantitySchema } from '../../shared/schemas/quantity.ts';
import { ProductModel, type ProductColourRecord, type ProductDoc } from '../catalogue/model.ts';
import { getProduct } from '../catalogue/service.ts';
import type { UserDoc } from '../users/model.ts';
import { StockMovementModel, VariantModel, type StockMovementDoc, type VariantDoc } from './model.ts';
import { colourNameSchema, hexSchema } from '../../shared/schemas/colour.ts';
import { buildSku, colourKey } from './sku.ts';

/** How a variant is named in NOT_FOUND errors. */
const STOCK_ITEM = 'Stock item';

/** Which counter each reason moves, and which way. ADJUST goes either way, so its sign comes from the caller. */
const EFFECTS: Record<StockReason, { counter: 'onHand' | 'reserved'; direction: 1 | -1 | null }> = {
  RECEIVE: { counter: 'onHand', direction: 1 },
  RETURN: { counter: 'onHand', direction: 1 },
  SALE: { counter: 'onHand', direction: -1 },
  SPOILAGE: { counter: 'onHand', direction: -1 },
  ADJUST: { counter: 'onHand', direction: null },
  RESERVE: { counter: 'reserved', direction: 1 },
  RELEASE: { counter: 'reserved', direction: -1 },
  ONLINE_HOLD: { counter: 'reserved', direction: 1 },
  ONLINE_RELEASE: { counter: 'reserved', direction: -1 },
  ONLINE_SALE: { counter: 'onHand', direction: -1 },
  ONLINE_RETURN: { counter: 'onHand', direction: 1 },
};

/** Who changed stock: a POS account, or the online shop (no account, so no id). */
export interface StockActor {
  _id: Types.ObjectId | null;
  name: string;
}

/** The online shop, as it appears in the stock history. */
export const ONLINE_SHOP_ACTOR: StockActor = { _id: null, name: 'Online shop' };

export interface StockMovementInput {
  variantId: string;
  reason: StockReason;
  /** How many shirts: always positive, except ADJUST, where the sign says up or down. */
  quantity: number;
  actor: StockActor;
  note?: string | null;
}

/**
 * The only way stock ever changes. Runs inside the caller's transaction and writes the movement
 * with it. The change is one guarded atomic update, so stock never goes below zero and never
 * below what is reserved, even when two requests race: the loser gets INSUFFICIENT_STOCK.
 */
export async function applyStockMovement(session: ClientSession, input: StockMovementInput): Promise<VariantDoc> {
  const { counter, direction } = EFFECTS[input.reason];
  if (!Number.isSafeInteger(input.quantity) || input.quantity === 0 || (direction !== null && input.quantity < 0)) {
    throw new Error(`Invalid stock quantity ${input.quantity} for ${input.reason}.`);
  }
  // A malformed id would make the update throw a cast error instead of NOT_FOUND.
  if (!isValidObjectId(input.variantId)) throw notFound(STOCK_ITEM);
  const change = direction === null ? input.quantity : direction * input.quantity;

  const filter: QueryFilter<VariantDoc> = { _id: input.variantId };
  // Taking shirts off the shelf, or holding them for an order, needs that many unreserved.
  if ((counter === 'onHand' && change < 0) || (counter === 'reserved' && change > 0)) {
    filter.$expr = { $gte: [{ $subtract: ['$onHand', '$reserved'] }, Math.abs(change)] };
  }
  // Freeing a hold needs that many held.
  if (counter === 'reserved' && change < 0) filter.reserved = { $gte: -change };

  const variant = await VariantModel.findOneAndUpdate(
    filter,
    // stockVersion: the online shop's way to tell newer numbers from older ones.
    { $inc: { [counter]: change, stockVersion: 1 } },
    { returnDocument: 'after', session },
  );
  if (!variant) throw await refusal(session, input.variantId, input.reason, Math.abs(change));

  await StockMovementModel.create(
    [
      {
        variantId: variant._id,
        productId: variant.productId,
        sku: variant.sku,
        reason: input.reason,
        quantity: change,
        onHandAfter: variant.onHand,
        reservedAfter: variant.reserved,
        note: input.note ?? null,
        actorId: input.actor._id,
        actorName: input.actor.name,
      },
    ],
    { session },
  );
  return variant;
}

/** Why a guarded update matched nothing: throws NOT_FOUND for no such variant, else returns the INSUFFICIENT_STOCK error. */
async function refusal(session: ClientSession, variantId: string, reason: StockReason, wanted: number) {
  const variant = await findByIdOrThrow(VariantModel, variantId, STOCK_ITEM, session);
  const available = variant.onHand - variant.reserved;
  const message =
    reason === 'RELEASE' || reason === 'ONLINE_RELEASE'
      ? `Only ${variant.reserved} of ${variant.sku} are reserved, so ${wanted} cannot be released.`
      : `Only ${available} of ${variant.sku} available, so ${wanted} cannot be taken.`;
  return appError(ErrorCode.INSUFFICIENT_STOCK, message, {
    extensions: { sku: variant.sku, available, reserved: variant.reserved },
  });
}


/** One colour of a delivery, in any sizes. */
const receivedColourSchema = z.object({
  colour: colourNameSchema,
  /** Only for a colour the product does not have yet. */
  hex: hexSchema.nullish(),
  quantities: z
    .array(z.object({ size: z.enum(SIZES), quantity: quantitySchema }))
    .min(1, 'add at least one size')
    .refine(distinct('size'), 'list each size only once'),
});

const receiveStockSchema = receivedColourSchema.extend({
  productId: objectIdSchema,
  note: noteSchema.nullish(),
});

const receiveDeliverySchema = z.object({
  productId: objectIdSchema,
  colours: z
    .array(receivedColourSchema)
    .min(1, 'add at least one colour')
    .max(MAX_PRODUCT_COLOURS, `at most ${MAX_PRODUCT_COLOURS} colours`)
    .refine(
      (colours) => new Set(colours.map((c) => colourKey(c.colour))).size === colours.length,
      'list each colour only once',
    ),
  note: noteSchema.nullish(),
});

type ReceivedColour = z.output<typeof receivedColourSchema>;

/** At most this many products in one imported stock list. */
export const MAX_IMPORT_DELIVERIES = 200;

const receiveDeliveriesSchema = z.object({
  deliveries: z
    .array(receiveDeliverySchema.omit({ note: true }))
    .min(1, 'the list has no stock')
    .max(MAX_IMPORT_DELIVERIES, `at most ${MAX_IMPORT_DELIVERIES} products at a time`)
    .superRefine((deliveries, ctx) => {
      const seen = new Set<string>();
      deliveries.forEach(({ productId }, index) => {
        if (seen.has(productId)) ctx.addIssue({ code: 'custom', path: [index, 'productId'], message: 'is in the list twice' });
        seen.add(productId);
      });
    }),
  note: noteSchema.nullish(),
});

const adjustStockSchema = z
  .object({
    variantId: objectIdSchema,
    reason: z.enum(ADJUST_REASONS),
    quantity: z
      .number()
      .int('must be a whole number')
      .min(-MAX_STOCK_QUANTITY, `must be at least -${MAX_STOCK_QUANTITY}`)
      .max(MAX_STOCK_QUANTITY, `must be at most ${MAX_STOCK_QUANTITY}`)
      .refine((quantity) => quantity !== 0, 'cannot be 0'),
    note: noteSchema.min(3, 'say why, in at least 3 characters'),
    expectedOnHand: z.number().int().min(0).nullish(),
  })
  .refine((input) => input.reason !== 'SPOILAGE' || input.quantity > 0, {
    path: ['quantity'],
    message: 'is the number of spoiled shirts, so it must be positive',
  });

/** Adds a colour first met on a delivery to its product, so the colour lists (and the online shop) show it. */
async function addProductColour(
  session: ClientSession,
  product: ProductDoc,
  colour: ProductColourRecord,
): Promise<void> {
  if (product.colours.length >= MAX_PRODUCT_COLOURS) {
    throw fieldError('colour', `This product already has ${MAX_PRODUCT_COLOURS} colours. Pick one of them.`);
  }
  // Only if no one added it meanwhile: the transaction's write conflict covers the rest.
  await ProductModel.updateOne(
    { _id: product._id, 'colours.key': { $ne: colour.key } },
    { $push: { colours: colour } },
    { session },
  );
}

/**
 * A delivery of one colour of one product, in several sizes. Variants (and their SKUs) are created
 * on the first delivery of that size and colour. One audit entry covers the whole delivery.
 */
export async function receiveStock(actor: UserDoc, input: unknown): Promise<VariantDoc[]> {
  const { productId, colour, hex, quantities, note } = parseInput(receiveStockSchema, input);
  return receive(actor, productId, [{ colour, hex, quantities }], note);
}

/**
 * A delivery of one product in several colours and sizes, all or nothing (one transaction). New colours are
 * added to the product; variants are created on their first delivery. One audit entry covers the delivery.
 */
export async function receiveDelivery(actor: UserDoc, input: unknown): Promise<VariantDoc[]> {
  const { productId, colours, note } = parseInput(receiveDeliverySchema, input);
  return receive(actor, productId, colours, note);
}

/**
 * A stock list (e.g. from Excel): deliveries of several products, all or nothing in one transaction, each saved as
 * its own delivery (one audit entry per product). A refused one names its place: "deliveries.2.colours.0.colour".
 */
export async function receiveDeliveries(actor: UserDoc, input: unknown): Promise<VariantDoc[]> {
  const { deliveries, note } = parseInput(receiveDeliveriesSchema, input);
  return mongoose.connection.transaction(async (session) => {
    const received: VariantDoc[] = [];
    for (const [index, { productId, colours }] of deliveries.entries()) {
      received.push(
        ...(await forItem(`deliveries.${index}`, () => receiveInSession(session, actor, productId, colours, note))),
      );
    }
    return received;
  });
}

function receive(
  actor: UserDoc,
  productId: string,
  colours: readonly ReceivedColour[],
  note: string | null | undefined,
): Promise<VariantDoc[]> {
  return mongoose.connection.transaction((session) => receiveInSession(session, actor, productId, colours, note));
}

async function receiveInSession(
  session: ClientSession,
  actor: UserDoc,
  productId: string,
  colours: readonly ReceivedColour[],
  note: string | null | undefined,
): Promise<VariantDoc[]> {
  const received: VariantDoc[] = [];
  const changes: [string, number, number][] = [];
  let product = await getProduct(productId, session);
  if (!product.active) {
    throw fieldError('productId', 'This product is inactive. Reactivate it before receiving stock.');
  }
  for (const colour of colours) {
    await receiveColour(session, actor, product, colour, note, received, changes);
    // A colour added just now counts towards the product's limit for the next one.
    product = await getProduct(productId, session);
  }

  await recordAudit(
    {
      actor,
      action: 'STOCK_RECEIVED',
      entityType: 'PRODUCT',
      entityId: product._id,
      changes: auditChanges(changes),
      ...(note ? { reason: note } : {}),
    },
    session,
  );
  return received;
}

/** One colour of a delivery, inside the delivery's transaction. */
async function receiveColour(
  session: ClientSession,
  actor: UserDoc,
  product: ProductDoc,
  { colour, hex, quantities }: ReceivedColour,
  note: string | null | undefined,
  received: VariantDoc[],
  changes: [string, number, number][],
): Promise<void> {
  const key = colourKey(colour);
  // A colour keeps the spelling it was first given, whatever is typed later.
  const listed = product.colours.find((c) => c.key === key);
  const known = listed
    ? null
    : await VariantModel.findOne({ productId: product._id, colourKey: key }).session(session);
  const shownColour = listed?.name ?? known?.colour ?? colour;
  if (!listed) await addProductColour(session, product, { name: shownColour, key, hex: hex ?? null });

  for (const { size, quantity } of sortBySize(quantities)) {
    const variant = await VariantModel.findOneAndUpdate(
      { productId: product._id, colourKey: key, size },
      { $setOnInsert: { colour: shownColour, sku: buildSku(product.code, key, size), onHand: 0, reserved: 0 } },
      { upsert: true, returnDocument: 'after', session },
    );
    if (!variant) throw new Error('Variant was not saved.');
    const after = await applyStockMovement(session, {
      variantId: variant.id,
      reason: 'RECEIVE',
      quantity,
      actor,
      note: note || null,
    });
    changes.push([after.sku, variant.onHand, after.onHand]);
    received.push(after);
  }
}

/** A count correction (ADJUST, up or down) or spoiled shirts written off (SPOILAGE). A note is required. */
export async function adjustStock(actor: UserDoc, input: unknown): Promise<VariantDoc> {
  const { variantId, reason, quantity, note, expectedOnHand } = parseInput(adjustStockSchema, input);

  return mongoose.connection.transaction(async (session) => {
    const before = await findByIdOrThrow(VariantModel, variantId, STOCK_ITEM, session);
    // A count is worked out from the figure on screen; if a sale or delivery changed it meanwhile, the change sent
    // would be wrong. Read and write share the transaction, so a sale landing in between makes this retry and fail here.
    if (expectedOnHand != null && before.onHand !== expectedOnHand) {
      throw appError(
        ErrorCode.BAD_USER_INPUT,
        `${before.sku} changed to ${before.onHand} on hand while you were counting. Check the shelf against the new figure and save again.`,
      );
    }
    const after = await applyStockMovement(session, { variantId, reason, quantity, actor, note });
    await recordAudit(
      {
        actor,
        action: reason === 'SPOILAGE' ? 'STOCK_SPOILED' : 'STOCK_ADJUSTED',
        entityType: 'VARIANT',
        entityId: after._id,
        changes: auditChanges([[after.sku, before.onHand, after.onHand]]),
        reason: note,
      },
      session,
    );
    return after;
  });
}

const listStockSchema = z.object({
  productId: objectIdSchema.nullish(),
  search: searchSchema,
});

/** Stock per variant, by product code, then colour, then size. `search` matches the SKU or colour. */
export async function listStock(input: unknown): Promise<VariantDoc[]> {
  const { productId, search } = parseInput(listStockSchema, input);
  const query: QueryFilter<VariantDoc> = {};
  if (productId) query.productId = productId;
  if (search) {
    const pattern = searchPattern(search);
    query.$or = [{ sku: pattern }, { colour: pattern }];
  }
  return sortVariants(await VariantModel.find(query).exec());
}

/** Variants of active products whose unreserved stock is at or below the product's low-stock level, emptiest first. */
export async function listLowStock(): Promise<VariantDoc[]> {
  const products = await ProductModel.find({ active: true }, { lowStockLevel: 1 }).exec();
  const levels = new Map(products.map((product) => [product.id, product.lowStockLevel]));
  const variants = await VariantModel.find({ productId: { $in: [...levels.keys()] } }).exec();
  return sortVariants(
    variants.filter((variant) => available(variant) <= (levels.get(variant.productId.toString()) ?? 0)),
  ).sort((a, b) => available(a) - available(b));
}

const stockMovementsSchema = z.object({
  filter: z
    .object({
      variantId: objectIdSchema.nullish(),
      productId: objectIdSchema.nullish(),
      reason: z.enum(STOCK_REASONS).nullish(),
    })
    .nullish(),
  ...pageArgs,
});

export async function listStockMovements(input: unknown): Promise<Page<StockMovementDoc>> {
  const { filter, first, offset } = parseInput(stockMovementsSchema, input);
  const query: QueryFilter<StockMovementDoc> = {};
  if (filter?.variantId) query.variantId = filter.variantId;
  if (filter?.productId) query.productId = filter.productId;
  if (filter?.reason) query.reason = filter.reason;
  return findPage(StockMovementModel, query, { first, offset });
}

/** Shirts that can still be sold or reserved. */
export function available(variant: VariantDoc): number {
  return variant.onHand - variant.reserved;
}

function sortBySize<T extends { size: Size }>(lines: T[]): T[] {
  return [...lines].sort((a, b) => SIZES.indexOf(a.size) - SIZES.indexOf(b.size));
}

const codeOrder = new Intl.Collator('en', { numeric: true });

/** RN1 before RN2 before RN10, then colour, then S to XXXL. */
function sortVariants(variants: VariantDoc[]): VariantDoc[] {
  const code = (variant: VariantDoc) => variant.sku.slice(0, variant.sku.indexOf('-'));
  return [...variants].sort(
    (a, b) =>
      codeOrder.compare(code(a), code(b)) ||
      a.colourKey.localeCompare(b.colourKey) ||
      SIZES.indexOf(a.size) - SIZES.indexOf(b.size),
  );
}
