import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { login } from '../../auth/service.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { UserModel } from '../model.ts';
import { resetOwnerPin } from '../service.ts';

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

useTestDb();

describe('staff management', () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await createTestUser('OWNER');
  });

  function asOwner<TData = Record<string, UserView>>(query: string, variables?: Record<string, unknown>) {
    return execute<TData>(query, { token: owner.token, variables });
  }

  it('never exposes the PIN hash, and takes no PIN: staff choose their own through a link', async () => {
    expect(errorCode(await asOwner('query { users { pinHash } }'))).toBe('GRAPHQL_VALIDATION_FAILED');
    const withPin = await asOwner(UPDATE, { id: owner.user.id, input: { pin: '135790' } });
    expect(errorCode(withPin)).toBe('BAD_USER_INPUT');
    expect(errorCode(await asOwner('mutation { createUser(input: {}) { id } }'))).toBe('GRAPHQL_VALIDATION_FAILED');
  });

  it('rejects a phone number that is already used, whatever its format', async () => {
    await createTestUser('CASHIER', { phone: '0712345678' });
    const { user } = await createTestUser('CASHIER');
    const result = await asOwner(UPDATE, { id: user.id, input: { phone: '+255 712 345 678' } });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'A user with this phone number already exists.' },
    ]);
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

    const result = await asOwner(UPDATE, { id: user.id, input: { name: 'New name', role: 'PRINT_OPERATOR' } });

    expect(result.data?.updateUser).toMatchObject({ name: 'New name', role: 'PRINT_OPERATOR', phone: user.phone });
  });

  it('rejects an update with nothing to change', async () => {
    const { user } = await createTestUser('CASHIER');
    expect(errorCode(await asOwner(UPDATE, { id: user.id, input: {} }))).toBe('BAD_USER_INPUT');
  });

  it('a token from before a deactivation stays dead after reactivation', async () => {
    const cashier = await createTestUser('CASHIER');

    await asOwner(DEACTIVATE, { id: cashier.user.id });
    await asOwner(UPDATE, { id: cashier.user.id, input: { active: true } });

    expect(errorCode(await execute('query { me { id } }', { token: cashier.token }))).toBe('UNAUTHENTICATED');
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
  const unknownId = '0123456789abcdef01234567';
  itEnforcesPermissions([
    { permission: 'users', query: USERS },
    { permission: 'updateUser', query: UPDATE, variables: { id: unknownId, input: { name: 'X' } } },
    { permission: 'deactivateUser', query: DEACTIVATE, variables: { id: unknownId } },
  ]);
});

describe('PIN rule for new and changed PINs', () => {
  it.each(['12345', '123', '1234567'])('refuses %s: a PIN must be 4 or 6 digits', async (pin) => {
    await expect(createTestUser('CASHIER', { pin })).rejects.toThrow('pin: must be 4 or 6 digits');
  });

  it.each(['OWNER', 'MANAGER'] as const)('gives a new %s a 6-digit PIN only', async (role) => {
    await expect(createTestUser(role, { pin: '1234' })).rejects.toThrow('pin: Owners and Managers need a 6-digit PIN');
    expect((await createTestUser(role, { pin: '123456' })).user.pinLength).toBe(6);
  });

  it('makes a Cashier on 4 digits a Manager, who then must choose 6 digits before anything else', async () => {
    const owner = await createTestUser('OWNER');
    const cashier = await createTestUser('CASHIER', { pin: '1234' });

    const promoted = await execute(UPDATE, { token: owner.token, variables: { id: cashier.user.id, input: { role: 'MANAGER' } } });
    expect(promoted.errors).toBeUndefined();
    const me = await execute<{ me: { mustChangePin: boolean } }>('{ me { mustChangePin } }', { token: cashier.token });
    expect(me.data?.me.mustChangePin).toBe(true);
    expect(errorCode(await execute('{ products { id } }', { token: cashier.token }))).toBe('PIN_CHANGE_REQUIRED');
  });
});

describe('resetOwnerPin (yarn reset-pin)', () => {
  it('gives the Owner a new 6-digit PIN that works, unlocks them, ends old sessions and audits it', async () => {
    const owner = await createTestUser('OWNER', { phone: '0754000000', pin: '654321' });
    await UserModel.updateOne({ _id: owner.user._id }, { failedPinAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) });

    const { name, pin } = await resetOwnerPin('0754 000 000');

    expect(name).toBe(owner.user.name);
    expect(pin).toMatch(/^\d{6}$/);
    await expect(login({ phone: '0754000000', pin: '654321' })).rejects.toThrow();
    expect((await login({ phone: '0754000000', pin })).user.id).toBe(owner.user.id);
    expect(errorCode(await execute('{ me { id } }', { token: owner.token }))).toBe('UNAUTHENTICATED');
    expect(await AuditLogModel.findOne({ action: 'USER_UPDATED', entityId: owner.user._id }).lean()).toMatchObject({
      actorName: owner.user.name,
      changes: [{ field: 'pin', to: 'changed' }],
    });
  });

  it('only resets an active Owner', async () => {
    await createTestUser('CASHIER', { phone: '0712345678' });
    await expect(resetOwnerPin('0712345678')).rejects.toThrow('No active Owner has this phone number.');
    await expect(resetOwnerPin('0799999999')).rejects.toThrow('No active Owner has this phone number.');
  });
});
