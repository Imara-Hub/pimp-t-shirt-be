import mongoose from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, testCategoryId, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import type { StockReason } from '../../../shared/constants/stock.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { StockMovementModel, VariantModel } from '../model.ts';
import { applyStockMovement } from '../service.ts';

interface VariantView {
  id: string;
  colour: string;
  size: string;
  sku: string;
  onHand: number;
  reserved: number;
  available: number;
  low: boolean;
  product: { code: string };
}

const VARIANT_FIELDS = 'id colour size sku onHand reserved available low product { code }';
const CREATE_PRODUCT = /* GraphQL */ `
  mutation ($input: CreateProductInput!) { createProduct(input: $input) { id code } }
`;
const UPDATE_PRODUCT = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateProductInput!) { updateProduct(id: $id, input: $input) { id } }
`;
const RECEIVE = /* GraphQL */ `
  mutation ($input: ReceiveStockInput!) { receiveStock(input: $input) { ${VARIANT_FIELDS} } }
`;
const RECEIVE_DELIVERY = /* GraphQL */ `
  mutation ($input: ReceiveDeliveryInput!) { receiveDelivery(input: $input) { ${VARIANT_FIELDS} } }
`;
const RECEIVE_DELIVERIES = /* GraphQL */ `
  mutation ($input: ReceiveDeliveriesInput!) { receiveDeliveries(input: $input) { ${VARIANT_FIELDS} } }
`;
const PRODUCT_COLOURS = /* GraphQL */ `
  query ($id: ID!) { product(id: $id) { colours { name hex } } }
`;
const ADJUST = /* GraphQL */ `
  mutation ($input: AdjustStockInput!) { adjustStock(input: $input) { ${VARIANT_FIELDS} } }
`;
const STOCK = /* GraphQL */ `
  query ($productId: ID, $search: String) { stock(productId: $productId, search: $search) { ${VARIANT_FIELDS} } }
`;
const LOW_STOCK = /* GraphQL */ `
  query { lowStock { ${VARIANT_FIELDS} } }
`;
const MOVEMENTS = /* GraphQL */ `
  query ($filter: StockMovementFilter, $first: Int, $offset: Int) {
    stockMovements(filter: $filter, first: $first, offset: $offset) {
      items { sku reason quantity onHandAfter reservedAfter note actorName variant { sku } }
      total
    }
  }
