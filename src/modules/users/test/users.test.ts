import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { login } from '../../auth/service.ts';
import { UserModel } from '../model.ts';
import { createFirstOwner } from '../service.ts';

interface UserView {
  id: string;
  name: string;
  phone: string;
  role: string;
  active: boolean;
}

const USERS = /* GraphQL */ `
  query { users { id name phone role active } }
`;
const CREATE = /* GraphQL */ `
  mutation ($input: CreateUserInput!) {
    createUser(input: $input) { id name phone role active }
  }
`;
const UPDATE = /* GraphQL */ `
  mutation ($id: ID!, $input: UpdateUserInput!) {
    updateUser(id: $id, input: $input) { id name phone role active }
  }
`;
const DEACTIVATE = /* GraphQL */ `
  mutation ($id: ID!) {
    deactivateUser(id: $id) { id active }
  }
`;

const newCashier = { name: 'Asha', phone: '0712345678', pin: '2468', role: 'CASHIER' };

useTestDb();

describe('staff management', () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await createTestUser('OWNER');
  });

  function asOwner<TData = Record<string, UserView>>(query: string, variables?: Record<string, unknown>) {
    return execute<TData>(query, { token: owner.token, variables });
  }

  it('lets the Owner create a user who can then log in', async () => {
    const result = await asOwner(CREATE, { input: newCashier });

    expect(result.errors).toBeUndefined();
    expect(result.data?.createUser).toMatchObject({
      name: 'Asha',
      phone: '+255712345678',
      role: 'CASHIER',
      active: true,
    });
    await expect(login({ phone: '0712345678', pin: '2468' })).resolves.toBeDefined();
  });

  it('never exposes the PIN hash', async () => {
    const result = await asOwner('query { users { pinHash } }');
    expect(errorCode(result)).toBe('GRAPHQL_VALIDATION_FAILED');
  });

  it('rejects a phone number that is already used, whatever its format', async () => {
    await asOwner(CREATE, { input: newCashier });
    const result = await asOwner(CREATE, { input: { ...newCashier, phone: '+255 712 345 678' } });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'A user with this phone number already exists.' },
    ]);
  });

  it('lists every invalid field', async () => {
    const result = await asOwner(CREATE, {
      input: { name: ' ', phone: '12345', pin: '12', role: 'CASHIER' },
    });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    const issues = result.errors?.[0]?.extensions?.issues as { path: string }[];
    expect(issues.map((issue) => issue.path).sort()).toEqual(['name', 'phone', 'pin']);
  });

  it('lists active staff first, then by name', async () => {
    const zed = await createTestUser('CASHIER', { name: 'Zed' });
    await createTestUser('CASHIER', { name: 'amina' });
    await asOwner(DEACTIVATE, { id: zed.user.id });

    const result = await asOwner<{ users: UserView[] }>(USERS);
    const names = result.data?.users.map((user) => user.name);
    expect(names).toEqual(['amina', owner.user.name, 'Zed']);
  });

  it('updates only the fields sent', async () => {
    const { user } = await createTestUser('CASHIER', { name: 'Old name' });

    const result = await asOwner(UPDATE, { id: user.id, input: { name: 'New name', role: 'MANAGER' } });

    expect(result.data?.updateUser).toMatchObject({ name: 'New name', role: 'MANAGER', phone: user.phone });
  });

  it('rejects an update with nothing to change', async () => {
    const { user } = await createTestUser('CASHIER');
    expect(errorCode(await asOwner(UPDATE, { id: user.id, input: {} }))).toBe('BAD_USER_INPUT');
  });

  it('a new PIN replaces the old one and unlocks the account', async () => {
    const { user, pin } = await createTestUser('CASHIER');
    await UserModel.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() + 60_000) });

    await asOwner(UPDATE, { id: user.id, input: { pin: '9753' } });

    await expect(login({ phone: user.phone, pin })).rejects.toThrow('Invalid phone number or PIN.');
    await expect(login({ phone: user.phone, pin: '9753' })).resolves.toBeDefined();
  });

  it('a role change takes effect on the next request', async () => {
    const second = await createTestUser('OWNER');
    await asOwner(UPDATE, { id: second.user.id, input: { role: 'CASHIER' } });

    expect(errorCode(await execute(USERS, { token: second.token }))).toBe('FORBIDDEN');
  });

  it('deactivates and reactivates a user', async () => {
    const cashier = await createTestUser('CASHIER');

    const deactivated = await asOwner(DEACTIVATE, { id: cashier.user.id });
    expect(deactivated.data?.deactivateUser).toMatchObject({ active: false });
    await expect(login({ phone: cashier.user.phone, pin: cashier.pin })).rejects.toThrow();

    await asOwner(UPDATE, { id: cashier.user.id, input: { active: true } });
    await expect(login({ phone: cashier.user.phone, pin: cashier.pin })).resolves.toBeDefined();
  });

  it('stops the Owner from deactivating themselves', async () => {
    await createTestUser('OWNER');
    const result = await asOwner(DEACTIVATE, { id: owner.user.id });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.message).toBe('You cannot deactivate your own account.');
    expect((await UserModel.findById(owner.user.id))?.active).toBe(true);
  });

  it('keeps at least one active Owner', async () => {
    const demoteSelf = await asOwner(UPDATE, { id: owner.user.id, input: { role: 'MANAGER' } });
    expect(demoteSelf.errors?.[0]?.message).toBe('The shop must keep at least one active Owner.');

    const second = await createTestUser('OWNER');
    const deactivateOther = await asOwner(DEACTIVATE, { id: second.user.id });
    expect(deactivateOther.errors).toBeUndefined();

    const demoteSelfAgain = await asOwner(UPDATE, { id: owner.user.id, input: { role: 'MANAGER' } });
    expect(demoteSelfAgain.errors?.[0]?.message).toBe('The shop must keep at least one active Owner.');
  });

  it('returns NOT_FOUND for an unknown or malformed id', async () => {
    const unknown = await asOwner(DEACTIVATE, { id: '0123456789abcdef01234567' });
    const malformed = await asOwner(DEACTIVATE, { id: 'nope' });

    expect(errorCode(unknown)).toBe('NOT_FOUND');
    expect(errorCode(malformed)).toBe('NOT_FOUND');
  });
});

