import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestStock, createTestUser, testCategoryId, type TestStock, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { startTestShift } from '../../../test/shifts.ts';
import { ProductModel } from '../../catalogue/model.ts';
import { StockMovementModel, VariantModel } from '../../stock/model.ts';
import { OnlineHoldModel } from '../model.ts';
import { releaseExpiredOnlineHolds } from '../service.ts';

const KEY = 'test-only-online-shop-key-0123456789abcdef';

const HOLD_FIELDS = 'id requestId reference status expiresAt lines { sku quantity returned }';
const CATALOGUE = /* GraphQL */ `
  query ($since: DateTime) {
    onlineCatalogue(since: $since) {
      categories { name active } products { id code name type categoryId colours { name key hex } price cost active }
      variants { id productId sku colour colourKey size onHand reserved available }
      until
    }
  }
`;
const CATALOGUE_VERSIONS = /* GraphQL */ `query { onlineCatalogue { variants { sku stockVersion } until } }`;
const HOLD = /* GraphQL */ `mutation ($input: OnlineHoldInput!) { onlineHold(input: $input) { ${HOLD_FIELDS} } }`;
const CONFIRM = /* GraphQL */ `mutation ($id: String!) { onlineConfirm(requestId: $id) { ${HOLD_FIELDS} } }`;
const SELL = /* GraphQL */ `mutation ($id: String!) { onlineSell(requestId: $id) { ${HOLD_FIELDS} } }`;
const RELEASE = /* GraphQL */ `mutation ($id: String!) { onlineRelease(requestId: $id) { ${HOLD_FIELDS} } }`;
const RETURN = /* GraphQL */ `mutation ($input: OnlineReturnInput!) { onlineReturn(input: $input) { ${HOLD_FIELDS} } }`;
const HOLDS = /* GraphQL */ `query ($status: OnlineHoldStatus) { onlineHolds(status: $status) { items { reference status } total } }`;

interface HoldView {
  id: string;
  requestId: string;
  status: string;
  expiresAt: string | null;
  lines: { sku: string; quantity: number; returned: number }[];
}

/** What the hold mutations return, by name. */
interface HoldResults {
  onlineHold: HoldView;
  onlineConfirm: HoldView;
  onlineSell: HoldView;
  onlineRelease: HoldView | null;
  onlineReturn: HoldView;
}

/** A call as the online shop: its key in the header, no session. */
const asShop = <T = HoldResults>(query: string, variables?: Record<string, unknown>, key = KEY) =>
  execute<T>(query, { variables, headers: { 'x-online-shop-key': key } });

useTestDb();

let manager: TestUser;
let shirt: TestStock;
let orderCount = 0;

beforeEach(async () => {
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  shirt = await createTestStock(manager.user, { onHand: 5 });
});

function holdInput(overrides: Record<string, unknown> = {}) {
  orderCount += 1;
  return {
    requestId: `order-${orderCount}-${Date.now()}`,
    reference: `W-${String(orderCount).padStart(6, '0')}`,
    lines: [{ sku: shirt.sku, quantity: 2 }],
    ...overrides,
  };
}

async function hold(overrides: Record<string, unknown> = {}): Promise<HoldView> {
  const result = await asShop(HOLD, { input: holdInput(overrides) });
  expect(result.errors).toBeUndefined();
  const held = result.data?.onlineHold;
  if (!held) throw new Error('No hold returned.');
  return held;
}

async function stock() {
  const variant = await VariantModel.findById(shirt.variantId).lean();
  return { onHand: variant?.onHand, reserved: variant?.reserved };
}

describe('who may call', () => {
  it('only the online shop key opens the online operations', async () => {
    expect(errorCode(await execute(CATALOGUE))).toBe('UNAUTHENTICATED');
    expect(errorCode(await asShop(CATALOGUE, {}, `${KEY}-wrong`))).toBe('UNAUTHENTICATED');
    // A staff login is not the online shop, whatever its role.
    expect(errorCode(await execute(CATALOGUE, { token: manager.token }))).toBe('UNAUTHENTICATED');
    expect(errorCode(await execute(HOLD, { token: manager.token, variables: { input: holdInput() } }))).toBe(
      'UNAUTHENTICATED',
    );
    expect((await asShop(CATALOGUE)).errors).toBeUndefined();
  });

  it('the key never acts as a staff member', async () => {
    const result = await asShop(`query { stock { sku } }`);
    expect(errorCode(result)).toBe('UNAUTHENTICATED');
  });

  itEnforcesPermissions([{ permission: 'onlineHolds', query: HOLDS }]);
});

