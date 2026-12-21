import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestStock, createTestUser, type TestStock, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { startTestShift } from '../../../test/shifts.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { ProductModel } from '../../catalogue/model.ts';
import { CustomerModel } from '../../customers/model.ts';
import { ShiftModel } from '../../shifts/model.ts';
import { StockMovementModel, VariantModel } from '../../stock/model.ts';
import { SaleModel } from '../model.ts';

interface SaleView {
  id: string;
  number: string;
  status: string;
  cashierName: string;
  total: number;
  customer: { name: string } | null;
  lines: { sku: string; quantity: number; unitPrice: number; lineTotal: number; costAtSale: number | null }[];
  payments: { method: string; amount: number; reference: string | null }[];
  refund: { reason: string; actorName: string } | null;
}

const SALE_FIELDS = `id number status cashierName total customer { name }
  lines { sku quantity unitPrice lineTotal costAtSale } payments { method amount reference } refund { reason actorName }`;
const CREATE = /* GraphQL */ `mutation ($input: CreateSaleInput!) { createSale(input: $input) { ${SALE_FIELDS} } }`;
const REFUND = /* GraphQL */ `
  mutation ($id: ID!, $input: RefundSaleInput!) { refundSale(id: $id, input: $input) { ${SALE_FIELDS} } }
`;
const SALES = /* GraphQL */ `
  query ($filter: SaleFilter) { sales(filter: $filter, first: 20) { items { id number status } total } }
`;
const SALE = /* GraphQL */ `query ($id: ID!) { sale(id: $id) { ${SALE_FIELDS} } }`;
const SUMMARY = /* GraphQL */ `
  query ($filter: SaleFilter) {
    salesSummary(filter: $filter) { completedCount completedTotal shirtsSold refundedCount refundedTotal }
  }
`;
const PAGE = /* GraphQL */ `
  query ($first: Int!, $offset: Int!) { sales(first: $first, offset: $offset) { items { number } total } }
`;
const CLOSE = /* GraphQL */ `
  mutation ($id: ID!, $input: CloseShiftInput!) { closeShift(id: $id, input: $input) { expectedCash status } }
`;

useTestDb();

let cashier: TestUser;
let manager: TestUser;
let shirt: TestStock;
let requestCount = 0;

beforeEach(async () => {
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  shirt = await createTestStock(manager.user, { price: 15_000, cost: 8_000, onHand: 10 });
});

const as = <TData = Record<string, SaleView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

function saleInput(overrides: Record<string, unknown> = {}) {
  requestCount += 1;
  return {
    clientRequestId: `request-${requestCount}-${Date.now()}`,
    lines: [{ variantId: shirt.variantId, quantity: 2 }],
    payments: [{ method: 'CASH', amount: 30_000 }],
    ...overrides,
  };
}

async function sell(user: TestUser, overrides: Record<string, unknown> = {}): Promise<SaleView> {
  const result = await as(user, CREATE, { input: saleInput(overrides) });
  expect(result.errors).toBeUndefined();
  const sale = result.data?.createSale;
  if (!sale) throw new Error('No sale returned.');
  return sale;
}

const onHand = async () => (await VariantModel.findById(shirt.variantId))?.onHand;

