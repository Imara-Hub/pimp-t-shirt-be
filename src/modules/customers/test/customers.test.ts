import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { CustomerModel } from '../model.ts';

interface CustomerView {
  id: string;
  name: string;
  phone: string;
  note: string | null;
}

interface CustomerPage {
  customers: { items: CustomerView[]; nextCursor: string | null };
}

const FIELDS = 'id name phone note';
const CUSTOMERS = /* GraphQL */ `
  query ($search: String, $first: Int!, $after: ID) {
    customers(search: $search, first: $first, after: $after) { items { ${FIELDS} } nextCursor }
  }
`;
const CUSTOMER = /* GraphQL */ `query ($id: ID!) { customer(id: $id) { ${FIELDS} } }`;
const CREATE = /* GraphQL */ `
  mutation ($input: CreateCustomerInput!) { createCustomer(input: $input) { ${FIELDS} } }
`;
const UPDATE = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateCustomerInput!) { updateCustomer(id: $id, input: $input) { ${FIELDS} } }
`;

useTestDb();

describe('customers', () => {
  let token: string;

  beforeEach(async () => {
    ({ token } = await createTestUser('CASHIER'));
  });

  const run = <TData = Record<string, CustomerView>>(query: string, variables?: Record<string, unknown>) =>
    execute<TData>(query, { token, variables });

  async function add(name: string, phone: string, note?: string): Promise<CustomerView> {
    const result = await run(CREATE, { input: { name, phone, note } });
    expect(result.errors).toBeUndefined();
    const customer = result.data?.createCustomer;
    if (!customer) throw new Error('not created');
    return customer;
  }

  it('lets a cashier add a customer, normalising the phone and dropping a blank note', async () => {
    expect(await add('  Juma Ally ', '0754 111 222', '   ')).toMatchObject({
      name: 'Juma Ally',
      phone: '+255754111222',
      note: null,
    });
  });

  it('refuses a phone already on file, naming who has it', async () => {
    await add('Juma Ally', '0754111222');
    const result = await run(CREATE, { input: { name: 'Juma A.', phone: '+255 754 111 222' } });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toBe('This number already belongs to Juma Ally.');
    expect(result.errors?.[0]?.extensions?.['issues']).toEqual([
      { path: 'phone', message: 'This number already belongs to Juma Ally.' },
    ]);
  });

  it('refuses a number that is not a Tanzanian mobile', async () => {
    expect(errorCode(await run(CREATE, { input: { name: 'Juma', phone: '12345' } }))).toBe('BAD_USER_INPUT');
  });

  it('changes only the fields sent, and clears the note with an empty string', async () => {
    const juma = await add('Juma Ally', '0754111222', 'Prefers WhatsApp');

    const renamed = await run(UPDATE, { id: juma.id, input: { name: 'Juma Ally Said' } });
    expect(renamed.data?.updateCustomer).toMatchObject({ name: 'Juma Ally Said', note: 'Prefers WhatsApp' });

    const cleared = await run(UPDATE, { id: juma.id, input: { note: '' } });
    expect(cleared.data?.updateCustomer).toMatchObject({ name: 'Juma Ally Said', note: null });
  });

  it('refuses an update with nothing in it, or a phone another customer has', async () => {
    const juma = await add('Juma Ally', '0754111222');
    await add('Neema', '0712000111');

    expect(errorCode(await run(UPDATE, { id: juma.id, input: {} }))).toBe('BAD_USER_INPUT');
    const taken = await run(UPDATE, { id: juma.id, input: { phone: '0712000111' } });
    expect(taken.errors?.[0]?.message).toBe('This number already belongs to Neema.');
    expect((await CustomerModel.findById(juma.id))?.phone).toBe('+255754111222');
  });

  it('gives NOT_FOUND for an unknown or malformed id', async () => {
    expect(errorCode(await run(CUSTOMER, { id: '64b000000000000000000000' }))).toBe('NOT_FOUND');
    expect(errorCode(await run(CUSTOMER, { id: 'nope' }))).toBe('NOT_FOUND');
    expect(errorCode(await run(UPDATE, { id: 'nope', input: { name: 'X' } }))).toBe('NOT_FOUND');
  });

  it('finds customers by name, or by phone however it is typed', async () => {
    await add('Juma Ally', '0754111222');
    await add('Neema Mushi', '0712345678');
    const names = async (search: string) =>
      (await run<CustomerPage>(CUSTOMERS, { search, first: 10 })).data?.customers.items.map((c) => c.name);

    expect(await names('juma')).toEqual(['Juma Ally']);
    expect(await names('0712 345')).toEqual(['Neema Mushi']);
    expect(await names('712345678')).toEqual(['Neema Mushi']);
    expect(await names('+255754')).toEqual(['Juma Ally']);
    expect(await names('(')).toEqual([]);
  });

  it('lists newest first, a page at a time', async () => {
    for (const [index, name] of ['Asha', 'Baraka', 'Chausiku'].entries()) await add(name, `071200000${index}`);

    const first = await run<CustomerPage>(CUSTOMERS, { first: 2 });
    expect(first.data?.customers.items.map((c) => c.name)).toEqual(['Chausiku', 'Baraka']);
    const second = await run<CustomerPage>(CUSTOMERS, { first: 2, after: first.data?.customers.nextCursor });
    expect(second.data?.customers).toEqual({ items: [expect.objectContaining({ name: 'Asha' })], nextCursor: null });
  });
});

describe('customer permissions', () => {
  itEnforcesPermissions([
    { permission: 'customers', query: CUSTOMERS, variables: { first: 1 } },
    { permission: 'customer', query: CUSTOMER, variables: { id: '64b000000000000000000000' } },
    { permission: 'createCustomer', query: CREATE, variables: { input: { name: 'Juma', phone: '0754111222' } } },
    { permission: 'updateCustomer', query: UPDATE, variables: { id: '64b000000000000000000000', input: { name: 'X' } } },
  ]);
});