describe('onlineCatalogue', () => {
  it('lists products, with their cost, and variants with what can be sold', async () => {
    const result = await asShop<{ onlineCatalogue: { products: unknown[]; variants: unknown[] } }>(CATALOGUE);
    expect(result.data?.onlineCatalogue.products).toEqual([
      expect.objectContaining({ code: 'RN1', name: 'Classic round neck', type: 'ROUND_NECK', price: 15_000, active: true }),
    ]);
    expect(result.data?.onlineCatalogue.products).toEqual([
      expect.objectContaining({ cost: 8_000, categoryId: await testCategoryId(), colours: [{ name: 'Black', key: 'BLACK', hex: '#111111' }] }),
    ]);
    expect(result.data?.onlineCatalogue.variants).toEqual([
      expect.objectContaining({
        productId: shirt.productId,
        sku: shirt.sku,
        colour: 'Black',
        colourKey: 'BLACK',
        size: 'M',
        onHand: 5,
        reserved: 0,
        available: 5,
      }),
    ]);
  });

  it('with `since`, gives only what changed, a stock change included', async () => {
    const first = await asShop<{ onlineCatalogue: { until: string } }>(CATALOGUE);
    const since = first.data?.onlineCatalogue.until;
    const quiet = await asShop<{ onlineCatalogue: { products: unknown[]; variants: unknown[] } }>(CATALOGUE, { since });
    expect(quiet.data?.onlineCatalogue).toMatchObject({ products: [], variants: [] });

    await hold({ lines: [{ sku: shirt.sku, quantity: 1 }] });
    const changed = await asShop<{ onlineCatalogue: { products: unknown[]; variants: { available: number }[] } }>(
      CATALOGUE,
      { since },
    );
    expect(changed.data?.onlineCatalogue.products).toEqual([]);
    expect(changed.data?.onlineCatalogue.variants).toEqual([expect.objectContaining({ available: 4, reserved: 1 })]);
  });
});

describe('onlineHold', () => {
  it('holds the shirts (still on the shelf) as the online shop, and a repeat holds nothing more', async () => {
    const input = holdInput();
    const first = await asShop(HOLD, { input });
    expect(first.data?.onlineHold).toMatchObject({ status: 'HELD', lines: [{ sku: shirt.sku, quantity: 2, returned: 0 }] });
    expect(first.data?.onlineHold.expiresAt).not.toBeNull();
    const again = await asShop(HOLD, { input });
    expect(again.data?.onlineHold.id).toBe(first.data?.onlineHold.id);
    expect(await stock()).toEqual({ onHand: 5, reserved: 2 });

    const movement = await StockMovementModel.findOne({ reason: 'ONLINE_HOLD' }).lean();
    expect(movement).toMatchObject({ quantity: 2, actorId: null, actorName: 'Online shop', note: input.reference });
  });

  it('the same request id with other shirts is refused', async () => {
    const input = holdInput();
    await asShop(HOLD, { input });
    const other = await asShop(HOLD, { input: { ...input, lines: [{ sku: shirt.sku, quantity: 1 }] } });
    expect(errorCode(other)).toBe('BAD_USER_INPUT');
  });

  it('short stock holds nothing, on any line, and says how many are left', async () => {
    const other = await createTestStock(manager.user, { name: 'Polo', onHand: 1, colour: 'White', size: 'L' });
    const result = await asShop(HOLD, {
      input: holdInput({ lines: [{ sku: shirt.sku, quantity: 2 }, { sku: other.sku, quantity: 2 }] }),
    });
    expect(errorCode(result)).toBe('INSUFFICIENT_STOCK');
    expect(result.errors?.[0]?.extensions).toMatchObject({ sku: other.sku, available: 1 });
    expect(await stock()).toEqual({ onHand: 5, reserved: 0 });
    expect(await OnlineHoldModel.countDocuments()).toBe(0);
  });

  it('a product taken off sale in the shop cannot be held, and an unknown SKU is NOT_FOUND', async () => {
    await ProductModel.updateOne({ _id: shirt.productId }, { active: false });
    expect(errorCode(await asShop(HOLD, { input: holdInput() }))).toBe('INSUFFICIENT_STOCK');
    expect(errorCode(await asShop(HOLD, { input: holdInput({ lines: [{ sku: 'RN9-NOPE-M', quantity: 1 }] }) }))).toBe(
      'NOT_FOUND',
    );
  });

  it('done when: the last shirt is held by exactly one of many online orders at once', async () => {
    const last = await createTestStock(manager.user, { name: 'Last one', onHand: 1, colour: 'Red' });
    const results = await Promise.all(
      Array.from({ length: 10 }, () => asShop(HOLD, { input: holdInput({ lines: [{ sku: last.sku, quantity: 1 }] }) })),
    );
    expect(results.filter((r) => r.data?.onlineHold).length).toBe(1);
    expect(results.filter((r) => errorCode(r) === 'INSUFFICIENT_STOCK').length).toBe(9);
    expect(await VariantModel.findById(last.variantId).lean()).toMatchObject({ onHand: 1, reserved: 1 });
  });

  it('done when: the till and the online shop racing for the last shirt never both get it', async () => {
    const last = await createTestStock(manager.user, { name: 'Last one', onHand: 1, colour: 'Red' });
    const cashier = await createTestUser('CASHIER');
    await startTestShift(cashier.token);
    const tillSale = execute(
      `mutation ($input: CreateSaleInput!) { createSale(input: $input) { id } }`,
      {
        token: cashier.token,
        variables: {
          input: {
            clientRequestId: `till-${Date.now()}`,
            lines: [{ variantId: last.variantId, quantity: 1 }],
            payments: [{ method: 'CASH', amount: 15_000 }],
          },
        },
      },
    );
    const online = asShop(HOLD, { input: holdInput({ lines: [{ sku: last.sku, quantity: 1 }] }) });
    const [till, web] = await Promise.all([tillSale, online]);
    const winners = [till.data?.createSale, web.data?.onlineHold].filter(
      Boolean,
    );
    expect(winners.length).toBe(1);
    const after = await VariantModel.findById(last.variantId).lean();
    expect((after?.onHand ?? 0) - (after?.reserved ?? 0)).toBe(0);
    expect(after?.onHand).toBeGreaterThanOrEqual(0);
  });
});

