import { beforeEach, describe, expect, it } from 'vitest';
import { shopDate, shopHour } from '../lib/time/shop-time.ts';
import { StockMovementModel, VariantModel } from '../modules/stock/model.ts';
import { useTestDb } from './db.ts';
import { createTestUser, type TestUser } from './factories.ts';
import { execute } from './graphql.ts';
import { createPrintShop, printOrderInput, type PrintShop } from './print-shop.ts';
import { startTestShift } from './shifts.ts';

const REPORT = /* GraphQL */ `
  query ($input: ReportInput!) {
    report(input: $input) {
      money { salesCount tillSales tillRefunds printPayments printRefunds total }
      days { date salesCount tillNet printNet total }
      byMethod { method amount }
      margin { revenue cost profit }
      shirtsSold
      topSellers { productName quantity }
      byHour { hour salesCount }
      biggestSale
      printOrdersTaken
      unpaid { count total orders { number balance } }
      stock { onHand reserved available costValue priceValue }
      shifts { userName cashDifference }
      cashDifference
    }
  }
`;
const SHIFT = /* GraphQL */ `query ($id: ID!) { shift(id: $id) { takings { method amount } } }`;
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

const sale = (quantity: number, method: string) =>
  run(cashier, SELL, {
    input: {
      clientRequestId: `shop-day-${++count}`,
      lines: [{ variantId: shop.shirt.variantId, quantity }],
      payments: [{ method, amount: 15_000 * quantity }],
    },
  }).then((data) => data.createSale!.id);
const order = () => run(cashier, ORDER, { input: printOrderInput(shop) }).then((data) => data.createPrintOrder!.id);

type Takings = { method: string; amount: number }[];

describe('a whole shop day', () => {
  it('ends with the tills, the report and the stock all agreeing', async () => {
    const cashierShift = await startTestShift(cashier.token);

    // Till: 2 shirts for cash; 1 by M-Pesa, refunded by the Manager.
    await sale(2, 'CASH');
    const refunded = await sale(1, 'MPESA');
    await run(manager, REFUND, { id: refunded, input: { reason: 'Wrong size' } });

    // Print orders (2 M + 1 L on 4 DTF sheets, TZS 110,000, half paid up front in cash):
    // A is paid off by M-Pesa, printed and collected; B still owes; C is cancelled and its deposit paid back.
    const collected = await order();
    await run(cashier, PAY, { id: collected, input: { clientRequestId: 'shop-day-pay', payments: [{ method: 'MPESA', amount: 55_000, reference: 'QK1' }] } });
    for (const stage of ['PRINTING', 'QUALITY_CHECK', 'READY']) await run(manager, MOVE, { id: collected, input: { stage } });
    await run(cashier, COLLECT, { id: collected });
    await order();
    const cancelled = await order();
    await run(manager, CANCEL, { id: cancelled, input: { reason: 'Customer changed design' } });

    // Cash-up: the day started from 0, and the refunds came out of the same drawer, so it should hold
    // 30,000 + 3 × 55,000 − 55,000 = 140,000. The Manager counts it 1,000 short.
    await run(manager, CLOSE, { id: cashierShift, input: { countedCash: 139_000 } });

    const today = shopDate(new Date());
    const { report } = await run<{ report: Record<string, unknown> & { byMethod: Takings; stock: Record<string, number> } }>(
      manager,
      REPORT,
      { input: { from: today, to: today } },
    );
    expect(report).toMatchObject({
      money: { salesCount: 2, tillSales: 45_000, tillRefunds: 15_000, printPayments: 220_000, printRefunds: 55_000, total: 195_000 },
      days: [{ date: today, salesCount: 2, tillNet: 30_000, printNet: 165_000, total: 195_000 }],
      // 2 shirts at 15,000 (cost 8,000), and order A at 110,000 (cost 3 shirts × 8,000; sheets cost nothing yet).
      margin: { revenue: 140_000, cost: 40_000, profit: 100_000 },
      // 2 shirts at the till (the refunded one left out) and the 3 of order A.
      shirtsSold: 5,
      topSellers: [{ productName: 'Classic round neck', quantity: 5 }],
      biggestSale: 30_000,
      printOrdersTaken: 3,
      unpaid: { count: 1, total: 55_000, orders: [{ number: 'P-000002', balance: 55_000 }] },
      shifts: [{ userName: 'Asha Juma', cashDifference: -1_000 }],
      cashDifference: -1_000,
    });

    // Both till sales, the refunded one too, in the hours they were made (a test running over the hour splits them).
    const byHour = report.byHour as { hour: number; salesCount: number }[];
    expect(byHour.reduce((sum, row) => sum + row.salesCount, 0)).toBe(2);
    expect(byHour.every((row) => row.hour >= 0 && row.hour <= shopHour(new Date()))).toBe(true);

    // Every shilling the report counts went through the till, method by method.
    const { shift } = await run<{ shift: { takings: Takings } }>(manager, SHIFT, { id: cashierShift });
    expect(report.byMethod).toEqual(shift.takings.filter(({ amount }) => amount !== 0));
    expect(report.byMethod).toEqual([
      { method: 'CASH', amount: 140_000 },
      { method: 'MPESA', amount: 55_000 },
    ]);

    // Stock: M 10 → 8 sold → 7 → 8 returned → 6 collected; L 5 → 4 collected; order B holds 2 M + 1 L.
    const variants = await VariantModel.find({ productId: (await VariantModel.findById(shop.shirt.variantId))!.productId }).lean();
    expect(variants.map(({ size, onHand, reserved }) => ({ size, onHand, reserved })).sort((a, b) => a.size.localeCompare(b.size))).toEqual([
      { size: 'L', onHand: 4, reserved: 1 },
      { size: 'M', onHand: 6, reserved: 2 },
    ]);
    expect(report.stock).toMatchObject({ onHand: 10, reserved: 3, available: 7, costValue: 80_000, priceValue: 150_000 });
    // And the movement log explains every change from the starting 15.
    const movements = await StockMovementModel.find({ variantId: { $in: variants.map((variant) => variant._id) } }).sort({ _id: 1 }).lean();
    const last = new Map(movements.map((movement) => [movement.variantId.toString(), movement]));
    expect([...last.values()].reduce((sum, movement) => sum + movement.onHandAfter, 0)).toBe(10);
    expect([...last.values()].reduce((sum, movement) => sum + movement.reservedAfter, 0)).toBe(3);
  });
});
