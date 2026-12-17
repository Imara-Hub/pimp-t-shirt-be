import { beforeEach, describe, expect, it } from 'vitest';
import { shopDate } from '../../../lib/time/shop-time.ts';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { createPrintShop, printOrderInput, type PrintShop } from '../../../test/print-shop.ts';
import { openTestShift } from '../../../test/shifts.ts';

const REPORT = /* GraphQL */ `
  query ($input: ReportInput!) {
    report(input: $input) {
      from to
      money { salesCount tillSales tillRefunds printPayments printRefunds total }
      days { date salesCount tillNet printNet total }
      byMethod { method amount }
      margin { revenue cost profit }
      unpaid { count total orders { number balance } }
      stock { onHand reserved available costValue priceValue }
      shifts { userName cashDifference }
      cashDifference
    }
  }
`;
const SELL = /* GraphQL */ `mutation ($input: CreateSaleInput!) { createSale(input: $input) { id } }`;
const REFUND = /* GraphQL */ `mutation ($id: ID!, $input: RefundSaleInput!) { refundSale(id: $id, input: $input) { id } }`;
const ORDER = /* GraphQL */ `mutation ($input: CreatePrintOrderInput!) { createPrintOrder(input: $input) { id } }`;
const PAY = /* GraphQL */ `mutation ($id: ID!, $input: AddPrintOrderPaymentInput!) { addPrintOrderPayment(id: $id, input: $input) { id } }`;
const MOVE = /* GraphQL */ `mutation ($id: ID!, $input: MovePrintJobInput!) { movePrintJob(id: $id, input: $input) { stage } }`;
const COLLECT = /* GraphQL */ `mutation ($id: ID!) { collectPrintOrder(id: $id) { status } }`;
const CANCEL = /* GraphQL */ `mutation ($id: ID!, $input: CancelPrintOrderInput!) { cancelPrintOrder(id: $id, input: $input) { status } }`;
const CLOSE = /* GraphQL */ `mutation ($id: ID!, $input: CloseShiftInput!) { closeShift(id: $id, input: $input) { id } }`;

useTestDb();

let manager: TestUser;
let cashier: TestUser;
let shop: PrintShop;
let count = 0;

beforeEach(async () => {
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  shop = await createPrintShop(manager.user);
});

async function run<T = Record<string, { id: string }>>(user: TestUser, query: string, variables?: Record<string, unknown>) {
  const result = await execute<T>(query, { token: user.token, variables });
  if (result.errors) throw new Error(JSON.stringify(result.errors));
  return result.data as T;
}

const requestId = () => `report-${++count}-${Date.now()}`;
const sale = (quantity: number, method: string) =>
  run(cashier, SELL, {
    input: { clientRequestId: requestId(), lines: [{ variantId: shop.shirt.variantId, quantity }], payments: [{ method, amount: 15_000 * quantity }] },
  }).then((data) => data.createSale!.id);
const order = () => run(cashier, ORDER, { input: printOrderInput(shop) }).then((data) => data.createPrintOrder!.id);

describe('report', () => {
  it('adds up a day of sales, print orders, refunds and the cash-up', async () => {
    const cashierShift = await openTestShift(cashier.token);
    await openTestShift(manager.token);
    await sale(2, 'CASH');
    const refunded = await sale(1, 'MPESA');
    await run(manager, REFUND, { id: refunded, input: { reason: 'Wrong size' } });

    // A: 52,000 deposit, the 52,000 balance by M-Pesa, printed and collected. B: still owes 52,000. C: cancelled.
    const collected = await order();
    await run(cashier, PAY, { id: collected, input: { payments: [{ method: 'MPESA', amount: 52_000, reference: 'QK1' }] } });
    for (const stage of ['PRINTING', 'QUALITY_CHECK', 'READY']) await run(manager, MOVE, { id: collected, input: { stage } });
    await run(cashier, COLLECT, { id: collected });
    await order();
    const cancelled = await order();
    await run(manager, CANCEL, { id: cancelled, input: { reason: 'Customer changed design' } });
    // The cashier's drawer should hold 50,000 + 30,000 + 3 × 52,000; it is 1,000 short.
    await run(cashier, CLOSE, { id: cashierShift, input: { countedCash: 235_000 } });

    const today = shopDate(new Date());
    const { report } = await run<{ report: Record<string, unknown> }>(manager, REPORT, { input: { from: today, to: today } });
    expect(report).toMatchObject({
      from: today,
      to: today,
      money: { salesCount: 2, tillSales: 45_000, tillRefunds: 15_000, printPayments: 208_000, printRefunds: 52_000, total: 186_000 },
      days: [{ date: today, salesCount: 2, tillNet: 30_000, printNet: 156_000, total: 186_000 }],
      byMethod: [
        { method: 'CASH', amount: 134_000 },
        { method: 'MPESA', amount: 52_000 },
      ],
      // 2 shirts at 15,000 (cost 8,000), and the collected order: 104,000 (cost 3 × 13,500).
      margin: { revenue: 134_000, cost: 56_500, profit: 77_500 },
      unpaid: { count: 1, total: 52_000, orders: [{ number: 'P-000002', balance: 52_000 }] },
      shifts: [{ userName: 'Asha Juma', cashDifference: -1_000 }],
      cashDifference: -1_000,
    });
    const stock = report.stock as { onHand: number; reserved: number; available: number; costValue: number; priceValue: number };
    expect(stock.available).toBe(stock.onHand - stock.reserved);
    expect(stock.reserved).toBe(3);
    expect(stock).toMatchObject({ costValue: stock.onHand * 8_000, priceValue: stock.onHand * 15_000 });
  });

  it('gives a row for every day, and refuses a backwards or too long range', async () => {
    const result = await run<{ report: { days: { date: string; total: number }[] } }>(manager, REPORT, {
      input: { from: '2026-02-27', to: '2026-03-02' },
    });
    expect(result.report.days.map((day) => day.date)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    const issue = async (from: string, to: string) =>
      (await execute(REPORT, { token: manager.token, variables: { input: { from, to } } })).errors?.[0]?.extensions?.issues;
    expect(await issue('2026-03-02', '2026-03-01')).toEqual([{ path: 'to', message: 'must be on or after the start date' }]);
    expect(await issue('2026-01-01', '2026-06-01')).toEqual([{ path: 'to', message: 'a report covers at most 92 days' }]);
    expect(await issue('17/12/2026', '2026-12-17')).toEqual([expect.objectContaining({ path: 'input.from' })]);
  });
});

describe('permissions', () => {
  itEnforcesPermissions([{ permission: 'report', query: REPORT, variables: { input: { from: '2026-12-01', to: '2026-12-01' } } }]);
});