`;

const unknownId = '0123456789abcdef01234567';

useTestDb();

let manager: TestUser;
let productId: string;

beforeEach(async () => {
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  productId = await createProduct('Classic round neck', 10);
});

function asManager<TData = Record<string, unknown>>(query: string, variables?: Record<string, unknown>) {
  return execute<TData>(query, { token: manager.token, variables });
}

async function createProduct(name: string, lowStockLevel: number): Promise<string> {
  const input = { name, type: 'ROUND_NECK', categoryId: await testCategoryId(), colours: [{ name: 'Black', hex: '#111111' }], price: 15_000, cost: 8_000, lowStockLevel };
  const result = await asManager<{ createProduct: { id: string } }>(CREATE_PRODUCT, { input });
  const id = result.data?.createProduct.id;
  if (!id) throw new Error('No product returned.');
  return id;
}

async function receive(input: Record<string, unknown>): Promise<VariantView[]> {
  const result = await asManager<{ receiveStock: VariantView[] }>(RECEIVE, { input: { productId, ...input } });
  expect(result.errors).toBeUndefined();
  return result.data?.receiveStock ?? [];
}

/** Receives `onHand` shirts of one size and colour and returns that variant. */
async function stockOf(onHand: number, colour = 'Black', size = 'M'): Promise<VariantView> {
  const [variant] = await receive({ colour, quantities: [{ size, quantity: onHand }] });
  if (!variant) throw new Error('No variant returned.');
  return variant;
}

function adjust(input: Record<string, unknown>) {
  return asManager<{ adjustStock: VariantView }>(ADJUST, { input });
}

function move(variantId: string, reason: StockReason, quantity: number) {
  return mongoose.connection.transaction((session) =>
    applyStockMovement(session, { variantId, reason, quantity, actor: manager.user }),
  );
}

describe('receiveStock', () => {
  it('creates each size and colour on its first delivery, with a generated SKU', async () => {
    const variants = await receive({
      colour: '  Navy   blue ',
      quantities: [
        { size: 'XL', quantity: 5 },
        { size: 'M', quantity: 20 },
      ],
    });

    expect(variants).toMatchObject([
      { colour: 'Navy blue', size: 'M', sku: 'RN1-NAVY-BLUE-M', onHand: 20, reserved: 0, available: 20 },
      { colour: 'Navy blue', size: 'XL', sku: 'RN1-NAVY-BLUE-XL', onHand: 5, product: { code: 'RN1' } },
    ]);
  });

  it('adds to the same variant however the colour is typed, keeping its first spelling', async () => {
    await receive({ colour: 'Navy blue', quantities: [{ size: 'M', quantity: 20 }] });
    const [again, newSize] = await receive({
      colour: 'NAVY-BLUE',
      quantities: [
        { size: 'M', quantity: 4 },
        { size: 'L', quantity: 3 },
      ],
    });

    expect(again).toMatchObject({ sku: 'RN1-NAVY-BLUE-M', onHand: 24, colour: 'Navy blue' });
    expect(newSize).toMatchObject({ sku: 'RN1-NAVY-BLUE-L', onHand: 3, colour: 'Navy blue' });
    expect(await VariantModel.countDocuments()).toBe(2);
  });

  it('writes one audit entry per delivery, and one RECEIVE movement per size', async () => {
    await receive({ colour: 'Black', quantities: [{ size: 'M', quantity: 20 }] });
    await receive({
      colour: 'Black',
      quantities: [
        { size: 'M', quantity: 5 },
        { size: 'S', quantity: 2 },
      ],
      note: 'Invoice 42',
    });

    const entry = await AuditLogModel.findOne({ action: 'STOCK_RECEIVED' }).sort({ _id: -1 }).lean();
    expect(entry).toMatchObject({
      entityType: 'PRODUCT',
      actorName: 'Baraka Mollel',
      reason: 'Invoice 42',
      changes: [
        { field: 'RN1-BLACK-S', from: '0', to: '2' },
        { field: 'RN1-BLACK-M', from: '20', to: '25' },
      ],
    });
    expect(entry?.entityId.toString()).toBe(productId);
    expect(await StockMovementModel.countDocuments({ reason: 'RECEIVE' })).toBe(3);
  });

  it('refuses an inactive product, and saves nothing', async () => {
    await asManager(UPDATE_PRODUCT, { id: productId, input: { active: false } });
    const result = await asManager(RECEIVE, {
      input: { productId, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] },
    });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'productId', message: 'This product is inactive. Reactivate it before receiving stock.' },
    ]);
    expect(await VariantModel.countDocuments()).toBe(0);
  });

  it('reports an unknown product as NOT_FOUND', async () => {
    const result = await asManager(RECEIVE, {
      input: { productId: unknownId, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] },
    });
    expect(errorCode(result)).toBe('NOT_FOUND');
  });

  it.each([
    ['a colour with no letters or digits', { colour: '---' }, 'colour'],
    ['no sizes', { quantities: [] }, 'quantities'],
    ['a size twice', { quantities: [{ size: 'M', quantity: 1 }, { size: 'M', quantity: 2 }] }, 'quantities'],
    ['a zero quantity', { quantities: [{ size: 'M', quantity: 0 }] }, 'quantities.0.quantity'],
    ['a huge quantity', { quantities: [{ size: 'M', quantity: 10_001 }] }, 'quantities.0.quantity'],
  ])('rejects %s', async (_name, change, path) => {
    const input = { productId, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }], ...change };
    const result = await asManager(RECEIVE, { input });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toContainEqual(expect.objectContaining({ path }));
  });

  it('creates a new colour only once when two deliveries of it arrive at the same moment', async () => {
    const input = { productId, colour: 'Red', quantities: [{ size: 'M', quantity: 3 }] };
    const results = await Promise.all([asManager(RECEIVE, { input }), asManager(RECEIVE, { input })]);

    expect(results.map((result) => result.errors)).toEqual([undefined, undefined]);
    const variants = await VariantModel.find().lean();
    expect(variants).toHaveLength(1);
    expect(variants[0]?.onHand).toBe(6);
  });
});

describe('receiveDelivery', () => {
  it('receives several colours and sizes of one product at once, with one audit entry', async () => {
    const result = await asManager<{ receiveDelivery: VariantView[] }>(RECEIVE_DELIVERY, {
      input: {
        productId,
        note: 'Invoice 7',
        colours: [
          { colour: 'Black', quantities: [{ size: 'M', quantity: 10 }, { size: 'L', quantity: 4 }] },
          { colour: 'Navy blue', hex: '#1F2A44', quantities: [{ size: 'S', quantity: 3 }] },
        ],
      },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data?.receiveDelivery.map((v) => [v.sku, v.onHand])).toEqual([
      ['RN1-BLACK-M', 10],
      ['RN1-BLACK-L', 4],
      ['RN1-NAVY-BLUE-S', 3],
    ]);
    // The new colour is added to the product with its swatch.
    const colours = await asManager<{ product: { colours: { name: string; hex: string | null }[] } }>(
      PRODUCT_COLOURS,
      { id: productId },
    );
    expect(colours.data?.product.colours).toEqual([
      { name: 'Black', hex: '#111111' },
      { name: 'Navy blue', hex: '#1F2A44' },
    ]);
    const entries = await AuditLogModel.find({ action: 'STOCK_RECEIVED' }).lean();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      reason: 'Invoice 7',
      changes: [
        { field: 'RN1-BLACK-M', from: '0', to: '10' },
        { field: 'RN1-BLACK-L', from: '0', to: '4' },
        { field: 'RN1-NAVY-BLUE-S', from: '0', to: '3' },
      ],
    });
    expect(await StockMovementModel.countDocuments({ reason: 'RECEIVE' })).toBe(3);
  });

  it('saves nothing when one colour of the delivery is refused (all or nothing)', async () => {
    // The second colour is invalid: the first is not received either.
    const result = await asManager(RECEIVE_DELIVERY, {
      input: {
        productId,
        colours: [
          { colour: 'Black', quantities: [{ size: 'M', quantity: 10 }] },
          { colour: 'Red', quantities: [{ size: 'M', quantity: 10_001 }] },
        ],
      },
    });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toContainEqual(
      expect.objectContaining({ path: 'colours.1.quantities.0.quantity' }),
    );
    expect(await VariantModel.countDocuments()).toBe(0);

    // Refused inside the transaction (an inactive product): nothing saved either.
    await asManager(UPDATE_PRODUCT, { id: productId, input: { active: false } });
    const inactive = await asManager(RECEIVE_DELIVERY, {
      input: { productId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] }] },
    });
    expect(errorCode(inactive)).toBe('BAD_USER_INPUT');
    expect(await VariantModel.countDocuments()).toBe(0);
    expect(await StockMovementModel.countDocuments()).toBe(0);
  });

  it.each([
    ['no colours', { colours: [] }, 'colours'],
    [
      'the same colour twice, however typed',
      {
        colours: [
          { colour: 'Navy blue', quantities: [{ size: 'M', quantity: 1 }] },
          { colour: 'NAVY-BLUE', quantities: [{ size: 'L', quantity: 1 }] },
        ],
      },
      'colours',
    ],
    ['a colour with no sizes', { colours: [{ colour: 'Black', quantities: [] }] }, 'colours.0.quantities'],
  ])('rejects %s', async (_name, change, path) => {
    const result = await asManager(RECEIVE_DELIVERY, { input: { productId, ...change } });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toContainEqual(expect.objectContaining({ path }));
  });
});

describe('receiveDeliveries', () => {
  it('receives a stock list of several products at once, one audit entry per product', async () => {
    const polo = await createProduct('Club polo', 5);
    const result = await asManager<{ receiveDeliveries: VariantView[] }>(RECEIVE_DELIVERIES, {
      input: {
        note: 'Stock list March',
        deliveries: [
          { productId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 4 }] }] },
          {
            productId: polo,
            colours: [
              { colour: 'Black', quantities: [{ size: 'L', quantity: 2 }] },
              { colour: 'Red', hex: '#C62828', quantities: [{ size: 'S', quantity: 1 }] },
            ],
          },
        ],
      },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data?.receiveDeliveries.map((v) => [v.sku, v.onHand])).toEqual([
      ['RN1-BLACK-M', 4],
      ['RN2-BLACK-L', 2],
      ['RN2-RED-S', 1],
    ]);
    const entries = await AuditLogModel.find({ action: 'STOCK_RECEIVED' }).sort({ _id: 1 }).lean();
    expect(entries.map((entry) => [entry.entityId.toString(), entry.reason])).toEqual([
      [productId, 'Stock list March'],
      [polo, 'Stock list March'],
    ]);
  });

  it('saves nothing when one product of the list is refused, and names it', async () => {
    const polo = await createProduct('Club polo', 5);
    await asManager(UPDATE_PRODUCT, { id: polo, input: { active: false } });
    const result = await asManager(RECEIVE_DELIVERIES, {
      input: {
        deliveries: [
          { productId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 4 }] }] },
          { productId: polo, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] }] },
        ],
      },
    });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'deliveries.1.productId', message: 'This product is inactive. Reactivate it before receiving stock.' },
    ]);
    expect(await VariantModel.countDocuments()).toBe(0);
    expect(await StockMovementModel.countDocuments()).toBe(0);
  });

  it.each([
    ['an empty list', { deliveries: [] }, 'deliveries'],
    [
      'a product twice',
      {
        deliveries: [
          { productId: unknownId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] }] },
          { productId: unknownId, colours: [{ colour: 'Red', quantities: [{ size: 'M', quantity: 1 }] }] },
        ],
      },
      'deliveries.1.productId',
    ],
  ])('rejects %s', async (_name, input, path) => {
    const result = await asManager(RECEIVE_DELIVERIES, { input });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toContainEqual(expect.objectContaining({ path }));
  });
});

describe('adjustStock', () => {
  it('corrects a count up or down and audits it with the note', async () => {
    const variant = await stockOf(10);
    const down = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: -3, note: 'Counted 7' });
    expect(down.data?.adjustStock).toMatchObject({ onHand: 7, available: 7 });

    const up = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: 2, note: 'Found 2 in the back' });
    expect(up.data?.adjustStock.onHand).toBe(9);

    const entries = await AuditLogModel.find({ action: 'STOCK_ADJUSTED' }).sort({ _id: 1 }).lean();
    expect(entries.map((entry) => [entry.entityType, entry.reason, entry.changes])).toEqual([
      ['VARIANT', 'Counted 7', [{ field: 'RN1-BLACK-M', from: '10', to: '7' }]],
      ['VARIANT', 'Found 2 in the back', [{ field: 'RN1-BLACK-M', from: '7', to: '9' }]],
    ]);
  });

  it('refuses a count made against a figure that has since changed, and applies one that still matches', async () => {
    const variant = await stockOf(10);
    // Counted 7 against the 10 on screen, but a sale took the shelf to 9 meanwhile: a −3 change would wrongly leave 6.
    await adjust({ variantId: variant.id, reason: 'SPOILAGE', quantity: 1, note: 'Stand-in for a sale' });
    const stale = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: -3, note: 'Counted 7', expectedOnHand: 10 });
    expect(stale.errors?.[0]?.message).toBe(
      'RN1-BLACK-M changed to 9 on hand while you were counting. Check the shelf against the new figure and save again.',
    );
    expect((await VariantModel.findById(variant.id).lean())?.onHand).toBe(9);

    const fresh = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: -2, note: 'Counted 7', expectedOnHand: 9 });
    expect(fresh.data?.adjustStock.onHand).toBe(7);
  });

  it('writes off spoiled shirts as STOCK_SPOILED', async () => {
    const variant = await stockOf(10);
    const result = await adjust({ variantId: variant.id, reason: 'SPOILAGE', quantity: 2, note: 'Ink stain' });

    expect(result.data?.adjustStock.onHand).toBe(8);
    expect(await AuditLogModel.countDocuments({ action: 'STOCK_SPOILED', reason: 'Ink stain' })).toBe(1);
    expect(await StockMovementModel.findOne({ reason: 'SPOILAGE' }).lean()).toMatchObject({
      quantity: -2,
      onHandAfter: 8,
      note: 'Ink stain',
    });
  });

  it('never takes stock below zero, and changes nothing when refused', async () => {
    const variant = await stockOf(3);
    const result = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: -4, note: 'Recount' });

    expect(errorCode(result)).toBe('INSUFFICIENT_STOCK');
    expect(result.errors?.[0]?.message).toBe('Only 3 of RN1-BLACK-M available, so 4 cannot be taken.');
    expect(result.errors?.[0]?.extensions).toMatchObject({ sku: 'RN1-BLACK-M', available: 3, reserved: 0 });
    expect((await VariantModel.findById(variant.id).lean())?.onHand).toBe(3);
    expect(await StockMovementModel.countDocuments({ reason: 'ADJUST' })).toBe(0);
    expect(await AuditLogModel.countDocuments({ action: 'STOCK_ADJUSTED' })).toBe(0);
  });

  it('lets only one of two racing reductions through when there is stock for one', async () => {
    const variant = await stockOf(5);
    const input = { variantId: variant.id, reason: 'SPOILAGE', quantity: 3, note: 'Torn' };
    const results = await Promise.all([adjust(input), adjust(input)]);

    expect(results.map(errorCode).sort()).toEqual(['INSUFFICIENT_STOCK', undefined]);
    expect((await VariantModel.findById(variant.id).lean())?.onHand).toBe(2);
  });

  it.each([
    ['a zero change', { quantity: 0 }, 'quantity'],
    ['a negative spoilage', { reason: 'SPOILAGE', quantity: -1 }, 'quantity'],
    ['a missing reason note', { note: '  ' }, 'note'],
    ['a bad id', { variantId: 'nope' }, 'variantId'],
  ])('rejects %s', async (_name, change, path) => {
    const variant = await stockOf(5);
    const result = await adjust({ variantId: variant.id, reason: 'ADJUST', quantity: -1, note: 'Recount', ...change });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toContainEqual(expect.objectContaining({ path }));
  });

  it('reports an unknown variant as NOT_FOUND', async () => {
    const result = await adjust({ variantId: unknownId, reason: 'ADJUST', quantity: 1, note: 'Recount' });
    expect(errorCode(result)).toBe('NOT_FOUND');
  });
});

describe('applyStockMovement: reservations', () => {
  it('holds stock without moving it, and frees it again', async () => {
    const variant = await stockOf(10);
    const held = await move(variant.id, 'RESERVE', 4);
    expect([held.onHand, held.reserved]).toEqual([10, 4]);

    const freed = await move(variant.id, 'RELEASE', 1);
    expect([freed.onHand, freed.reserved]).toEqual([10, 3]);
  });

  it('cannot hold more than is available, or free more than is held', async () => {
    const variant = await stockOf(5);
    await move(variant.id, 'RESERVE', 4);

    await expect(move(variant.id, 'RESERVE', 2)).rejects.toMatchObject({
      extensions: { code: 'INSUFFICIENT_STOCK', available: 1 },
    });
    await expect(move(variant.id, 'RELEASE', 5)).rejects.toMatchObject({
      message: 'Only 4 of RN1-BLACK-M are reserved, so 5 cannot be released.',
    });
  });

  it('cannot sell, spoil or count away shirts held for an order', async () => {
    const variant = await stockOf(5);
    await move(variant.id, 'RESERVE', 4);

    await expect(move(variant.id, 'SALE', 2)).rejects.toMatchObject({ extensions: { code: 'INSUFFICIENT_STOCK' } });
    await expect(move(variant.id, 'ADJUST', -2)).rejects.toMatchObject({ extensions: { code: 'INSUFFICIENT_STOCK' } });
    expect(await move(variant.id, 'SALE', 1)).toMatchObject({ onHand: 4, reserved: 4 });
  });

  it('refuses a quantity with the wrong sign for its reason', async () => {
    const variant = await stockOf(5);
    await expect(move(variant.id, 'SALE', -1)).rejects.toThrow('Invalid stock quantity -1 for SALE.');
    await expect(move(variant.id, 'ADJUST', 0)).rejects.toThrow('Invalid stock quantity 0 for ADJUST.');
  });

  it('reports a malformed or unknown variant id as NOT_FOUND', async () => {
    for (const id of ['not-an-id', unknownId]) {
      await expect(move(id, 'SALE', 1)).rejects.toMatchObject({
        message: 'Stock item not found.',
        extensions: { code: 'NOT_FOUND' },
      });
    }
  });
});

describe('stock and lowStock', () => {
  it('lists by product code, colour, then size, and searches SKU and colour', async () => {
    const polo = await createProduct('Polo', 10);
    await receive({ colour: 'White', quantities: [{ size: 'XL', quantity: 1 }, { size: 'S', quantity: 1 }] });
    await receive({ colour: 'Black', quantities: [{ size: 'L', quantity: 1 }] });
    await asManager(RECEIVE, {
      input: { productId: polo, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] },
    });

    const all = await asManager<{ stock: VariantView[] }>(STOCK);
    expect(all.data?.stock.map((variant) => variant.sku)).toEqual([
      'RN1-BLACK-L',
      'RN1-WHITE-S',
      'RN1-WHITE-XL',
      'RN2-BLACK-M',
    ]);

    const white = await asManager<{ stock: VariantView[] }>(STOCK, { search: 'whi' });
    expect(white.data?.stock).toHaveLength(2);
    const ofPolo = await asManager<{ stock: VariantView[] }>(STOCK, { productId: polo });
    expect(ofPolo.data?.stock.map((variant) => variant.sku)).toEqual(['RN2-BLACK-M']);
  });

  it('lists sizes and colours at or below the low-stock level, emptiest first, active products only', async () => {
    const inactive = await createProduct('Old style', 10);
    await receive({
      colour: 'Black',
      quantities: [
        { size: 'S', quantity: 10 },
        { size: 'M', quantity: 11 },
        { size: 'L', quantity: 2 },
      ],
    });
    await asManager(RECEIVE, { input: { productId: inactive, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] } });
    await asManager(UPDATE_PRODUCT, { id: inactive, input: { active: false } });

    const result = await asManager<{ lowStock: VariantView[] }>(LOW_STOCK);
    expect(result.data?.lowStock.map((variant) => [variant.sku, variant.available, variant.low])).toEqual([
      ['RN1-BLACK-L', 2, true],
      ['RN1-BLACK-S', 10, true],
    ]);
  });

  it('counts reserved shirts as gone when deciding what is low', async () => {
    const variant = await stockOf(12);
    await move(variant.id, 'RESERVE', 3);

    const result = await asManager<{ lowStock: VariantView[] }>(LOW_STOCK);
    expect(result.data?.lowStock).toMatchObject([{ sku: 'RN1-BLACK-M', onHand: 12, available: 9, low: true }]);
  });

  it('shows stock to a cashier', async () => {
    await stockOf(4);
    const cashier = await createTestUser('CASHIER');
    const result = await execute<{ stock: VariantView[] }>(STOCK, { token: cashier.token });
    expect(result.data?.stock).toMatchObject([{ sku: 'RN1-BLACK-M', available: 4 }]);
  });
});

describe('stockMovements', () => {
  it('lists movements newest first, filtered and a page at a time', async () => {
    const black = await stockOf(10);
    await stockOf(5, 'White');
    await adjust({ variantId: black.id, reason: 'SPOILAGE', quantity: 1, note: 'Hole' });
    await move(black.id, 'RESERVE', 2);

    type Page = { stockMovements: { items: Record<string, unknown>[]; total: number } };
    const first = await asManager<Page>(MOVEMENTS, { filter: { variantId: black.id }, first: 2 });
    expect(first.data?.stockMovements.items).toEqual([
      expect.objectContaining({ reason: 'RESERVE', quantity: 2, onHandAfter: 9, reservedAfter: 2 }),
      expect.objectContaining({
        reason: 'SPOILAGE',
        quantity: -1,
        note: 'Hole',
        actorName: 'Baraka Mollel',
        variant: { sku: 'RN1-BLACK-M' },
      }),
    ]);

    const rest = await asManager<Page>(MOVEMENTS, {
      filter: { variantId: black.id },
      first: 2,
      offset: 2,
    });
    expect(rest.data?.stockMovements).toEqual({
      items: [expect.objectContaining({ reason: 'RECEIVE', quantity: 10, sku: 'RN1-BLACK-M' })],
      total: 3,
    });

    const receipts = await asManager<Page>(MOVEMENTS, { filter: { productId, reason: 'RECEIVE' } });
    expect(receipts.data?.stockMovements.items.map((item) => item.sku)).toEqual(['RN1-WHITE-M', 'RN1-BLACK-M']);
  });
});

describe('permissions', () => {
  itEnforcesPermissions([
    { permission: 'stock', query: STOCK },
    { permission: 'lowStock', query: LOW_STOCK },
    { permission: 'stockMovements', query: MOVEMENTS },
    {
      permission: 'receiveStock',
      query: RECEIVE,
      variables: { input: { productId: unknownId, colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] } },
    },
    {
      permission: 'receiveDelivery',
      query: RECEIVE_DELIVERY,
      variables: {
        input: { productId: unknownId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] }] },
      },
    },
    {
      permission: 'receiveDeliveries',
      query: RECEIVE_DELIVERIES,
      variables: {
        input: {
          deliveries: [{ productId: unknownId, colours: [{ colour: 'Black', quantities: [{ size: 'M', quantity: 1 }] }] }],
        },
      },
    },
    {
      permission: 'adjustStock',
      query: ADJUST,
      variables: { input: { variantId: unknownId, reason: 'ADJUST', quantity: 1, note: 'Recount' } },
    },
  ]);
});