describe('selling', () => {
  it("starts the cashier's shift for today when the app had not", async () => {
    const sale = await SaleModel.findById((await sell(cashier)).id);
    expect(await ShiftModel.findById(sale?.shiftId)).toMatchObject({ status: 'OPEN', salesCount: 1, takings: { CASH: 30_000 } });
  });

  it('prices from the catalogue, splits payment, takes the stock and counts it in the shift', async () => {
    const shiftId = await startTestShift(cashier.token);
    const sale = await sell(cashier, {
      payments: [
        { method: 'CASH', amount: 10_000, reference: 'ignored for cash' },
        { method: 'MPESA', amount: 20_000, reference: ' QK12AB34 ' },
      ],
    });

    expect(sale).toMatchObject({
      number: 'S-000001',
      status: 'COMPLETED',
      cashierName: 'Asha Juma',
      total: 30_000,
      // A cashier never sees cost.
      lines: [{ sku: shirt.sku, quantity: 2, unitPrice: 15_000, lineTotal: 30_000, costAtSale: null }],
      payments: [
        { method: 'CASH', amount: 10_000, reference: null },
        { method: 'MPESA', amount: 20_000, reference: 'QK12AB34' },
      ],
    });
    expect(await onHand()).toBe(8);
    expect(await StockMovementModel.findOne({ reason: 'SALE' })).toMatchObject({ quantity: -2, note: 'S-000001' });
    const shift = await ShiftModel.findById(shiftId);
    expect(shift).toMatchObject({ salesCount: 1, takings: { CASH: 10_000, MPESA: 20_000 } });
    expect((await as(manager, SALE, { id: sale.id })).data?.sale?.lines[0]?.costAtSale).toBe(8_000);
  });

  it('opens one shift when the first sales of the day arrive at once', async () => {
    const results = await Promise.all(
      [0, 1, 2].map(() => as(cashier, CREATE, { input: saleInput({ lines: [{ variantId: shirt.variantId, quantity: 1 }], payments: [{ method: 'CASH', amount: 15_000 }] }) })),
    );
    expect(results.map((r) => r.errors)).toEqual([undefined, undefined, undefined]);
    expect(await ShiftModel.find().lean()).toMatchObject([{ status: 'OPEN', salesCount: 3, takings: { CASH: 45_000 } }]);
  });

  it('keeps the price and cost it was sold at when the catalogue changes later', async () => {
    await startTestShift(cashier.token);
    const sale = await sell(cashier);
    await ProductModel.updateOne({ _id: shirt.productId }, { price: 20_000, cost: 9_000 });

    const later = (await as(manager, SALE, { id: sale.id })).data?.sale;
    expect(later?.lines[0]).toMatchObject({ unitPrice: 15_000, costAtSale: 8_000 });
    expect(later?.total).toBe(30_000);
  });

  it('refuses payments that do not add up to the total, changing nothing', async () => {
    const shiftId = await startTestShift(cashier.token);
    const result = await as(cashier, CREATE, { input: saleInput({ payments: [{ method: 'CASH', amount: 29_000 }] }) });

    expect(result.errors?.[0]?.message).toBe('Payments add up to 29000 but the sale is 30000.');
    expect(await onHand()).toBe(10);
    expect((await ShiftModel.findById(shiftId))?.salesCount).toBe(0);
    // The number was given back, so the next sale is still S-000001.
    expect((await sell(cashier)).number).toBe('S-000001');
  });

  it('refuses more shirts than are available, with the stock message', async () => {
    await startTestShift(cashier.token);
    const result = await as(cashier, CREATE, {
      input: saleInput({ lines: [{ variantId: shirt.variantId, quantity: 11 }], payments: [{ method: 'CASH', amount: 165_000 }] }),
    });
    expect(errorCode(result)).toBe('INSUFFICIENT_STOCK');
    expect(await SaleModel.countDocuments()).toBe(0);
  });

  it('adds up the same shirt sent on two lines', async () => {
    await startTestShift(cashier.token);
    const sale = await sell(cashier, {
      lines: [
        { variantId: shirt.variantId, quantity: 1 },
        { variantId: shirt.variantId, quantity: 2 },
      ],
      payments: [{ method: 'CASH', amount: 45_000 }],
    });
    expect(sale.lines).toEqual([expect.objectContaining({ quantity: 3, lineTotal: 45_000 })]);
    expect(await onHand()).toBe(7);
  });

  it('refuses a product that is no longer sold, and an unknown shirt or customer', async () => {
    await startTestShift(cashier.token);
    const unknown = '64b000000000000000000000';
    expect(errorCode(await as(cashier, CREATE, { input: saleInput({ customerId: unknown }) }))).toBe('NOT_FOUND');
    expect(
      errorCode(await as(cashier, CREATE, { input: saleInput({ lines: [{ variantId: unknown, quantity: 1 }] }) })),
    ).toBe('NOT_FOUND');
    await ProductModel.updateOne({ _id: shirt.productId }, { active: false });
    const inactive = await as(cashier, CREATE, { input: saleInput() });
    expect(inactive.errors?.[0]?.message).toBe('Classic round neck is no longer sold.');
  });

  it('records the customer', async () => {
    await startTestShift(cashier.token);
    const customer = await CustomerModel.create({ name: 'Juma Ally', phone: '+255754111222' });
    expect((await sell(cashier, { customerId: customer.id })).customer).toEqual({ name: 'Juma Ally' });
  });
});

