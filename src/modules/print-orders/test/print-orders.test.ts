import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestStock, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { createPrintShop, printOrderInput, type PrintShop } from '../../../test/print-shop.ts';
import { openTestShift } from '../../../test/shifts.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { ShiftModel } from '../../shifts/model.ts';
import { StockMovementModel, VariantModel } from '../../stock/model.ts';

interface OrderView {
  id: string;
  number: string;
  status: string;
  colour: string;
  total: number;
  paid: number;
  balance: number;
  depositDue: number;
  shirtCount: number;
  customer: { name: string; balanceOwed: number };
  lines: { kind: string; size: string | null; sku: string | null; quantity: number; unitPrice: number; costAtSale: number | null }[];
  payments: { method: string; amount: number; reference: string | null; cashierName: string }[];
  cancellation: { reason: string; actorName: string; refunds: { method: string; amount: number }[] } | null;
}

const ORDER_FIELDS = `id number status colour total paid balance depositDue shirtCount customer { name balanceOwed }
  lines { kind size sku quantity unitPrice costAtSale } payments { method amount reference cashierName }
  cancellation { reason actorName refunds { method amount } }`;
const QUOTE = /* GraphQL */ `
  query ($input: PrintOrderQuoteInput!) {
    quotePrintOrder(input: $input) { total depositDue lines { kind size quantity unitPrice lineTotal costAtSale } }
  }
`;
const CREATE = /* GraphQL */ `
  mutation ($input: CreatePrintOrderInput!) { createPrintOrder(input: $input) { ${ORDER_FIELDS} } }
`;
const PAY = /* GraphQL */ `
  mutation ($id: ID!, $input: AddPrintOrderPaymentInput!) { addPrintOrderPayment(id: $id, input: $input) { ${ORDER_FIELDS} } }
`;
const CANCEL = /* GraphQL */ `
  mutation ($id: ID!, $input: CancelPrintOrderInput!) { cancelPrintOrder(id: $id, input: $input) { ${ORDER_FIELDS} } }
`;
const ORDERS = /* GraphQL */ `
  query ($filter: PrintOrderFilter) { printOrders(filter: $filter, first: 20) { items { number } nextCursor } }
`;
const ORDER = /* GraphQL */ `query ($id: ID!) { printOrder(id: $id) { ${ORDER_FIELDS} } }`;

useTestDb();

let cashier: TestUser;
let manager: TestUser;
let shop: PrintShop;
let shirt: TestStock;
let largeId: string;
let customerId: string;

beforeEach(async () => {
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  shop = await createPrintShop(manager.user);
  ({ shirt, largeId, customerId } = shop);
});

const as = <TData = Record<string, OrderView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

const orderInput = (overrides: Record<string, unknown> = {}) => printOrderInput(shop, overrides);

async function order(user: TestUser, overrides: Record<string, unknown> = {}): Promise<OrderView> {
  const result = await as(user, CREATE, { input: orderInput(overrides) });
  expect(result.errors).toBeUndefined();
  const created = result.data?.createPrintOrder;
  if (!created) throw new Error('No order returned.');
  return created;
}

const variant = (id: string) => VariantModel.findById(id).orFail();

describe('quotePrintOrder', () => {
  it('prices the shirts, the DTF sheets at 15,000 each whatever the print positions, and the fees', async () => {
    const result = await as<{ quotePrintOrder: { total: number; depositDue: number; lines: OrderView['lines'] } }>(
      manager,
      QUOTE,
      {
        input: {
          productId: shirt.productId,
          sizes: [{ size: 'M', quantity: 2 }],
          placements: [
            { position: 'FRONT', printSize: 'A4' },
            { position: 'BACK', printSize: 'A4' },
            { position: 'SLEEVE', printSize: 'A6' },
          ],
          sheets: 3,
          rush: true,
          depositPercent: 30,
        },
      },
    );
    expect(result.errors).toBeUndefined();
    // 2 shirts at 15,000 + 3 sheets at 15,000 + 5,000 design fee + 7,000 rush fee = 87,000.
    expect(result.data?.quotePrintOrder).toEqual({
      total: 87_000,
      depositDue: Math.ceil(87_000 * 0.3),
      lines: [
        { kind: 'SHIRT', size: 'M', quantity: 2, unitPrice: 15_000, lineTotal: 30_000, costAtSale: 8_000 },
        { kind: 'DTF_SHEETS', size: null, quantity: 3, unitPrice: 15_000, lineTotal: 45_000, costAtSale: 0 },
        { kind: 'DESIGN_FEE', size: null, quantity: 1, unitPrice: 5_000, lineTotal: 5_000, costAtSale: 0 },
        { kind: 'RUSH_FEE', size: null, quantity: 1, unitPrice: 7_000, lineTotal: 7_000, costAtSale: 0 },
      ],
    });
  });

  it('hides costs from a Cashier and takes whole sheets only', async () => {
    const input = { productId: shirt.productId, sizes: [{ size: 'M', quantity: 1 }], placements: [{ position: 'FRONT', printSize: 'A4' }], sheets: 1 };
    const quote = await as<{ quotePrintOrder: { lines: { costAtSale: number | null }[] } }>(cashier, QUOTE, { input });
    expect(quote.data?.quotePrintOrder.lines.map((line) => line.costAtSale)).toEqual([null, null, null]);

    for (const sheets of [0, 1.5, 101]) {
      const refused = await as(cashier, QUOTE, { input: { ...input, sheets } });
      expect(refused.errors?.[0]?.extensions?.issues ?? errorCode(refused)).toEqual(sheets === 1.5 ? 'BAD_USER_INPUT' : [expect.objectContaining({ path: 'sheets' })]);
    }
  });
});

