import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { AuditLogModel } from '../../audit/model.ts';

interface ProductView {
  id: string;
  name: string;
  type: string;
  code: string;
  price: number;
  cost: number | null;
  lowStockLevel: number;
  active: boolean;
}

const PRODUCT_FIELDS = 'id name type code price cost lowStockLevel active';
const PRODUCTS = /* GraphQL */ `
  query ($search: String, $type: ProductType, $includeInactive: Boolean) {
    products(search: $search, type: $type, includeInactive: $includeInactive) { ${PRODUCT_FIELDS} }
  }
`;
const PRODUCT = /* GraphQL */ `
  query ($id: ID!) { product(id: $id) { ${PRODUCT_FIELDS} } }
`;
const CREATE_PRODUCT = /* GraphQL */ `
  mutation ($input: CreateProductInput!) { createProduct(input: $input) { ${PRODUCT_FIELDS} } }
`;
const UPDATE_PRODUCT = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateProductInput!) { updateProduct(id: $id, input: $input) { ${PRODUCT_FIELDS} } }
`;
const PRINT_PRICES = /* GraphQL */ `
  query { printPrices { printSize sides price cost } }
`;
const SET_PRINT_PRICE = /* GraphQL */ `
  mutation ($input: SetPrintPriceInput!) { setPrintPrice(input: $input) { printSize sides price cost } }
`;
const PRICING = /* GraphQL */ `
  query { pricingSettings { designFee rushFee } }
`;
const UPDATE_PRICING = /* GraphQL */ `
  mutation ($input: UpdatePricingSettingsInput!) { updatePricingSettings(input: $input) { designFee rushFee } }
