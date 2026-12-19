import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { loginByPhone } from '../../../test/login.ts';
import { login } from '../../auth/service.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { dropOldPhoneIndex, UserModel } from '../model.ts';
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
    await expect(loginByPhone('0712345678', '2468')).resolves.toBeDefined();
  });

  it('never exposes the PIN hash', async () => {
    const result = await asOwner('query { users { pinHash } }');
    expect(errorCode(result)).toBe('GRAPHQL_VALIDATION_FAILED');
  });

  it('rejects a phone number that is already used, whatever its format', async () => {
    await asOwner(CREATE, { input: newCashier });
    const result = await asOwner(CREATE, { input: { ...newCashier, name: 'Asha Two', phone: '+255 712 345 678' } });

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'A user with this phone number already exists.' },
    ]);
  });

  it('adds staff with no phone number, as many as needed, who log in by name and PIN', async () => {
    const first = await asOwner(CREATE, { input: { name: 'Juma', pin: '2468', role: 'CASHIER' } });
    const second = await asOwner(CREATE, { input: { name: 'Musa', pin: '1357', role: 'PRINT_OPERATOR' } });

    expect(first.errors).toBeUndefined();
    expect(second.errors).toBeUndefined();
    expect(first.data?.createUser).toMatchObject({ name: 'Juma', phone: null });
    const juma = await UserModel.findOne({ name: 'Juma' }).orFail();
    await expect(login({ userId: juma.id, pin: '2468' })).resolves.toBeDefined();
  });

  it('needs a phone number for an Owner, their recovery code goes with it', async () => {
    const issues = (await asOwner(CREATE, { input: { name: 'Second Owner', pin: '135790', role: 'OWNER' } })).errors?.[0]
      ?.extensions?.issues;
    expect(issues).toEqual([{ path: 'phone', message: 'An Owner needs a phone number: their recovery code goes with it.' }]);

    const { user } = await createTestUser('MANAGER');
    await UserModel.updateOne({ _id: user._id }, { phone: null });
    const promoted = await asOwner(UPDATE, { id: user.id, input: { role: 'OWNER' } });
    expect(promoted.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'An Owner needs a phone number: their recovery code goes with it.' },
    ]);
  });

  it("removes a staff member's phone when sent as null, but never an Owner's", async () => {
    const { user } = await createTestUser('CASHIER');
    const cleared = await asOwner(UPDATE, { id: user.id, input: { phone: null } });
    expect(cleared.errors).toBeUndefined();
    expect((await UserModel.findById(user.id).orFail()).phone).toBeNull();
    // Left out, it stays as it is.
    const { user: other } = await createTestUser('CASHIER');
    await asOwner(UPDATE, { id: other.id, input: { name: 'Renamed' } });
    expect((await UserModel.findById(other.id).orFail()).phone).toBe(other.phone);

    const { user: owner } = await createTestUser('OWNER');
    const refused = await asOwner(UPDATE, { id: owner.id, input: { phone: null } });
    expect(refused.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'phone', message: 'An Owner needs a phone number: their recovery code goes with it.' },
    ]);
    expect((await UserModel.findById(owner.id).orFail()).phone).toBe(owner.phone);
  });

  it('keeps names apart (case ignored), since staff tap their name to log in', async () => {
    await asOwner(CREATE, { input: { name: 'Asha', pin: '2468', role: 'CASHIER' } });
    const clash = await asOwner(CREATE, { input: { name: 'asha', pin: '1357', role: 'CASHIER' } });
    expect(clash.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'name', message: 'asha is already on the team: add something to tell them apart, like a surname.' },
    ]);

    // A deactivated Asha frees the name, but cannot come back while another Asha works here.
    const asha = await UserModel.findOne({ name: 'Asha' }).orFail();
    await asOwner(DEACTIVATE, { id: asha.id });
    expect((await asOwner(CREATE, { input: { name: 'Asha', pin: '1357', role: 'CASHIER' } })).errors).toBeUndefined();
    expect(errorCode(await asOwner(UPDATE, { id: asha.id, input: { active: true } }))).toBe('BAD_USER_INPUT');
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

    const result = await asOwner(UPDATE, { id: user.id, input: { name: 'New name', role: 'PRINT_OPERATOR' } });

    expect(result.data?.updateUser).toMatchObject({ name: 'New name', role: 'PRINT_OPERATOR', phone: user.phone });
  });

  it('rejects an update with nothing to change', async () => {
    const { user } = await createTestUser('CASHIER');
    expect(errorCode(await asOwner(UPDATE, { id: user.id, input: {} }))).toBe('BAD_USER_INPUT');
  });

  it('a new PIN replaces the old one and unlocks the account', async () => {
    const { user, pin } = await createTestUser('CASHIER');
    await UserModel.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() + 60_000) });

    await asOwner(UPDATE, { id: user.id, input: { pin: '9753' } });

    await expect(loginByPhone(user.phone, pin)).rejects.toThrow('Wrong PIN.');
    await expect(loginByPhone(user.phone, '9753')).resolves.toBeDefined();
  });

  it('a new PIN logs the user out of every older session', async () => {
    const cashier = await createTestUser('CASHIER');
    const ME = 'query { me { id } }';
    expect((await execute(ME, { token: cashier.token })).errors).toBeUndefined();

    await asOwner(UPDATE, { id: cashier.user.id, input: { pin: '9753' } });

    expect(errorCode(await execute(ME, { token: cashier.token }))).toBe('UNAUTHENTICATED');
    const fresh = await loginByPhone(cashier.user.phone, '9753');
    expect((await execute(ME, { token: fresh.token })).errors).toBeUndefined();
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
    await expect(loginByPhone(cashier.user.phone, cashier.pin)).rejects.toThrow();

    await asOwner(UPDATE, { id: cashier.user.id, input: { active: true } });
    await expect(loginByPhone(cashier.user.phone, cashier.pin)).resolves.toBeDefined();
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
    { permission: 'createUser', query: CREATE, variables: { input: newCashier } },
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

  it('makes a Cashier on 4 digits a Manager (reminded to choose 6), and never gives a Manager 4 digits', async () => {
    const owner = await createTestUser('OWNER');
    const cashier = await createTestUser('CASHIER', { pin: '1234' });
    const { user } = cashier;

    const promoted = await execute(UPDATE, { token: owner.token, variables: { id: user.id, input: { role: 'MANAGER' } } });
    expect(promoted.errors).toBeUndefined();
    const me = await execute<{ me: { mustChangePin: boolean } }>('{ me { mustChangePin } }', { token: cashier.token });
    expect(me.data?.me.mustChangePin).toBe(true);
    const withPin = await execute(UPDATE, { token: owner.token, variables: { id: user.id, input: { role: 'MANAGER', pin: '135790' } } });
    expect(withPin.errors).toBeUndefined();

    const shortPin = await execute(UPDATE, { token: owner.token, variables: { id: user.id, input: { pin: '1357' } } });
    expect(shortPin.errors?.[0]?.extensions?.issues).toEqual([{ path: 'pin', message: 'Owners and Managers need a 6-digit PIN' }]);
  });
});