describe('createPrintOrder', () => {
  it('takes the deposit through the shift, reserves the shirts and numbers the order', async () => {
    const shiftId = await openTestShift(cashier.token);
    const created = await order(cashier, {
      payments: [
        { method: 'CASH', amount: 30_000 },
        { method: 'MPESA', amount: 25_000, reference: 'QK12' },
      ],
    });

    expect(created).toMatchObject({
      number: 'P-000001',
      status: 'OPEN',
      colour: 'Navy blue',
      total: 110_000,
      depositDue: 55_000,
      paid: 55_000,
      balance: 55_000,
      shirtCount: 3,
      customer: { name: 'Juma Ally', balanceOwed: 55_000 },
    });
    expect(created.lines.map((line) => [line.kind, line.sku, line.quantity, line.unitPrice])).toEqual([
      ['SHIRT', 'RN1-NAVY-BLUE-M', 2, 15_000],
      ['SHIRT', 'RN1-NAVY-BLUE-L', 1, 15_000],
      ['DTF_SHEETS', null, 4, 15_000],
      ['DESIGN_FEE', null, 1, 5_000],
    ]);
    expect(created.payments).toEqual([
      { method: 'CASH', amount: 30_000, reference: null, cashierName: 'Asha Juma' },
      { method: 'MPESA', amount: 25_000, reference: 'QK12', cashierName: 'Asha Juma' },
    ]);
    expect(await variant(shirt.variantId)).toMatchObject({ onHand: 10, reserved: 2 });
    expect(await variant(largeId)).toMatchObject({ onHand: 5, reserved: 1 });
    expect(await StockMovementModel.countDocuments({ reason: 'RESERVE', note: 'P-000001' })).toBe(2);
    const shift = await ShiftModel.findById(shiftId).orFail();
    expect([shift.salesCount, shift.takings.CASH, shift.takings.MPESA]).toEqual([1, 30_000, 25_000]);
  });

  it('needs an open shift to take money', async () => {
    expect(errorCode(await as(cashier, CREATE, { input: orderInput() }))).toBe('NO_OPEN_SHIFT');
    expect(await variant(shirt.variantId)).toMatchObject({ reserved: 0 });
  });

  it('refuses less than the deposit or more than the total, without using a number', async () => {
    await openTestShift(cashier.token);
    const short = await as(cashier, CREATE, { input: orderInput({ payments: [{ method: 'CASH', amount: 54_999 }] }) });
    expect(short.errors?.[0]?.message).toBe('Take at least the deposit of 55000; 54999 was entered.');
    const over = await as(cashier, CREATE, { input: orderInput({ payments: [{ method: 'CASH', amount: 110_001 }] }) });
    expect(over.errors?.[0]?.message).toBe('Payments add up to 110001 but the order is 110000.');
    expect((await order(cashier)).number).toBe('P-000001');
  });

  it('lets only the Owner or a Manager take less than half up front, and then no shift is needed', async () => {
    const lowered = await as(cashier, CREATE, { input: orderInput({ depositPercent: 30 }) });
    expect(lowered.errors?.[0]?.extensions?.issues).toEqual([expect.objectContaining({ path: 'depositPercent' })]);

    const created = await order(manager, { depositPercent: 0, payments: [] });
    expect(created).toMatchObject({ depositDue: 0, paid: 0, balance: 110_000 });
    expect(await variant(shirt.variantId)).toMatchObject({ reserved: 2 });
  });

  it('refuses shirts that are short or not stocked, keeping what was already reserved untouched', async () => {
    await openTestShift(cashier.token);
    const short = await as(cashier, CREATE, { input: orderInput({ sizes: [{ size: 'M', quantity: 11 }], payments: [{ method: 'CASH', amount: 184_000 }] }) });
    expect(errorCode(short)).toBe('INSUFFICIENT_STOCK');
    const missing = await as(cashier, CREATE, {
      input: orderInput({ sizes: [{ size: 'M', quantity: 1 }, { size: 'XL', quantity: 1 }] }),
    });
    expect(errorCode(missing)).toBe('INSUFFICIENT_STOCK');
    expect(missing.errors?.[0]?.message).toBe('There are no Navy blue XL Classic round neck shirts.');
    expect(await variant(shirt.variantId)).toMatchObject({ reserved: 0 });
  });

  it('checks the due date, positions and design link', async () => {
    await openTestShift(cashier.token);
    const field = async (overrides: Record<string, unknown>) =>
      (await as(cashier, CREATE, { input: orderInput(overrides) })).errors?.[0]?.extensions?.issues;
    expect(await field({ dueDate: new Date(Date.now() - 60_000).toISOString() })).toEqual([expect.objectContaining({ path: 'dueDate' })]);
    expect(
      await field({
        placements: [
          { position: 'FRONT', printSize: 'A4' },
          { position: 'FRONT', printSize: 'A6' },
        ],
      })).toEqual([expect.objectContaining({ path: 'placements' })]);
    expect(await field({ designUrl: 'javascript:alert(1)' })).toEqual([expect.objectContaining({ path: 'designUrl' })]);
  });

  it('returns the same order for a retried request, even when the copies race', async () => {
    await openTestShift(cashier.token);
    const input = orderInput();
    const results = await Promise.all([as(cashier, CREATE, { input }), as(cashier, CREATE, { input })]);
    const numbers = results.map((result) => result.data?.createPrintOrder?.number);
    expect(numbers).toEqual(['P-000001', 'P-000001']);
    expect(await variant(shirt.variantId)).toMatchObject({ reserved: 2 });
  });
});

