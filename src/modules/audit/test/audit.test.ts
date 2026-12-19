import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import type { Role } from '../../../shared/constants/roles.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { signUpOwner } from '../../auth/service.ts';
import { UserModel } from '../../users/model.ts';
import { deactivateUser, updateUser } from '../../users/service.ts';
import { loginByPhone } from '../../../test/login.ts';
import { AuditLogModel } from '../model.ts';

interface EntryView {
  id: string;
  actorId: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  changes: { field: string; from: string | null; to: string | null }[];
  reason: string | null;
  createdAt: string;
}

interface AuditLogData {
  auditLog: { items: EntryView[]; total: number };
}

const AUDIT_LOG = /* GraphQL */ `
  query ($filter: AuditLogFilter, $first: Int!, $offset: Int) {
    auditLog(filter: $filter, first: $first, offset: $offset) {
      items { id actorId actorName action entityType entityId changes { field from to } reason createdAt }
      total
    }
  }
`;
const CREATE = /* GraphQL */ `
  mutation ($input: CreateUserInput!) { createUser(input: $input) { id } }
`;

useTestDb();

/** A test user whose own USER_CREATED entry is removed, so a test sees only the entries it causes. */
async function setUpUser(role: Role, overrides: Parameters<typeof createTestUser>[1] = {}): Promise<TestUser> {
  const testUser = await createTestUser(role, overrides);
  await AuditLogModel.deleteMany({ entityId: testUser.user._id });
  return testUser;
}

describe('audit entries for staff changes', () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await setUpUser('OWNER', { name: 'Neema' });
  });

  async function entriesFor(entityId: string) {
    return AuditLogModel.find({ entityId }).sort({ _id: 1 }).lean();
  }

  it('records who created a user and with what details, without the PIN', async () => {
    const result = await execute<{ createUser: { id: string } }>(CREATE, {
      token: owner.token,
      variables: { input: { name: 'Asha', phone: '0712345678', pin: '2468', role: 'CASHIER' } },
    });
    const id = result.data?.createUser.id ?? '';

    const [entry, ...rest] = await entriesFor(id);
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ action: 'USER_CREATED', entityType: 'USER', actorName: 'Neema' });
    expect(entry?.actorId?.toString()).toBe(owner.user.id);
    expect(entry?.changes).toEqual([
      { field: 'name', from: null, to: 'Asha' },
      { field: 'phone', from: null, to: '+255712345678' },
      { field: 'role', from: null, to: 'CASHIER' },
    ]);
    expect(JSON.stringify(entry)).not.toMatch(/2468|pinHash|\$2[aby]\$/);
  });

  it('records only the fields that changed, and a PIN change only as "changed"', async () => {
    const { user } = await setUpUser('CASHIER', { name: 'Old' });

    await updateUser(owner.user, user.id, { name: 'New', role: 'CASHIER', pin: '9753' });

    const [entry] = await entriesFor(user.id);
    expect(entry?.action).toBe('USER_UPDATED');
    expect(entry?.changes).toEqual([
      { field: 'name', from: 'Old', to: 'New' },
      { field: 'pin', from: null, to: 'changed' },
    ]);
    expect(JSON.stringify(entry)).not.toMatch(/9753|\$2[aby]\$/);
  });

  it('writes nothing when nothing actually changes', async () => {
    const { user } = await setUpUser('CASHIER', { name: 'Same' });

    await updateUser(owner.user, user.id, { name: 'Same' });

    expect(await entriesFor(user.id)).toHaveLength(0);
  });

  it('records deactivation and reactivation', async () => {
    const { user } = await setUpUser('CASHIER');

    await deactivateUser(owner.user, user.id);
    await updateUser(owner.user, user.id, { active: true });

    const entries = await entriesFor(user.id);
    expect(entries.map((entry) => [entry.action, entry.changes])).toEqual([
      ['USER_DEACTIVATED', [{ field: 'active', from: 'true', to: 'false' }]],
      ['USER_UPDATED', [{ field: 'active', from: 'false', to: 'true' }]],
    ]);
  });

  it('writes no entry when the change is refused', async () => {
    const { user } = await setUpUser('CASHIER', { phone: '0712345678' });
    const other = await setUpUser('CASHIER');

    await expect(updateUser(owner.user, other.user.id, { phone: '0712345678' })).rejects.toThrow();
    await expect(deactivateUser(owner.user, owner.user.id)).rejects.toThrow();

    expect(await AuditLogModel.countDocuments()).toBe(0);
    expect((await UserModel.findById(other.user.id))?.phone).toBe(other.user.phone);
    expect(user.phone).toBe('+255712345678');
  });

  it('saves the change and its entry together: if the entry fails, the change is undone', async () => {
    const { user } = await setUpUser('CASHIER', { name: 'Before' });
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('audit write failed'));

    await expect(updateUser(owner.user, user.id, { name: 'After' })).rejects.toThrow('audit write failed');

    expect((await UserModel.findById(user.id))?.name).toBe('Before');
  });

  it('records the first Owner as creating their own account at sign-up', async () => {
    await UserModel.deleteMany({});

    const { user } = await signUpOwner({ name: 'Founder', phone: '0754000000', pin: '135790' });

    const [entry] = await entriesFor(user.id);
    expect(entry).toMatchObject({ action: 'USER_CREATED', actorName: 'Founder' });
    expect(entry?.actorId?.toString()).toBe(user.id);
  });

  it('records an automatic lockout after 5 wrong PINs', async () => {
    const { user } = await setUpUser('CASHIER', { phone: '0712345678', pin: '4321' });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await loginByPhone('0712345678', '0000').catch(() => undefined);
    }

    const entries = await entriesFor(user.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ action: 'USER_LOCKED', actorName: 'SYSTEM', reason: '5 wrong PINs in a row: locked for 15 minutes' });
  });

  it('never lets two Owners remove each other at the same moment', async () => {
    const second = await setUpUser('OWNER');

    const results = await Promise.allSettled([
      updateUser(owner.user, second.user.id, { role: 'MANAGER' }),
      updateUser(second.user, owner.user.id, { role: 'MANAGER' }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await UserModel.countDocuments({ role: 'OWNER', active: true })).toBe(1);
  });
});

