import { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestStock, createTestUser, type TestUser } from '../../../test/factories.ts';
import { execute } from '../../../test/graphql.ts';
import { SaleModel } from '../../sales/model.ts';

const SELL = /* GraphQL */ `mutation ($input: CreateSaleInput!) { createSale(input: $input) { id } }`;
const REFUND = /* GraphQL */ `mutation ($id: ID!, $input: RefundSaleInput!) { refundSale(id: $id, input: $input) { id } }`;
const USERS = /* GraphQL */ `query { users { name salesThisMonth { count total } } }`;
const ME = /* GraphQL */ `query { me { salesThisMonth { count total } } }`;

useTestDb();

let owner: TestUser;
let manager: TestUser;
let cashier: TestUser;
let otherCashier: TestUser;
let variantId: string;
let requestCount = 0;

beforeEach(async () => {
  owner = await createTestUser('OWNER', { name: 'Neema Mushi' });
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  otherCashier = await createTestUser('CASHIER', { name: 'Hamisi Juma' });
  ({ variantId } = await createTestStock(manager.user, { price: 15_000, cost: 8_000, onHand: 20 }));
});

async function sell(user: TestUser, quantity: number): Promise<string> {
  requestCount += 1;
  const input = {
    clientRequestId: `staff-sale-${requestCount}-${Date.now()}`,
    lines: [{ variantId, quantity }],
    payments: [{ method: 'CASH', amount: 15_000 * quantity }],
  };
  const result = await execute<{ createSale: { id: string } }>(SELL, { token: user.token, variables: { input } });
  if (!result.data) throw new Error(JSON.stringify(result.errors));
  return result.data.createSale.id;
}

describe('User.salesThisMonth', () => {
  it('counts each person\'s completed sales this month, leaving out refunds and earlier months', async () => {
    await sell(cashier, 1);
    await sell(cashier, 2);
    const refunded = await sell(cashier, 3);
    await execute(REFUND, { token: manager.token, variables: { id: refunded, input: { reason: 'Wrong size' } } });
    const old = await sell(cashier, 4);
    // Straight to the collection: Mongoose keeps createdAt from being changed.
    await SaleModel.collection.updateOne({ _id: new Types.ObjectId(old) }, { $set: { createdAt: new Date('2020-01-15T10:00:00Z') } });
    await sell(otherCashier, 1);

    const result = await execute<{ users: { name: string; salesThisMonth: { count: number; total: number } | null }[] }>(
      USERS,
      { token: owner.token },
    );
    const byName = Object.fromEntries(result.data?.users.map((user) => [user.name, user.salesThisMonth]) ?? []);
    expect(byName).toEqual({
      'Neema Mushi': { count: 0, total: 0 },
      'Baraka Mollel': { count: 0, total: 0 },
      'Asha Juma': { count: 2, total: 45_000 },
      'Hamisi Juma': { count: 1, total: 15_000 },
    });
  });

  it('is hidden from everyone but the Owner', async () => {
    await sell(cashier, 1);
    const result = await execute<{ me: { salesThisMonth: unknown } }>(ME, { token: cashier.token });
    expect(result.data?.me.salesThisMonth).toBeNull();
  });
});