describe('resetOwnerPin (yarn reset-pin)', () => {
  it('gives the Owner a new 6-digit PIN that works, unlocks them, ends old sessions and audits it', async () => {
    const owner = await createTestUser('OWNER', { phone: '0754000000', pin: '654321' });
    await UserModel.updateOne({ _id: owner.user._id }, { failedPinAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) });

    const { name, pin } = await resetOwnerPin('0754 000 000');

    expect(name).toBe(owner.user.name);
    expect(pin).toMatch(/^\d{6}$/);
    await expect(loginByPhone('0754000000', '654321')).rejects.toThrow();
    expect((await loginByPhone('0754000000', pin)).user.id).toBe(owner.user.id);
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

describe('dropOldPhoneIndex (start-up)', () => {
  it('replaces the old phone index, which allowed only one account without a phone', async () => {
    await createTestUser('OWNER');
    await UserModel.collection.dropIndex('phone_unique_when_set');
    await UserModel.collection.createIndex({ phone: 1 }, { unique: true, name: 'phone_1' });

    await dropOldPhoneIndex();

    const names = (await UserModel.collection.indexes()).map((index) => index.name);
    expect(names).toContain('phone_unique_when_set');
    expect(names).not.toContain('phone_1');
    await UserModel.create([{ name: 'A', role: 'CASHIER', pinHash: 'x' }, { name: 'B', role: 'CASHIER', pinHash: 'x' }]);
    await expect(dropOldPhoneIndex()).resolves.toBeUndefined();
  });
});
