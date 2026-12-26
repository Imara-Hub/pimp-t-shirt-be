import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, testCategoryId, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { fileLegacyCategories } from '../categories.ts';
import { CategoryModel, ProductModel } from '../model.ts';

interface CategoryView {
  id: string;
  name: string;
  active: boolean;
}

const FIELDS = 'id name active';
const CATEGORIES = /* GraphQL */ `
  query ($includeInactive: Boolean) { categories(includeInactive: $includeInactive) { ${FIELDS} } }
`;
const CREATE = /* GraphQL */ `mutation ($input: CreateCategoryInput!) { createCategory(input: $input) { ${FIELDS} } }`;
const UPDATE = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateCategoryInput!) { updateCategory(id: $id, input: $input) { ${FIELDS} } }
`;
const CREATE_PRODUCT = /* GraphQL */ `
  mutation ($input: CreateProductInput!) { createProduct(input: $input) { id category { name } } }
`;
const UPDATE_PRODUCT = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateProductInput!) { updateProduct(id: $id, input: $input) { id category { name } } }
`;
const unknownId = '0123456789abcdef01234567';

useTestDb();

let manager: TestUser;

beforeEach(async () => {
  manager = await createTestUser('MANAGER');
});

function asManager<T = Record<string, CategoryView>>(query: string, variables?: Record<string, unknown>) {
  return execute<T>(query, { token: manager.token, variables });
}

async function create(name: string): Promise<CategoryView> {
  const result = await asManager(CREATE, { input: { name } });
  expect(result.errors).toBeUndefined();
  const category = result.data?.createCategory;
  if (!category) throw new Error('No category returned.');
  return category;
}

async function product(categoryId: string, name = 'Classic round neck') {
  return asManager<{ createProduct: { id: string; category: { name: string } } }>(CREATE_PRODUCT, {
    input: {
      name,
      type: 'ROUND_NECK',
      categoryId,
      colours: [{ name: 'Black', hex: '#111111' }],
      price: 15_000,
      cost: 8_000,
      lowStockLevel: 2,
    },
  });
}

describe('categories', () => {
  it('are made with a tidy name, listed by name, and audited', async () => {
    await create('  Printed   tees ');
    await create('Plain');

    const result = await asManager<{ categories: CategoryView[] }>(CATEGORIES);
    expect(result.data?.categories.map((c) => c.name)).toEqual(['Plain', 'Printed tees']);
    const entries = await AuditLogModel.find({ action: 'CATEGORY_CREATED', entityType: 'CATEGORY' });
    expect(entries.map((e) => e.toObject().changes)).toContainEqual([{ field: 'name', from: null, to: 'Printed tees' }]);
  });

  it('refuses an empty name and a name already used, ignoring case and spaces', async () => {
    await create('Plain');
    for (const name of ['   ', ' plain ', 'x'.repeat(41)]) {
      expect(errorCode(await asManager(CREATE, { input: { name } }))).toBe('BAD_USER_INPUT');
    }
  });

  it('renames and switches off; the products in it are sent to the online shop again', async () => {
    const plain = await create('Plain');
    const made = await product(plain.id);
    const id = made.data?.createProduct.id;
    const before = (await ProductModel.findById(id))?.updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));

    const result = await asManager(UPDATE, { id: plain.id, input: { name: 'Plain tees', active: false } });

    expect(result.data?.updateCategory).toEqual({ id: plain.id, name: 'Plain tees', active: false });
    expect((await ProductModel.findById(id))?.updatedAt.getTime()).toBeGreaterThan(before?.getTime() ?? 0);
    const listed = await asManager<{ categories: CategoryView[] }>(CATEGORIES);
    expect(listed.data?.categories).toEqual([]);
    const all = await asManager<{ categories: CategoryView[] }>(CATEGORIES, { includeInactive: true });
    expect(all.data?.categories.map((c) => c.name)).toEqual(['Plain tees']);
    const entry = await AuditLogModel.findOne({ action: 'CATEGORY_UPDATED' });
    expect(entry?.toObject().changes).toEqual([
      { field: 'name', from: 'Plain', to: 'Plain tees' },
      { field: 'active', from: 'true', to: 'false' },
    ]);
  });

  it('refuses a rename to another category’s name, but not a change of capitals', async () => {
    const plain = await create('Plain');
    await create('Printed');
    expect(errorCode(await asManager(UPDATE, { id: plain.id, input: { name: 'PRINTED' } }))).toBe('BAD_USER_INPUT');
    const result = await asManager(UPDATE, { id: plain.id, input: { name: 'PLAIN' } });
    expect(result.data?.updateCategory?.name).toBe('PLAIN');
  });

  it('takes no new products when switched off; products already in it stay', async () => {
    const plain = await create('Plain');
    const printed = await create('Printed');
    const made = await product(plain.id);
    await asManager(UPDATE, { id: printed.id, input: { active: false } });

    const refused = await product(printed.id, 'Lion print');
    expect(errorCode(refused)).toBe('BAD_USER_INPUT');
    expect(refused.errors?.[0]?.message).toContain('Printed is switched off');
    const moved = await asManager(UPDATE_PRODUCT, { id: made.data?.createProduct.id, input: { categoryId: printed.id } });
    expect(errorCode(moved)).toBe('BAD_USER_INPUT');

    await asManager(UPDATE, { id: plain.id, input: { active: false } });
    const renamed = await asManager<{ updateProduct: { category: { name: string } } }>(UPDATE_PRODUCT, {
      id: made.data?.createProduct.id,
      input: { name: 'Heavy round neck' },
    });
    expect(renamed.data?.updateProduct.category).toEqual({ name: 'Plain' });
  });
});

describe('fileLegacyCategories', () => {
  it('puts older Plain, Printed and uncategorised products in those categories, once', async () => {
    const plainId = await testCategoryId('Plain');
    const made = await Promise.all(
      ['A', 'B', 'C'].map(async (name) => (await product(plainId, name)).data?.createProduct.id),
    );
    // As they were stored before categories: a PLAIN/PRINTED word, or nothing at all.
    await ProductModel.collection.updateOne({ name: 'A' }, { $unset: { categoryId: '' }, $set: { category: 'PRINTED' } });
    await ProductModel.collection.updateOne({ name: 'B' }, { $unset: { categoryId: '' }, $set: { category: 'PLAIN' } });
    await ProductModel.collection.updateOne({ name: 'C' }, { $unset: { categoryId: '' } });
    await CategoryModel.deleteMany({});

    expect(await fileLegacyCategories()).toBe(3);
    expect(await fileLegacyCategories()).toBe(0);

    const names = new Map((await CategoryModel.find()).map((c) => [String(c._id), c.name]));
    const filed = await ProductModel.collection.find({}).sort({ name: 1 }).toArray();
    expect(filed.map((p) => [p.name, names.get(String(p.categoryId)), p.category])).toEqual([
      ['A', 'Printed', undefined],
      ['B', 'Plain', undefined],
      ['C', 'Plain', undefined],
    ]);
    expect(made).toHaveLength(3);
  });
});

describe('category permissions', () => {
  itEnforcesPermissions([
    { permission: 'categories', query: CATEGORIES },
    { permission: 'createCategory', query: CREATE, variables: { input: { name: 'Plain' } } },
    { permission: 'updateCategory', query: UPDATE, variables: { id: unknownId, input: { name: 'Plain' } } },
  ]);
});
