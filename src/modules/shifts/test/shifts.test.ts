import { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { START_SHIFT, SHIFT_FIELDS, startTestShift } from '../../../test/shifts.ts';
import { ShiftModel } from '../model.ts';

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
const SHIFT_BY_ID = /* GraphQL */ `query ($id: ID!) { shift(id: $id) { ${SHIFT_FIELDS} } }`;

useTestDb();

let cashier: TestUser;
let manager: TestUser;

beforeEach(async () => {
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
});

const as = <TData = Record<string, ShiftView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

/** Makes a shift look as if it was opened yesterday. */
async function openedYesterday(id: string): Promise<void> {
  await ShiftModel.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 86_400_000) } });
}

describe('starting the day', () => {
  it('starts from 0 with nothing taken, and gives the same shift for the rest of the day', async () => {
    const result = await as(cashier, START_SHIFT);

    expect(result.data?.startShift).toMatchObject({
      userName: 'Asha Juma',
      status: 'OPEN',
      openingFloat: 0,
      salesCount: 0,
      expectedCash: 0,
      countedCash: null,
      cashDifference: null,
    });
    expect(result.data?.startShift?.takings.map((t) => t.method)).toEqual([
      'CASH',
      'MPESA',
      'MIXX_BY_YAS',
      'AIRTEL_MONEY',
      'HALOPESA',
      'BANK',
    ]);
    expect(result.data?.startShift?.takings.every((t) => t.amount === 0)).toBe(true);
    expect((await as(cashier, MY_SHIFT)).data?.myShift?.id).toBe(result.data?.startShift?.id);
    expect((await as(cashier, START_SHIFT)).data?.startShift?.id).toBe(result.data?.startShift?.id);
  });

  it('opens one shift when the app opens on two devices at once', async () => {
    const results = await Promise.all([0, 1, 2].map(() => as(cashier, START_SHIFT)));

    expect(results.map((r) => r.errors)).toEqual([undefined, undefined, undefined]);
    expect(new Set(results.map((r) => r.data?.startShift?.id)).size).toBe(1);
    expect(await ShiftModel.countDocuments({ userId: cashier.user._id })).toBe(1);
  });

  it("closes yesterday's forgotten shift uncounted and starts a new one at 0", async () => {
    const yesterday = await startTestShift(cashier.token);
    await openedYesterday(yesterday);
    expect((await as(cashier, MY_SHIFT)).data?.myShift).toBeNull();

    const today = await startTestShift(cashier.token);

    expect(today).not.toBe(yesterday);
    expect((await as(manager, SHIFT_BY_ID, { id: yesterday })).data?.shift).toMatchObject({
      status: 'CLOSED',
      countedCash: null,
      cashDifference: null,
      closedByName: null,
    });
  });
});

describe('closing a shift', () => {
  it("lets a Manager count the cashier's drawer, and the next start that day is a fresh shift", async () => {
    const id = await startTestShift(cashier.token);
    const result = await as(manager, CLOSE, { id, input: { countedCash: 1_500, note: '  Customer left the change ' } });

    expect(result.data?.closeShift).toMatchObject({
      status: 'CLOSED',
      userName: 'Asha Juma',
      expectedCash: 0,
      countedCash: 1_500,
      cashDifference: 1_500,
      note: 'Customer left the change',
      closedByName: 'Baraka Mollel',
    });
    expect((await as(cashier, MY_SHIFT)).data?.myShift).toBeNull();
    expect(await startTestShift(cashier.token)).not.toBe(id);
  });

  it('refuses to close a shift twice, or with a negative count', async () => {
    const id = await startTestShift(cashier.token);
    expect(errorCode(await as(manager, CLOSE, { id, input: { countedCash: -1 } }))).toBe('BAD_USER_INPUT');
    await as(manager, CLOSE, { id, input: { countedCash: 0 } });
    const again = await as(manager, CLOSE, { id, input: { countedCash: 0 } });
    expect(again.errors?.[0]?.message).toBe('This shift is already closed.');
  });
});

describe('listing shifts', () => {
  it('shows a Cashier only their own, and a Manager everyone', async () => {
    const otherCashier = await createTestUser('CASHIER');
    const mine = await startTestShift(cashier.token);
    const theirs = await startTestShift(otherCashier.token);
    const list = async (user: TestUser) =>
      (await as<{ shifts: { items: { id: string }[] } }>(user, SHIFTS)).data?.shifts.items.map((s) => s.id);

    expect(await list(cashier)).toEqual([mine]);
    expect(await list(manager)).toEqual([theirs, mine]);
    expect(errorCode(await as(cashier, SHIFT, { id: theirs }))).toBe('NOT_FOUND');
    expect((await as(manager, SHIFT, { id: mine })).data?.shift).toEqual({ id: mine });
  });

  it('filters by status', async () => {
    const id = await startTestShift(cashier.token);
    await as(manager, CLOSE, { id, input: { countedCash: 0 } });
    await startTestShift(cashier.token);
    const closed = await as<{ shifts: { items: { status: string }[] } }>(manager, SHIFTS, { filter: { status: 'CLOSED' } });
    expect(closed.data?.shifts.items.map((s) => s.status)).toEqual(['CLOSED']);
  });
});

describe('shift permissions', () => {
  const someId = '64b000000000000000000000';
  itEnforcesPermissions([
    { permission: 'myShift', query: MY_SHIFT },
    { permission: 'startShift', query: START_SHIFT },
    { permission: 'closeShift', query: CLOSE, variables: { id: someId, input: { countedCash: 0 } } },
    { permission: 'shift', query: SHIFTS },
    { permission: 'shift', query: SHIFT, variables: { id: someId } },
  ]);
});