describe('retries', () => {
  it('returns the same sale for the same request, selling once', async () => {
    await startTestShift(cashier.token);
    const input = saleInput();
    const first = await as(cashier, CREATE, { input });
    const again = await as(cashier, CREATE, { input });

    expect(again.data?.createSale?.id).toBe(first.data?.createSale?.id);
    expect(await onHand()).toBe(8);
  });

  it('sells once when the same request arrives several times at once', async () => {
    await startTestShift(cashier.token);
    const input = saleInput();
    const results = await Promise.all([0, 1, 2, 3].map(() => as(cashier, CREATE, { input })));

    expect(results.every((r) => r.errors === undefined)).toBe(true);
    expect(new Set(results.map((r) => r.data?.createSale?.id)).size).toBe(1);
    expect(await onHand()).toBe(8);
  });

  it("refuses another cashier's request id", async () => {
    await startTestShift(cashier.token);
    const input = saleInput();
    await as(cashier, CREATE, { input });
    const other = await createTestUser('CASHIER');
    await startTestShift(other.token);
    expect(errorCode(await as(other, CREATE, { input }))).toBe('BAD_USER_INPUT');
  });

  it('numbers sales one after another when many sell at once', async () => {
    await startTestShift(cashier.token);
    const results = await Promise.all(
      [0, 1, 2, 3].map(() => as(cashier, CREATE, { input: saleInput({ lines: [{ variantId: shirt.variantId, quantity: 1 }], payments: [{ method: 'CASH', amount: 15_000 }] }) })),
    );
    expect(results.map((r) => r.data?.createSale?.number).sort()).toEqual(['S-000001', 'S-000002', 'S-000003', 'S-000004']);
    expect(await onHand()).toBe(6);
  });
});

describe('a sale racing the close of its shift', () => {
  it('either lands in the shift before it is counted, or in a fresh one after', async () => {
    for (let round = 0; round < 3; round += 1) {
      await ShiftModel.deleteMany({});
      const shiftId = await startTestShift(cashier.token);
      const [sale, close] = await Promise.all([
        as(cashier, CREATE, { input: saleInput() }),
        as<{ closeShift: { expectedCash: number } }>(manager, CLOSE, { id: shiftId, input: { countedCash: 0 } }),
      ]);
      const landedIn = (await SaleModel.findById(sale.data?.createSale?.id))?.shiftId.toString();
      expect(sale.errors).toBeUndefined();
      expect(close.data?.closeShift.expectedCash).toBe(landedIn === shiftId ? 30_000 : 0);
      expect(await ShiftModel.countDocuments({ salesCount: 1 })).toBe(1);
    }
  });
});

describe('refunds', () => {
  it("puts the shirts back, pays the money out of the cashier's drawer for today, and audits it", async () => {
    const cashierShift = await startTestShift(cashier.token);
    const sale = await sell(cashier, {
      payments: [
        { method: 'CASH', amount: 10_000 },
        { method: 'MPESA', amount: 20_000 },
      ],
    });

    const result = await as(manager, REFUND, { id: sale.id, input: { reason: ' Wrong size ' } });
    expect(result.data?.refundSale).toMatchObject({ status: 'REFUNDED', refund: { reason: 'Wrong size', actorName: 'Baraka Mollel' } });
    expect(await onHand()).toBe(10);
    expect(await ShiftModel.findById(cashierShift)).toMatchObject({ salesCount: 1, refundsCount: 1, takings: { CASH: 0, MPESA: 0 } });
    expect(await AuditLogModel.findOne({ action: 'SALE_REFUNDED' })).toMatchObject({
      entityType: 'SALE',
      reason: 'Wrong size',
      actorName: 'Baraka Mollel',
    });

    const again = await as(manager, REFUND, { id: sale.id, input: { reason: 'Wrong size' } });
    expect(again.errors?.[0]?.message).toBe('S-000001 is already refunded.');
  });

  it('refunds without a shift once the cashier\'s shift is closed, still in the reports', async () => {
    const shiftId = await startTestShift(cashier.token);
    const sale = await sell(cashier);
    await as(manager, CLOSE, { id: shiftId, input: { countedCash: 30_000 } });

    const result = await as(manager, REFUND, { id: sale.id, input: { reason: 'Wrong size' } });
    expect(result.data?.refundSale?.status).toBe('REFUNDED');
    expect((await SaleModel.findById(sale.id))?.refund?.shiftId).toBeNull();
    expect(await ShiftModel.findById(shiftId)).toMatchObject({ refundsCount: 0, takings: { CASH: 30_000 } });
  });

  it('refunds once when two refunds race', async () => {
    await startTestShift(cashier.token);
    const sale = await sell(cashier);
    const results = await Promise.all([0, 1].map(() => as(manager, REFUND, { id: sale.id, input: { reason: 'Wrong size' } })));

    expect(results.filter((r) => r.data?.refundSale)).toHaveLength(1);
    expect(await onHand()).toBe(10);
  });

  it('needs a reason', async () => {
    await startTestShift(cashier.token);
    const sale = await sell(cashier);
    expect(errorCode(await as(manager, REFUND, { id: sale.id, input: { reason: 'x' } }))).toBe('BAD_USER_INPUT');
  });
});