describe('auditLog query', () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await createTestUser('OWNER');
    await AuditLogModel.deleteMany({});
  });

  function query(variables: Record<string, unknown>) {
    return execute<AuditLogData>(AUDIT_LOG, { token: owner.token, variables });
  }

  it('lists entries newest first, a page at a time, with how many there are', async () => {
    const { user } = await createTestUser('CASHIER', { name: 'n0' });
    for (const name of ['n1', 'n2', 'n3', 'n4']) {
      await updateUser(owner.user, user.id, { name });
    }

    const page1 = await query({ first: 3 });
    const page2 = await query({ first: 3, offset: 3 });

    const names = [...(page1.data?.auditLog.items ?? []), ...(page2.data?.auditLog.items ?? [])].map(
      (entry) => entry.changes.find((change) => change.field === 'name')?.to,
    );
    expect(names).toEqual(['n4', 'n3', 'n2', 'n1', 'n0']);
    expect(page1.data?.auditLog.items[0]).toMatchObject({ actorId: owner.user.id, entityId: user.id });
    expect(page1.data?.auditLog.total).toBe(5);
    expect(page2.data?.auditLog.items).toHaveLength(2);
  });

  it('filters by entity, actor, action and date range', async () => {
    await createTestUser('CASHIER'); // an unrelated entity the entity filter must leave out
    const b = await createTestUser('CASHIER');
    await deactivateUser(owner.user, b.user.id);

    const byEntity = await query({ filter: { entityType: 'USER', entityId: b.user.id }, first: 50 });
    const byAction = await query({ filter: { action: 'USER_DEACTIVATED' }, first: 50 });
    const byActor = await query({ filter: { actorId: owner.user.id }, first: 50 });
    const future = await query({ filter: { from: new Date(Date.now() + 60_000).toISOString() }, first: 50 });

    expect(byEntity.data?.auditLog.items.map((entry) => entry.action)).toEqual(['USER_DEACTIVATED', 'USER_CREATED']);
    expect(byAction.data?.auditLog.items).toHaveLength(1);
    expect(byActor.data?.auditLog.items.map((entry) => entry.entityId)).toEqual([b.user.id]);
    expect(future.data?.auditLog.items).toHaveLength(0);
  });

  it.each([
    [{ first: 0 }],
    [{ first: 201 }],
    [{ first: 10, offset: -1 }],
    [{ first: 10, filter: { entityId: 'nope' } }],
    [{ first: 10, filter: { from: '2026-12-15T00:00:00Z', to: '2026-12-14T00:00:00Z' } }],
  ])('rejects bad paging or filters: %j', async (variables) => {
    expect(errorCode(await query(variables))).toBe('BAD_USER_INPUT');
  });

  itEnforcesPermissions([{ permission: 'auditLog', query: AUDIT_LOG, variables: { first: 10 } }]);
});
