import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, testCategoryId, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { VariantModel } from '../../stock/model.ts';
import { ProductModel } from '../model.ts';
import { addStockedColours } from '../service.ts';

interface ColourView {
  name: string;
  key: string;
  hex: string | null;
}
interface ProductView {
  id: string;
  category: { name: string };
  colours: ColourView[];
}

const FIELDS = 'id category { name } colours { name key hex }';
const CREATE = /* GraphQL */ `mutation ($input: CreateProductInput!) { createProduct(input: $input) { ${FIELDS} } }`;
const UPDATE = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateProductInput!) { updateProduct(id: $id, input: $input) { ${FIELDS} } }
`;
const PRODUCTS = /* GraphQL */ `query ($categoryId: ID) { products(categoryId: $categoryId) { id } }`;
const RECEIVE = /* GraphQL */ `mutation ($input: ReceiveStockInput!) { receiveStock(input: $input) { sku colour } }`;

const black = { name: 'Black', hex: '#111111' };
const navy = { name: 'Navy blue', hex: '#1f2a44' };
const base = { name: 'Classic round neck', type: 'ROUND_NECK', categoryId: '', price: 15_000, cost: 8_000, lowStockLevel: 2 };

useTestDb();

let manager: TestUser;
let printedId: string;

beforeEach(async () => {
  manager = await createTestUser('MANAGER');
  base.categoryId = await testCategoryId('Plain');
  printedId = await testCategoryId('Printed');
});

function asManager<T = Record<string, ProductView>>(query: string, variables?: Record<string, unknown>) {
  return execute<T>(query, { token: manager.token, variables });
}

async function create(input: Record<string, unknown> = {}): Promise<ProductView> {
  const result = await asManager(CREATE, { input: { ...base, colours: [black, navy], ...input } });
  expect(result.errors).toBeUndefined();
  const product = result.data?.createProduct;
  if (!product) throw new Error('No product returned.');
  return product;
}

async function receive(productId: string, colour: string, hex?: string) {
  return asManager<{ receiveStock: { sku: string; colour: string }[] }>(RECEIVE, {
    input: { productId, colour, hex, quantities: [{ size: 'M', quantity: 2 }] },
  });
}

describe('product category and colours', () => {
  it('keeps the category and the picked colours, hex in capitals, with their SKU key', async () => {
    const product = await create({ categoryId: printedId });

    expect(product.category).toEqual({ name: 'Printed' });
    expect(product.colours).toEqual([
      { name: 'Black', key: 'BLACK', hex: '#111111' },
      { name: 'Navy blue', key: 'NAVY-BLUE', hex: '#1F2A44' },
    ]);
    const entry = await AuditLogModel.findOne({ action: 'PRODUCT_CREATED' });
    expect(entry?.toObject().changes).toContainEqual({ field: 'colours', from: null, to: 'Black #111111, Navy blue #1F2A44' });
    expect(entry?.toObject().changes).toContainEqual({ field: 'category', from: null, to: 'Printed' });
  });

  it.each([
    ['no colour', { colours: [] }, 'add at least one colour'],
    ['the same colour twice', { colours: [black, { name: ' black ', hex: '#000000' }] }, 'list each colour only once'],
    ['a bad colour', { colours: [{ name: 'Black', hex: 'black' }] }, 'must be a colour like #1F2A44'],
    ['no category', { categoryId: undefined }, 'categoryId'],
    ['an unknown category', { categoryId: '0123456789abcdef01234567' }, 'is not a known category'],
  ])('refuses %s', async (_case, input, message) => {
    const result = await asManager(CREATE, { input: { ...base, colours: [black], ...input } });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain(message);
  });

  it('lists products by category', async () => {
    const plain = await create();
    const printed = await create({ name: 'Lion print', categoryId: printedId });

    const ids = async (categoryId: string) =>
      (await asManager<{ products: { id: string }[] }>(PRODUCTS, { categoryId })).data?.products.map((p) => p.id);
    expect(await ids(base.categoryId)).toEqual([plain.id]);
    expect(await ids(printedId)).toEqual([printed.id]);
    expect(await ids('not-an-id')).toEqual([]);
  });

  it('changes the category and the colours: new hex, added, removed and spelling, all audited', async () => {
    const product = await create();
    await receive(product.id, 'navy blue');

    const result = await asManager(UPDATE, {
      id: product.id,
      input: { categoryId: printedId, colours: [{ name: 'Navy Blue', hex: '#000080' }, { name: 'Red', hex: '#C62828' }] },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data?.updateProduct).toEqual({
      id: product.id,
      category: { name: 'Printed' },
      colours: [
        { name: 'Navy Blue', key: 'NAVY-BLUE', hex: '#000080' },
        { name: 'Red', key: 'RED', hex: '#C62828' },
      ],
    });
    // The stock rows show the new spelling; their SKU stays.
    const variant = await VariantModel.findOne({ productId: product.id });
    expect(variant).toMatchObject({ colour: 'Navy Blue', sku: 'RN1-NAVY-BLUE-M' });
    const entry = await AuditLogModel.findOne({ action: 'PRODUCT_UPDATED' });
    expect(entry?.toObject().changes).toEqual([
      { field: 'category', from: 'Plain', to: 'Printed' },
      { field: 'colours', from: 'Black #111111, Navy blue #1F2A44', to: 'Navy Blue #000080, Red #C62828' },
    ]);
  });

  it('refuses to remove a colour that has stock records', async () => {
    const product = await create();
    await receive(product.id, 'Black');

    const result = await asManager(UPDATE, { id: product.id, input: { colours: [navy] } });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain('Black has stock records');
    expect((await ProductModel.findById(product.id))?.colours.map((c) => c.key)).toEqual(['BLACK', 'NAVY-BLUE']);
  });
});

describe('receiving stock with product colours', () => {
  it('uses the colour as the product spells it', async () => {
    const product = await create();

    const result = await receive(product.id, 'NAVY  blue');

    expect(result.data?.receiveStock).toEqual([{ sku: 'RN1-NAVY-BLUE-M', colour: 'Navy blue' }]);
    expect((await ProductModel.findById(product.id))?.colours).toHaveLength(2);
  });

  it('adds a colour first met on a delivery to the product, with the colour sent or none', async () => {
    const product = await create();

    await receive(product.id, 'Red', '#c62828');
    await receive(product.id, 'Grey');

    const colours = (await ProductModel.findById(product.id))?.toObject().colours;
    expect(colours?.slice(2)).toEqual([
      { name: 'Red', key: 'RED', hex: '#C62828' },
      { name: 'Grey', key: 'GREY', hex: null },
    ]);
  });

  it('adds a new colour once when two deliveries of it arrive at the same moment', async () => {
    const product = await create();

    await Promise.all([receive(product.id, 'Red', '#C62828'), receive(product.id, 'red', '#C62828')]);

    const keys = (await ProductModel.findById(product.id))?.colours.map((c) => c.key);
    expect(keys).toEqual(['BLACK', 'NAVY-BLUE', 'RED']);
  });
});

describe('addStockedColours', () => {
  it('gives products made before colours were kept their stocked colours, once', async () => {
    const product = await create();
    await receive(product.id, 'Red', '#C62828');
    // As an older product: no colours kept.
    await ProductModel.updateOne({ _id: product.id }, { $set: { colours: [] } });

    expect(await addStockedColours()).toBe(1);
    expect(await addStockedColours()).toBe(0);
    expect((await ProductModel.findById(product.id))?.toObject().colours).toEqual([{ name: 'Red', key: 'RED', hex: null }]);
  });
});