describe('stock versions (the online shop keeps the newest numbers)', () => {
  const STOCK = 'sku onHand reserved available stockVersion';
  it('every stock change raises the variant\'s stockVersion; the catalogue shows it', async () => {
    const read = async () =>
      (await asShop<{ onlineCatalogue: { variants: { sku: string; stockVersion: number }[] } }>(CATALOGUE_VERSIONS))
        .data!.onlineCatalogue.variants.find((v) => v.sku === shirt.sku)!.stockVersion;
    const start = await read();
    expect(start).toBeGreaterThan(0); // the shirt was received
    const held = await hold();
    expect(await read()).toBe(start + 1);
    await asShop(CONFIRM, { id: held.requestId }); // confirming moves no stock
    expect(await read()).toBe(start + 1);
    await asShop(SELL, { id: held.requestId }); // release + sale
    expect(await read()).toBe(start + 3);
  });

  it('each hold call answers with the held stock as it is after the call', async () => {
    const input = holdInput();
    const call = async (query: string, variables: Record<string, unknown>, name: string) => {
      const result = await asShop<Record<string, { variants: Record<string, unknown>[] }>>(
        query.replace('lines {', `variants { ${STOCK} } lines {`),
        variables,
      );
      expect(result.errors).toBeUndefined();
      return result.data![name]!.variants;
    };
    const held = await call(HOLD, { input }, 'onlineHold');
    expect(held).toEqual([expect.objectContaining({ sku: shirt.sku, onHand: 5, reserved: 2, available: 3 })]);
    const sold = await call(SELL, { id: input.requestId }, 'onlineSell');
    expect(sold).toEqual([expect.objectContaining({ onHand: 3, reserved: 0, available: 3 })]);
    expect(sold[0]!.stockVersion as number).toBeGreaterThan(held[0]!.stockVersion as number);
  });
});