describe('listing sales', () => {
  it('shows a Cashier only their own sales, and a Manager everyone\'s', async () => {
    const other = await createTestUser('CASHIER');
    const mine = await sell(cashier);
    const theirs = await sell(other);
    const list = async (user: TestUser, filter?: Record<string, unknown>) =>
      (await as<{ sales: { items: { id: string }[] } }>(user, SALES, { filter })).data?.sales.items.map((s) => s.id);

    expect(await list(cashier)).toEqual([mine.id]);
    expect(await list(manager)).toEqual([theirs.id, mine.id]);
    expect(await list(manager, { cashierId: cashier.user.id })).toEqual([mine.id]);
    expect(errorCode(await as(cashier, SALE, { id: theirs.id }))).toBe('NOT_FOUND');
  });

  it('pages by offset and says how many there are in all', async () => {
    const oneShirt = { lines: [{ variantId: shirt.variantId, quantity: 1 }], payments: [{ method: 'CASH', amount: 15_000 }] };
    for (let index = 0; index < 3; index += 1) await sell(cashier, oneShirt);
    const page = async (offset: number) =>
      (await as<{ sales: { items: { number: string }[]; total: number } }>(manager, PAGE, { first: 2, offset })).data?.sales;

    expect(await page(0)).toEqual({ items: [{ number: 'S-000003' }, { number: 'S-000002' }], total: 3 });
    expect(await page(2)).toEqual({ items: [{ number: 'S-000001' }], total: 3 });
    expect(await page(4)).toEqual({ items: [], total: 3 });
  });

  it('searches by sale number, or the customer name or phone however typed, within what the person may see', async () => {
    const asha = await CustomerModel.create({ name: 'Asha Mwinyi', phone: '+255754111222' });
    const juma = await CustomerModel.create({ name: 'Juma Ally', phone: '+255712000333' });
    const first = await sell(cashier, { customerId: asha.id });
    const second = await sell(cashier, { customerId: juma.id });
    const walkIn = await sell(cashier);
    const theirs = await sell(await createTestUser('CASHIER'), { customerId: asha.id });
    const search = async (user: TestUser, text: string) =>
      (await as<{ sales: { items: { id: string }[] } }>(user, SALES, { filter: { search: text } })).data?.sales.items.map((sale) => sale.id);

    expect(await search(manager, 'asha')).toEqual([theirs.id, first.id]);
    expect(await search(manager, '0712 000')).toEqual([second.id]);
    expect(await search(manager, walkIn.number)).toEqual([walkIn.id]);
    // Typed regex characters are only text.
    expect(await search(manager, '.*')).toEqual([]);
    // A cashier still sees only their own.
    expect(await search(cashier, 'Asha')).toEqual([first.id]);
  });

  it('adds up the sales a filter matches, refunded ones apart, within what the person may see', async () => {
    const other = await createTestUser('CASHIER');
    const refunded = await sell(cashier);
    await sell(cashier, { lines: [{ variantId: shirt.variantId, quantity: 3 }], payments: [{ method: 'CASH', amount: 45_000 }] });
    await sell(other);
    expect((await as(manager, REFUND, { id: refunded.id, input: { reason: 'Wrong size' } })).errors).toBeUndefined();
    type Summary = { salesSummary: Record<string, number> };
    const summary = async (user: TestUser, filter?: Record<string, unknown>) =>
      (await as<Summary>(user, SUMMARY, { filter })).data?.salesSummary;

    expect(await summary(manager)).toEqual({
      completedCount: 2, completedTotal: 75_000, shirtsSold: 5, refundedCount: 1, refundedTotal: 30_000,
    });
    // A cashier is held to their own sales, whatever cashier they ask for.
    const own = { completedCount: 1, completedTotal: 45_000, shirtsSold: 3, refundedCount: 1, refundedTotal: 30_000 };
    expect(await summary(cashier)).toEqual(own);
    expect(await summary(cashier, { cashierId: other.user.id })).toEqual(own);
    expect(await summary(manager, { cashierId: cashier.user.id, status: 'REFUNDED' })).toEqual({
      completedCount: 0, completedTotal: 0, shirtsSold: 0, refundedCount: 1, refundedTotal: 30_000,
    });
    expect(await summary(manager, { from: new Date(Date.now() + 60_000).toISOString() })).toEqual({
      completedCount: 0, completedTotal: 0, shirtsSold: 0, refundedCount: 0, refundedTotal: 0,
    });
  });
});

describe('sale permissions', () => {
  const someId = '64b000000000000000000000';
  itEnforcesPermissions([
    { permission: 'createSale', query: CREATE, variables: { input: { clientRequestId: 'permission-check', lines: [], payments: [] } } },
    { permission: 'refundSale', query: REFUND, variables: { id: someId, input: { reason: 'Wrong size' } } },
    { permission: 'sales', query: SALES },
    { permission: 'sales', query: SUMMARY },
    { permission: 'sale', query: SALE, variables: { id: someId } },
  ]);
});