describe('staff management permissions', () => {
  const operations = [
    ['users', USERS, {}],
    ['createUser', CREATE, { input: newCashier }],
    ['updateUser', UPDATE, { id: '0123456789abcdef01234567', input: { name: 'X' } }],
    ['deactivateUser', DEACTIVATE, { id: '0123456789abcdef01234567' }],
  ] as const;

  it.each(['MANAGER', 'CASHIER', 'PRINT_OPERATOR'] as const)('%s gets FORBIDDEN on every operation', async (role) => {
    const { token } = await createTestUser(role);
    for (const [, query, variables] of operations) {
      expect(errorCode(await execute(query, { token, variables }))).toBe('FORBIDDEN');
    }
  });

  it('gives UNAUTHENTICATED without a token', async () => {
    for (const [, query, variables] of operations) {
      expect(errorCode(await execute(query, { variables }))).toBe('UNAUTHENTICATED');
    }
  });
});

describe('createFirstOwner (seed script)', () => {
  it('creates the first Owner once, then refuses', async () => {
    const owner = await createFirstOwner({ name: 'Shop Owner', phone: '0754000000', pin: '135790' });
    expect(owner.role).toBe('OWNER');

    await expect(
      createFirstOwner({ name: 'Another', phone: '0754000001', pin: '135790' }),
    ).rejects.toThrow('An Owner already exists.');
  });

  it('validates the input like any other user', async () => {
    await expect(createFirstOwner({ name: 'Owner', phone: 'bad', pin: '1' })).rejects.toThrow(/Invalid input/);
  });
});
