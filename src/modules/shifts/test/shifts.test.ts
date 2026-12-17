import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { OPEN_SHIFT, SHIFT_FIELDS, openTestShift } from '../../../test/shifts.ts';

interface ShiftView {
  id: string;
  userName: string;
  status: string;
  openingFloat: number;
  salesCount: number;
  expectedCash: number;
  countedCash: number | null;
  cashDifference: number | null;
  note: string | null;
  closedByName: string | null;
  takings: { method: string; amount: number }[];
}

const MY_SHIFT = /* GraphQL */ `query { myShift { ${SHIFT_FIELDS} } }`;
const CLOSE = /* GraphQL */ `
  mutation ($id: ID!, $input: CloseShiftInput!) { closeShift(id: $id, input: $input) { ${SHIFT_FIELDS} } }
`;
const SHIFTS = /* GraphQL */ `
  query ($filter: ShiftFilter) { shifts(filter: $filter, first: 10) { items { id userName status } nextCursor } }
`;
const SHIFT = /* GraphQL */ `query ($id: ID!) { shift(id: $id) { id } }`;

useTestDb();

let cashier: TestUser;
let manager: TestUser;

beforeEach(async () => {
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
});

const as = <TData = Record<string, ShiftView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

describe('opening a shift', () => {
  it('starts with the float as the expected cash and nothing taken', async () => {
    const result = await as(cashier, OPEN_SHIFT, { input: { openingFloat: 50_000 } });

    expect(result.data?.openShift).toMatchObject({
      userName: 'Asha Juma',
      status: 'OPEN',
      openingFloat: 50_000,
      salesCount: 0,
      expectedCash: 50_000,
      countedCash: null,
      cashDifference: null,
    });
    expect(result.data?.openShift?.takings.map((t) => t.method)).toEqual([
      'CASH',
      'MPESA',
      'MIXX_BY_YAS',
      'AIRTEL_MONEY',
      'HALOPESA',
      'BANK',
    ]);
    expect(result.data?.openShift?.takings.every((t) => t.amount === 0)).toBe(true);
    expect((await as(cashier, MY_SHIFT)).data?.myShift?.id).toBe(result.data?.openShift?.id);
  });

  it('allows one open shift per person, even when two opens race', async () => {
    const results = await Promise.all([0, 1, 2].map(() => as(cashier, OPEN_SHIFT, { input: { openingFloat: 0 } })));

    expect(results.filter((r) => r.data?.openShift)).toHaveLength(1);
    expect(results.filter((r) => r.errors?.[0]?.message === 'You already have an open shift.')).toHaveLength(2);
  });

  it('refuses a negative float', async () => {
    expect(errorCode(await as(cashier, OPEN_SHIFT, { input: { openingFloat: -1 } }))).toBe('BAD_USER_INPUT');
  });
});

describe('closing a shift', () => {
  it('records the counted cash and how far it is from the expected cash', async () => {
    const id = await openTestShift(cashier.token, 50_000);
    const result = await as(cashier, CLOSE, { id, input: { countedCash: 48_500, note: '  Gave wrong change ' } });

    expect(result.data?.closeShift).toMatchObject({
      status: 'CLOSED',
      expectedCash: 50_000,
      countedCash: 48_500,
      cashDifference: -1_500,
      note: 'Gave wrong change',
      closedByName: 'Asha Juma',
    });
    expect((await as(cashier, MY_SHIFT)).data?.myShift).toBeNull();
    // Closed, so a new one can open.
    await openTestShift(cashier.token);
  });

  it('refuses to close a shift twice', async () => {
    const id = await openTestShift(cashier.token);
    await as(cashier, CLOSE, { id, input: { countedCash: 50_000 } });
    const again = await as(cashier, CLOSE, { id, input: { countedCash: 50_000 } });
    expect(again.errors?.[0]?.message).toBe('This shift is already closed.');
  });

  it("lets a Manager close a cashier's forgotten shift, but not another cashier", async () => {
    const id = await openTestShift(cashier.token);
    const otherCashier = await createTestUser('CASHIER');

    expect(errorCode(await as(otherCashier, CLOSE, { id, input: { countedCash: 0 } }))).toBe('FORBIDDEN');
    const closed = await as(manager, CLOSE, { id, input: { countedCash: 50_000 } });
    expect(closed.data?.closeShift).toMatchObject({ status: 'CLOSED', userName: 'Asha Juma', closedByName: 'Baraka Mollel' });
  });
});

describe('listing shifts', () => {
  it('shows a Cashier only their own, and a Manager everyone', async () => {
    const mine = await openTestShift(cashier.token);
    const theirs = await openTestShift(manager.token);
    const list = async (user: TestUser) =>
      (await as<{ shifts: { items: { id: string }[] } }>(user, SHIFTS)).data?.shifts.items.map((s) => s.id);

    expect(await list(cashier)).toEqual([mine]);
    expect(await list(manager)).toEqual([theirs, mine]);
    expect(errorCode(await as(cashier, SHIFT, { id: theirs }))).toBe('NOT_FOUND');
    expect((await as(manager, SHIFT, { id: mine })).data?.shift).toEqual({ id: mine });
  });

  it('filters by status', async () => {
    const id = await openTestShift(cashier.token);
    await as(cashier, CLOSE, { id, input: { countedCash: 50_000 } });
    await openTestShift(cashier.token);
    const closed = await as<{ shifts: { items: { status: string }[] } }>(manager, SHIFTS, { filter: { status: 'CLOSED' } });
    expect(closed.data?.shifts.items.map((s) => s.status)).toEqual(['CLOSED']);
  });
});

describe('shift permissions', () => {
  const someId = '64b000000000000000000000';
  itEnforcesPermissions([
    { permission: 'myShift', query: MY_SHIFT },
    { permission: 'openShift', query: OPEN_SHIFT, variables: { input: { openingFloat: 0 } } },
    { permission: 'closeShift', query: CLOSE, variables: { id: someId, input: { countedCash: 0 } } },
    { permission: 'shift', query: SHIFTS },
    { permission: 'shift', query: SHIFT, variables: { id: someId } },
  ]);
});