describe('the life of an online hold', () => {
  it('confirm stops the expiry; sell takes the shirts off the shelf; both can be repeated', async () => {
    const held = await hold();
    const confirmed = await asShop(CONFIRM, { id: held.requestId });
    expect(confirmed.data?.onlineConfirm).toMatchObject({ status: 'CONFIRMED', expiresAt: null });
    expect((await asShop(CONFIRM, { id: held.requestId })).data?.onlineConfirm.status).toBe('CONFIRMED');

    const sold = await asShop(SELL, { id: held.requestId });
    expect(sold.data?.onlineSell.status).toBe('SOLD');
    expect(await stock()).toEqual({ onHand: 3, reserved: 0 });
    expect((await asShop(SELL, { id: held.requestId })).data?.onlineSell.status).toBe('SOLD');
    expect(await stock()).toEqual({ onHand: 3, reserved: 0 });
    const reasons = (await StockMovementModel.find().sort({ _id: 1 }).lean()).map((m) => m.reason);
    expect(reasons.slice(-3)).toEqual(['ONLINE_HOLD', 'ONLINE_RELEASE', 'ONLINE_SALE']);
  });

  it('release gives the shirts back; repeating it, or releasing what was never held, changes nothing', async () => {
    const held = await hold();
    expect((await asShop(RELEASE, { id: held.requestId })).data?.onlineRelease?.status).toBe('RELEASED');
    expect((await asShop(RELEASE, { id: held.requestId })).data?.onlineRelease?.status).toBe('RELEASED');
    expect(await stock()).toEqual({ onHand: 5, reserved: 0 });
    const never = await asShop(RELEASE, { id: 'never-held' });
    expect(never.errors).toBeUndefined();
    expect(never.data?.onlineRelease).toBeNull();
  });

  it('a sold hold cannot be released, and a released one cannot be sold', async () => {
    const sold = await hold();
    await asShop(SELL, { id: sold.requestId });
    expect(errorCode(await asShop(RELEASE, { id: sold.requestId }))).toBe('BAD_USER_INPUT');

    const released = await hold();
    await asShop(RELEASE, { id: released.requestId });
    expect(errorCode(await asShop(SELL, { id: released.requestId }))).toBe('BAD_USER_INPUT');
  });

  it('confirming a released hold takes the shirts again, if they are still there', async () => {
    const held = await hold({ lines: [{ sku: shirt.sku, quantity: 3 }] });
    await asShop(RELEASE, { id: held.requestId });
    expect((await asShop(CONFIRM, { id: held.requestId })).data?.onlineConfirm.status).toBe('CONFIRMED');
    expect(await stock()).toEqual({ onHand: 5, reserved: 3 });

    const late = await hold({ lines: [{ sku: shirt.sku, quantity: 2 }] });
    await asShop(RELEASE, { id: late.requestId });
    await hold({ lines: [{ sku: shirt.sku, quantity: 2 }] });
    expect(errorCode(await asShop(CONFIRM, { id: late.requestId }))).toBe('INSUFFICIENT_STOCK');
    expect(await stock()).toEqual({ onHand: 5, reserved: 5 });
  });

  it('returned shirts go back on the shelf, never more than were sold, each return once', async () => {
    const held = await hold();
    await asShop(SELL, { id: held.requestId });
    const input = { requestId: held.requestId, returnId: 'return-1', lines: [{ sku: shirt.sku, quantity: 1 }] };
    expect((await asShop(RETURN, { input })).data?.onlineReturn.lines[0]?.returned).toBe(1);
    expect((await asShop(RETURN, { input })).data?.onlineReturn.lines[0]?.returned).toBe(1);
    expect(await stock()).toEqual({ onHand: 4, reserved: 0 });

    const tooMany = { ...input, returnId: 'return-2', lines: [{ sku: shirt.sku, quantity: 2 }] };
    expect(errorCode(await asShop(RETURN, { input: tooMany }))).toBe('BAD_USER_INPUT');

    const notSold = await hold();
    expect(
      errorCode(await asShop(RETURN, { input: { ...input, requestId: notSold.requestId, returnId: 'return-3' } })),
    ).toBe('BAD_USER_INPUT');
  });
});

describe('releaseExpiredOnlineHolds', () => {
  it('gives back unconfirmed holds past their expiry only, once even when two servers run it', async () => {
    const expired = await hold();
    const confirmed = await hold({ lines: [{ sku: shirt.sku, quantity: 1 }] });
    await asShop(CONFIRM, { id: confirmed.requestId });
    const fresh = await hold({ lines: [{ sku: shirt.sku, quantity: 1 }] });
    await OnlineHoldModel.updateOne({ requestId: expired.requestId }, { expiresAt: new Date(Date.now() - 1000) });

    const counts = await Promise.all([releaseExpiredOnlineHolds(), releaseExpiredOnlineHolds()]);
    expect(counts[0] + counts[1]).toBe(1);
    const statuses = Object.fromEntries(
      (await OnlineHoldModel.find().lean()).map((h) => [h.requestId, h.status]),
    );
    expect(statuses).toEqual({
      [expired.requestId]: 'RELEASED',
      [confirmed.requestId]: 'CONFIRMED',
      [fresh.requestId]: 'HELD',
    });
    expect(await stock()).toEqual({ onHand: 5, reserved: 2 });
  });
});

describe('onlineHolds', () => {
  it('shows staff what is held for which online order', async () => {
    const held = await hold();
    await asShop(CONFIRM, { id: held.requestId });
    const result = await execute<{ onlineHolds: { items: unknown[]; total: number } }>(HOLDS, {
      token: manager.token,
      variables: { status: 'CONFIRMED' },
    });
    expect(result.data?.onlineHolds).toEqual({ items: [{ reference: expect.stringMatching(/^W-/), status: 'CONFIRMED' }], total: 1 });
  });
});

describe('oversized shirts', () => {
  it('are a product type with their own code', async () => {
    const result = await execute<{ createProduct: { code: string } }>(
      `mutation ($input: CreateProductInput!) { createProduct(input: $input) { code } }`,
      {
        token: manager.token,
        variables: { input: { name: 'Oversized tee', type: 'OVERSIZED', categoryId: await testCategoryId(), colours: [{ name: 'White', hex: '#FFFFFF' }], price: 25_000, cost: 12_000, lowStockLevel: 2 } },
      },
    );
    expect(result.data?.createProduct.code).toBe('OS1');
  });
});