describe('addPrintOrderPayment', () => {
  it('pays toward the balance through the shift without counting another sale', async () => {
    const shiftId = await openTestShift(cashier.token);
    const created = await order(cashier);

    const part = await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'AIRTEL_MONEY', amount: 20_000 }] } });
    expect(part.data?.addPrintOrderPayment).toMatchObject({ paid: 75_000, balance: 35_000 });
    const over = await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 35_001 }] } });
    expect(over.errors?.[0]?.message).toBe('Only 35000 is left to pay, but 35001 was entered.');
    const rest = await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 35_000 }] } });
    expect(rest.data?.addPrintOrderPayment).toMatchObject({ paid: 110_000, balance: 0, customer: { balanceOwed: 0 } });
    const again = await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 1 }] } });
    expect(again.errors?.[0]?.message).toBe('P-000001 is already paid in full.');

    const shift = await ShiftModel.findById(shiftId).orFail();
    expect([shift.salesCount, shift.takings.CASH, shift.takings.AIRTEL_MONEY]).toEqual([1, 90_000, 20_000]);
  });

  it('takes a retried payment once, even after it paid the order off, and keeps request ids to their owner', async () => {
    const shiftId = await openTestShift(cashier.token);
    await openTestShift(manager.token);
    const created = await order(cashier);
    const input = { clientRequestId: 'pay-retry-1', payments: [{ method: 'CASH', amount: 55_000 }] };

    const first = await as(cashier, PAY, { id: created.id, input });
    const retry = await as(cashier, PAY, { id: created.id, input });
    expect(first.data?.addPrintOrderPayment).toMatchObject({ paid: 110_000, balance: 0 });
    expect(retry.errors).toBeUndefined();
    expect(retry.data?.addPrintOrderPayment).toMatchObject({ paid: 110_000, balance: 0 });
    expect((await ShiftModel.findById(shiftId).orFail()).takings.CASH).toBe(110_000);

    const borrowed = await as(manager, PAY, { id: created.id, input });
    expect(borrowed.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'clientRequestId', message: 'This request id was already used by someone else.' },
    ]);
  });

  it('never takes more than the balance when two payments race', async () => {
    await openTestShift(cashier.token);
    await openTestShift(manager.token);
    const created = await order(cashier);
    const input = () => ({ clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 55_000 }] });
    const results = await Promise.all([
      as(cashier, PAY, { id: created.id, input: input() }),
      as(manager, PAY, { id: created.id, input: input() }),
    ]);
    expect(results.filter((result) => result.errors === undefined)).toHaveLength(1);
    const final = await as(cashier, ORDER, { id: created.id });
    expect(final.data?.printOrder).toMatchObject({ paid: 110_000, balance: 0 });
  });
});