`;

const roundNeck = { name: 'Classic round neck', type: 'ROUND_NECK', price: 15_000, cost: 8_000, lowStockLevel: 10 };
const unknownId = '0123456789abcdef01234567';

useTestDb();

let manager: TestUser;

beforeEach(async () => {
  manager = await createTestUser('MANAGER');
});

function asManager<TData = Record<string, ProductView>>(query: string, variables?: Record<string, unknown>) {
  return execute<TData>(query, { token: manager.token, variables });
}

async function createProduct(input: Record<string, unknown> = roundNeck): Promise<ProductView> {
  const result = await asManager(CREATE_PRODUCT, { input });
  expect(result.errors).toBeUndefined();
  const product = result.data?.createProduct;
  if (!product) throw new Error('No product returned.');
  return product;
}

describe('products', () => {
  it('creates a product with a generated code per type', async () => {
    const first = await createProduct();
    const second = await createProduct({ ...roundNeck, name: 'Heavy round neck' });
    const polo = await createProduct({ ...roundNeck, name: 'Polo', type: 'POLO' });

    expect(first).toMatchObject({ ...roundNeck, code: 'RN1', active: true });
    expect([second.code, polo.code]).toEqual(['RN2', 'PL1']);
  });

  it('gives every product its own code when created at the same moment', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => asManager(CREATE_PRODUCT, { input: { ...roundNeck, name: `Shirt ${i}` } })),
    );
    const codes = results.map((result) => result.data?.createProduct?.code).sort();
    expect(codes).toEqual(['RN1', 'RN2', 'RN3', 'RN4', 'RN5']);
  });

  it.each([
    ['price', 1500.5, 'Money must be a whole number of TZS.'],
    ['cost', -1, 'cost: cannot be negative'],
    ['lowStockLevel', 2.5, 'Int cannot represent non-integer value: 2.5'],
    ['name', '  ', 'name: is required'],
  ])('rejects a bad %s', async (field, value, message) => {
    const result = await asManager(CREATE_PRODUCT, { input: { ...roundNeck, [field]: value } });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain(message);
  });

  it('lists active products by name, filtered by search and type', async () => {
    await createProduct({ ...roundNeck, name: 'zebra tee' });
    const polo = await createProduct({ ...roundNeck, name: 'Polo classic', type: 'POLO' });
    const retired = await createProduct({ ...roundNeck, name: 'Old tee' });
    await asManager(UPDATE_PRODUCT, { id: retired.id, input: { active: false } });

    const names = async (variables: Record<string, unknown> = {}) =>
      (await asManager<{ products: ProductView[] }>(PRODUCTS, variables)).data?.products.map((p) => p.name);

    expect(await names()).toEqual(['Polo classic', 'zebra tee']);
    expect(await names({ includeInactive: true })).toEqual(['Old tee', 'Polo classic', 'zebra tee']);
    expect(await names({ type: 'POLO' })).toEqual(['Polo classic']);
    expect(await names({ search: polo.code.toLowerCase() })).toEqual(['Polo classic']);
    expect(await names({ search: 'TEE' })).toEqual(['zebra tee']);
    expect(await names({ search: '(.*' })).toEqual([]);
  });

  it('lets a Cashier read products', async () => {
    const product = await createProduct();
    const cashier = await createTestUser('CASHIER');

    const result = await execute<{ product: ProductView }>(PRODUCT, { token: cashier.token, variables: { id: product.id } });

    expect(result.data?.product).toMatchObject({ code: 'RN1', price: 15_000 });
  });

  it.each([
    ['OWNER', 8_000, 800],
    ['MANAGER', 8_000, 800],
    ['CASHIER', null, null],
    ['PRINT_OPERATOR', null, null],
  ] as const)('shows costs to %s: %s', async (role, productCost, printCost) => {
    await createProduct();
    await asManager(SET_PRINT_PRICE, { input: { printSize: 'A6', sides: 1, price: 3_000, cost: 800 } });
    const { token } = await createTestUser(role);

    const products = await execute<{ products: ProductView[] }>(PRODUCTS, { token });
    const prints = await execute<{ printPrices: { cost: number | null }[] }>(PRINT_PRICES, { token });

    expect(products.data?.products[0]?.cost).toBe(productCost);
    expect(prints.data?.printPrices[0]?.cost).toBe(printCost);
  });

  it('gives NOT_FOUND for an unknown or malformed id', async () => {
    expect(errorCode(await asManager(PRODUCT, { id: unknownId }))).toBe('NOT_FOUND');
    expect(errorCode(await asManager(PRODUCT, { id: 'nope' }))).toBe('NOT_FOUND');
  });

  it('updates only the fields sent and records price changes in the audit log', async () => {
    const product = await createProduct();

    const result = await asManager(UPDATE_PRODUCT, { id: product.id, input: { price: 18_000 } });

    expect(result.data?.updateProduct).toMatchObject({ price: 18_000, cost: 8_000, name: roundNeck.name });
    const entry = await AuditLogModel.findOne({ action: 'PRODUCT_UPDATED' });
    expect(entry).toMatchObject({ entityType: 'PRODUCT', actorName: manager.user.name });
    expect(entry?.toObject().changes).toEqual([{ field: 'price', from: '15000', to: '18000' }]);
  });

  it('records who created a product', async () => {
    const product = await createProduct();
    const entry = await AuditLogModel.findOne({ action: 'PRODUCT_CREATED' });
    expect(entry?.entityId.toString()).toBe(product.id);
    expect(entry?.toObject().changes).toContainEqual({ field: 'code', from: null, to: 'RN1' });
  });

  it('writes no audit entry when nothing changes, and rejects an empty update', async () => {
    const product = await createProduct();

    await asManager(UPDATE_PRODUCT, { id: product.id, input: { price: roundNeck.price } });
    expect(await AuditLogModel.countDocuments({ action: 'PRODUCT_UPDATED' })).toBe(0);
    expect(errorCode(await asManager(UPDATE_PRODUCT, { id: product.id, input: {} }))).toBe('BAD_USER_INPUT');
  });
});

describe('print prices', () => {
  it('sets, replaces and lists print prices by size then sides', async () => {
    await asManager(SET_PRINT_PRICE, { input: { printSize: 'A3', sides: 1, price: 12_000, cost: 4_000 } });
    await asManager(SET_PRINT_PRICE, { input: { printSize: 'A6', sides: 2, price: 6_000, cost: 1_500 } });
    await asManager(SET_PRINT_PRICE, { input: { printSize: 'A6', sides: 1, price: 3_000, cost: 800 } });
    await asManager(SET_PRINT_PRICE, { input: { printSize: 'A6', sides: 1, price: 3_500, cost: 800 } });

    const result = await asManager<{ printPrices: unknown[] }>(PRINT_PRICES);

    expect(result.data?.printPrices).toEqual([
      { printSize: 'A6', sides: 1, price: 3_500, cost: 800 },
      { printSize: 'A6', sides: 2, price: 6_000, cost: 1_500 },
      { printSize: 'A3', sides: 1, price: 12_000, cost: 4_000 },
    ]);
    const entries = await AuditLogModel.find({ action: 'PRINT_PRICE_SET' }).sort({ _id: 1 });
    expect(entries).toHaveLength(4);
    expect(entries.at(-1)?.toObject().changes).toEqual([{ field: 'price', from: '3000', to: '3500' }]);
    expect(entries.at(-1)?.reason).toBe('A6, 1 side');
  });

  it('keeps one row when the same price is set at the same moment', async () => {
    const input = { printSize: 'A4', sides: 1, price: 9_000, cost: 3_000 };
    const results = await Promise.all(Array.from({ length: 4 }, () => asManager(SET_PRINT_PRICE, { input })));

    expect(results.every((result) => result.errors === undefined)).toBe(true);
    expect((await asManager<{ printPrices: unknown[] }>(PRINT_PRICES)).data?.printPrices).toHaveLength(1);
  });

  it('rejects sides other than 1 or 2', async () => {
    const result = await asManager(SET_PRINT_PRICE, { input: { printSize: 'A4', sides: 3, price: 1, cost: 1 } });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toContain('sides: must be 1 or 2');
  });
});

describe('pricing settings', () => {
  it('starts at 0, changes only the fees sent, and audits each change', async () => {
    expect((await asManager(PRICING)).data?.pricingSettings).toEqual({ designFee: 0, rushFee: 0 });

    await asManager(UPDATE_PRICING, { input: { designFee: 5_000 } });
    const result = await asManager(UPDATE_PRICING, { input: { rushFee: 10_000 } });

    expect(result.data?.updatePricingSettings).toEqual({ designFee: 5_000, rushFee: 10_000 });
    const entries = await AuditLogModel.find({ action: 'PRICING_UPDATED' }).sort({ _id: 1 });
    expect(entries.map((entry) => entry.toObject().changes)).toEqual([
      [{ field: 'designFee', from: '0', to: '5000' }],
      [{ field: 'rushFee', from: '0', to: '10000' }],
    ]);
  });

  it('rejects an empty update and a fee that is not whole TZS', async () => {
    expect(errorCode(await asManager(UPDATE_PRICING, { input: {} }))).toBe('BAD_USER_INPUT');
    expect(errorCode(await asManager(UPDATE_PRICING, { input: { designFee: 99.9 } }))).toBe('BAD_USER_INPUT');
  });
});

describe('catalogue permissions', () => {
  itEnforcesPermissions([
    { permission: 'products', query: PRODUCTS },
    { permission: 'product', query: PRODUCT, variables: { id: unknownId } },
    { permission: 'printPrices', query: PRINT_PRICES },
    { permission: 'pricingSettings', query: PRICING },
    { permission: 'createProduct', query: CREATE_PRODUCT, variables: { input: roundNeck } },
    { permission: 'updateProduct', query: UPDATE_PRODUCT, variables: { id: unknownId, input: { price: 1 } } },
    {
      permission: 'setPrintPrice',
      query: SET_PRINT_PRICE,
      variables: { input: { printSize: 'A4', sides: 1, price: 1, cost: 1 } },
    },
    { permission: 'updatePricingSettings', query: UPDATE_PRICING, variables: { input: { rushFee: 1 } } },
  ]);
});
