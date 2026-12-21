import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { createPrintShop, printOrderInput, type PrintShop } from '../../../test/print-shop.ts';
import { startTestShift } from '../../../test/shifts.ts';
import { ShiftModel } from '../../shifts/model.ts';
import { VariantModel } from '../../stock/model.ts';
import { PrintOrderModel } from '../model.ts';

interface OrderView {
  id: string;
  number: string;
  status: string;
  paid: number;
  balance: number;
  uncollected: boolean;
  collected: { actorName: string } | null;
  customer: { balanceOwed: number };
}

const FIELDS = 'id number status paid balance uncollected collected { actorName } customer { balanceOwed }';
const CREATE = /* GraphQL */ `mutation ($input: CreatePrintOrderInput!) { createPrintOrder(input: $input) { ${FIELDS} } }`;
const MOVE = /* GraphQL */ `mutation ($id: ID!, $input: MovePrintJobInput!) { movePrintJob(id: $id, input: $input) { stage } }`;
const COLLECT = /* GraphQL */ `
  mutation ($id: ID!, $input: CollectPrintOrderInput) { collectPrintOrder(id: $id, input: $input) { ${FIELDS} } }
`;
const ORDERS = /* GraphQL */ `
  query ($filter: PrintOrderFilter) { printOrders(filter: $filter, first: 20) { items { number uncollected } } }
`;
const JOBS = /* GraphQL */ `query { printJobs { number } }`;

useTestDb();

let manager: TestUser;
let cashier: TestUser;
let shop: PrintShop;

beforeEach(async () => {
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  shop = await createPrintShop(manager.user);
  await startTestShift(cashier.token);
});

const as = <TData = Record<string, OrderView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

/** 2 M and 1 L for 104,000 with 52,000 paid, moved to ready unless told otherwise. */
async function order(ready = true): Promise<OrderView> {
  const result = await as(cashier, CREATE, { input: printOrderInput(shop) });
  const created = result.data?.createPrintOrder;
  if (!created) throw new Error(JSON.stringify(result.errors));
  if (ready) {
    for (const stage of ['PRINTING', 'QUALITY_CHECK', 'READY']) await as(manager, MOVE, { id: created.id, input: { stage } });
  }
  return created;
}

const variant = (id: string) => VariantModel.findById(id).lean().orFail();

const SUMMARY = /* GraphQL */ `query { printOrderSummary { openCount readyCount lateCount owingCount owingTotal } }`;
const CUSTOMER_SUMMARY = /* GraphQL */ `query { customerSummary { total newThisMonth owingCount owingTotal } }`;

describe('the summaries above the lists', () => {
  it('count the open, ready and late orders, and who still owes how much', async () => {
    // A: ready, half paid. B: still waiting and past due, half paid. C: collected and paid in full.
    await order();
    const late = await order(false);
    await PrintOrderModel.updateOne({ _id: late.id }, { dueDate: new Date(Date.now() - 3_600_000) });
    const done = await order();
    expect((await as(cashier, COLLECT, { id: done.id, input: { payments: [{ method: 'CASH', amount: 55_000 }] } })).errors).toBeUndefined();

    expect((await as(cashier, SUMMARY)).data?.printOrderSummary).toEqual({
      openCount: 2,
      readyCount: 1,
      lateCount: 1,
      owingCount: 2,
      owingTotal: 110_000,
    });
    // One customer, added this month, owing on both open orders.
    expect((await as(cashier, CUSTOMER_SUMMARY)).data?.customerSummary).toEqual({
      total: 1,
      newThisMonth: 1,
      owingCount: 1,
      owingTotal: 110_000,
    });
  });

  itEnforcesPermissions([
    { permission: 'printOrders', query: SUMMARY },
    { permission: 'customers', query: CUSTOMER_SUMMARY },
  ]);
});

describe('collectPrintOrder', () => {
  it('takes the balance, sells the held shirts and closes the order', async () => {
    const { id } = await order();
    const short = await as(cashier, COLLECT, { id, input: { payments: [{ method: 'CASH', amount: 50_000 }] } });
    expect(short.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'payments', message: '5000 is still to pay: take the full balance before handing it over.' },
    ]);

    const result = await as(cashier, COLLECT, { id, input: { payments: [{ method: 'MPESA', amount: 55_000, reference: 'QK1' }] } });
    expect(result.data?.collectPrintOrder).toMatchObject({
      status: 'COLLECTED',
      paid: 110_000,
      balance: 0,
      collected: { actorName: 'Asha Juma' },
      customer: { balanceOwed: 0 },
    });
    expect(await variant(shop.shirt.variantId)).toMatchObject({ onHand: 8, reserved: 0 });
    expect(await variant(shop.largeId)).toMatchObject({ onHand: 4, reserved: 0 });
    const shift = await ShiftModel.findOne({ userId: cashier.user._id }).lean().orFail();
    expect(shift.salesCount).toBe(1);
    expect(shift.takings).toMatchObject({ CASH: 55_000, MPESA: 55_000 });

    expect((await as(cashier, COLLECT, { id })).errors?.[0]?.message).toBe('P-000001 is already collected.');
    expect((await as(manager, JOBS)).data).toEqual({ printJobs: [] });
  });

  it('needs no payment when it is paid, and refuses an order that is not ready', async () => {
    const waiting = await order(false);
    expect((await as(cashier, COLLECT, { id: waiting.id })).errors?.[0]?.message).toBe(
      'P-000001 is not ready yet, so it cannot be collected.',
    );
    await as(cashier, /* GraphQL */ `mutation ($id: ID!, $input: AddPrintOrderPaymentInput!) { addPrintOrderPayment(id: $id, input: $input) { id } }`, {
      id: waiting.id,
      input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 55_000 }] },
    });
    for (const stage of ['PRINTING', 'QUALITY_CHECK', 'READY']) await as(manager, MOVE, { id: waiting.id, input: { stage } });
    expect((await as(cashier, COLLECT, { id: waiting.id })).data?.collectPrintOrder).toMatchObject({ status: 'COLLECTED' });
  });
});

describe('uncollected orders', () => {
  it('are ready for more than 14 days, and can be listed on their own', async () => {
    const old = await order();
    const recent = await order();
    const days = (n: number) => new Date(Date.now() - n * 24 * 3_600_000);
    await PrintOrderModel.updateOne({ _id: old.id }, { readyAt: days(15) });
    await PrintOrderModel.updateOne({ _id: recent.id }, { readyAt: days(13) });

    const all = await as<{ printOrders: { items: { number: string; uncollected: boolean }[] } }>(manager, ORDERS);
    expect(all.data?.printOrders.items).toEqual(
      expect.arrayContaining([
        { number: 'P-000001', uncollected: true },
        { number: 'P-000002', uncollected: false },
      ]),
    );
    const flagged = await as<{ printOrders: { items: { number: string }[] } }>(manager, ORDERS, { filter: { uncollectedOnly: true } });
    expect(flagged.data?.printOrders.items.map((item) => item.number)).toEqual(['P-000001']);
    const ready = await as<{ printOrders: { items: { number: string }[] } }>(manager, ORDERS, { filter: { stage: 'READY' } });
    expect(ready.data?.printOrders.items).toHaveLength(2);
  });
});

describe('permissions', () => {
  itEnforcesPermissions([
    { permission: 'collectPrintOrder', query: COLLECT, variables: { id: '000000000000000000000000' } },
  ]);
});