describe('cancelPrintOrder', () => {
  it('frees the shirts, pays everything back by method out of the shift and audits it', async () => {
    await openTestShift(cashier.token);
    const managerShift = await openTestShift(manager.token);
    const created = await order(cashier, {
      payments: [
        { method: 'CASH', amount: 43_000 },
        { method: 'MPESA', amount: 12_000 },
      ],
    });
    await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 10_000 }] } });

    const result = await as(manager, CANCEL, { id: created.id, input: { reason: 'Customer changed mind' } });
    expect(result.data?.cancelPrintOrder).toMatchObject({
      status: 'CANCELLED',
      customer: { balanceOwed: 0 },
      cancellation: {
        reason: 'Customer changed mind',
        actorName: 'Baraka Mollel',
        refunds: [
          { method: 'CASH', amount: 53_000 },
          { method: 'MPESA', amount: 12_000 },
        ],
      },
    });
    expect(await variant(shirt.variantId)).toMatchObject({ onHand: 10, reserved: 0 });
    expect(await variant(largeId)).toMatchObject({ onHand: 5, reserved: 0 });
    const shift = await ShiftModel.findById(managerShift).orFail();
    expect([shift.refundsCount, shift.takings.CASH, shift.takings.MPESA]).toEqual([1, -53_000, -12_000]);
    const audit = await AuditLogModel.findOne({ action: 'PRINT_ORDER_CANCELLED' }).orFail();
    expect(audit.reason).toBe('Customer changed mind');

    const twice = await as(manager, CANCEL, { id: created.id, input: { reason: 'Again' } });
    expect(twice.errors?.[0]?.message).toBe('P-000001 is cancelled.');
    const pay = await as(cashier, PAY, { id: created.id, input: { clientRequestId: randomUUID(), payments: [{ method: 'CASH', amount: 1 }] } });
    expect(pay.errors?.[0]?.message).toBe('P-000001 is cancelled.');
  });

  it('needs no shift when nothing was paid', async () => {
    const created = await order(manager, { depositPercent: 0, payments: [] });
    const result = await as(manager, CANCEL, { id: created.id, input: { reason: 'Never came back' } });
    expect(result.data?.cancelPrintOrder?.cancellation?.refunds).toEqual([]);
  });
});

describe('printOrders', () => {
  it('filters by status, customer and balance left', async () => {
    await openTestShift(manager.token);
    const paidUp = await order(manager, { payments: [{ method: 'CASH', amount: 110_000 }] });
    await order(manager);
    const cancelled = await order(manager);
    await as(manager, CANCEL, { id: cancelled.id, input: { reason: 'Duplicate' } });

    const numbers = async (filter: Record<string, unknown>) =>
      (await as<{ printOrders: { items: { number: string }[] } }>(cashier, ORDERS, { filter })).data?.printOrders.items.map(
        (item) => item.number,
      );
    expect(await numbers({})).toEqual(['P-000003', 'P-000002', 'P-000001']);
    expect(await numbers({ status: 'OPEN', unpaidOnly: true })).toEqual(['P-000002']);
    expect(await numbers({ customerId })).toHaveLength(3);
    expect(paidUp.balance).toBe(0);
  });
});

describe('permissions', () => {
  const someId = '64b000000000000000000000';
  itEnforcesPermissions([
    { permission: 'quotePrintOrder', query: QUOTE, variables: { input: { productId: someId, sizes: [], placements: [], sheets: 1 } } },
    {
      permission: 'createPrintOrder',
      query: CREATE,
      variables: {
        input: {
          clientRequestId: 'permission-check',
          customerId: someId,
          productId: someId,
          colour: 'Black',
          sizes: [],
          placements: [],
          sheets: 1,
          dueDate: new Date().toISOString(),
          payments: [],
        },
      },
    },
    { permission: 'addPrintOrderPayment', query: PAY, variables: { id: someId, input: { clientRequestId: 'perm-check', payments: [] } } },
    { permission: 'cancelPrintOrder', query: CANCEL, variables: { id: someId, input: { reason: 'Not needed' } } },
    { permission: 'printOrders', query: ORDERS },
    { permission: 'printOrder', query: ORDER, variables: { id: someId } },
  ]);
});
