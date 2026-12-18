import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { errorCode, execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';
import { createPrintShop, printOrderInput, type PrintShop } from '../../../test/print-shop.ts';
import { AuditLogModel } from '../../audit/model.ts';
import { VariantModel } from '../../stock/model.ts';
import { PrintOrderModel } from '../model.ts';

interface JobView {
  id: string;
  number: string;
  customerName: string;
  colour: string;
  sizes: { size: string; quantity: number }[];
  shirtCount: number;
  rush: boolean;
  stage: string;
  overdue: boolean;
  history: { stage: string; note: string | null; actorName: string }[];
  misprints: { size: string; sku: string; quantity: number; reason: string; wasteCost: number | null; actorName: string }[];
}

const JOB_FIELDS = `id number customerName colour sizes { size quantity } shirtCount rush stage overdue
  history { stage note actorName } misprints { size sku quantity reason wasteCost actorName }`;
const CREATE = /* GraphQL */ `
  mutation ($input: CreatePrintOrderInput!) { createPrintOrder(input: $input) { id number } }
`;
const MOVE = /* GraphQL */ `
  mutation ($id: ID!, $input: MovePrintJobInput!) { movePrintJob(id: $id, input: $input) { ${JOB_FIELDS} } }
`;
const SPOIL = /* GraphQL */ `
  mutation ($id: ID!, $input: LogSpoilageInput!) { logSpoilage(id: $id, input: $input) { ${JOB_FIELDS} } }
`;
const JOBS = /* GraphQL */ `query ($filter: PrintJobFilter) { printJobs(filter: $filter) { number stage overdue } }`;
const JOB = /* GraphQL */ `query ($id: ID!) { printJob(id: $id) { ${JOB_FIELDS} } }`;
const CANCEL = /* GraphQL */ `
  mutation ($id: ID!, $input: CancelPrintOrderInput!) { cancelPrintOrder(id: $id, input: $input) { status } }
`;
const ORDER = /* GraphQL */ `query ($id: ID!) { printOrder(id: $id) { stage overdue } }`;

useTestDb();

let manager: TestUser;
let cashier: TestUser;
let operator: TestUser;
let shop: PrintShop;

beforeEach(async () => {
  manager = await createTestUser('MANAGER', { name: 'Baraka Mollel' });
  cashier = await createTestUser('CASHIER', { name: 'Asha Juma' });
  operator = await createTestUser('PRINT_OPERATOR', { name: 'Neema Kweka' });
  shop = await createPrintShop(manager.user);
});

const as = <TData = Record<string, JobView>>(user: TestUser, query: string, variables?: Record<string, unknown>) =>
  execute<TData>(query, { token: user.token, variables });

/** An order taken by the cashier with nothing paid: 2 M and 1 L. */
async function order(overrides: Record<string, unknown> = {}): Promise<{ id: string; number: string }> {
  const input = printOrderInput(shop, { depositPercent: 0, payments: [], ...overrides });
  const result = await as<{ createPrintOrder: { id: string; number: string } }>(cashier, CREATE, { input });
  if (!result.data) throw new Error(JSON.stringify(result.errors));
  return result.data.createPrintOrder;
}

async function move(id: string, stage: string, note?: string, user = operator) {
  return as(user, MOVE, { id, input: { stage, note } });
}

async function moveTo(id: string, ...stages: string[]) {
  for (const stage of stages) {
    const result = await move(id, stage);
    if (result.errors) throw new Error(JSON.stringify(result.errors));
  }
}

const variant = (id: string) => VariantModel.findById(id).lean().orFail();

describe('movePrintJob', () => {
  it('starts every order WAITING and walks it through printing and the check to ready, keeping the history', async () => {
    const { id } = await order();
    const fresh = await as(operator, JOB, { id });
    expect(fresh.data?.printJob).toMatchObject({
      customerName: 'Juma Ally',
      colour: 'Navy blue',
      sizes: [
        { size: 'M', quantity: 2 },
        { size: 'L', quantity: 1 },
      ],
      shirtCount: 3,
      stage: 'WAITING',
      overdue: false,
      history: [{ stage: 'WAITING', note: null, actorName: 'Asha Juma' }],
    });

    await moveTo(id, 'PRINTING', 'QUALITY_CHECK');
    const ready = await move(id, 'READY');
    expect(ready.data?.movePrintJob?.history.map((event) => event.stage)).toEqual([
      'WAITING',
      'PRINTING',
      'QUALITY_CHECK',
      'READY',
    ]);
    expect(ready.data?.movePrintJob?.history.at(-1)).toMatchObject({ actorName: 'Neema Kweka' });
  });

  it('sends a failed check back to printing, but only with a reason', async () => {
    const { id } = await order();
    await moveTo(id, 'PRINTING', 'QUALITY_CHECK');

    const silent = await move(id, 'PRINTING');
    expect(silent.errors?.[0]?.extensions?.issues).toEqual([expect.objectContaining({ path: 'note' })]);

    const back = await move(id, 'PRINTING', 'Colours faded on the back');
    expect(back.data?.movePrintJob).toMatchObject({ stage: 'PRINTING' });
    expect(back.data?.movePrintJob?.history.at(-1)).toMatchObject({ stage: 'PRINTING', note: 'Colours faded on the back' });
  });

  it('refuses skipping or going backwards, and moving a cancelled order', async () => {
    const { id } = await order();
    const skip = await move(id, 'READY');
    expect(skip.errors?.[0]?.extensions?.issues).toEqual([
      { path: 'stage', message: 'P-000001 is waiting, so it cannot go to ready.' },
    ]);
    await moveTo(id, 'PRINTING');
    const back = await move(id, 'WAITING');
    expect((back.errors?.[0]?.extensions?.issues as { message: string }[] | undefined)?.[0]?.message).toBe('P-000001 is printing, so it cannot go to waiting.');

    const other = await order();
    await as(manager, CANCEL, { id: other.id, input: { reason: 'Customer changed design' } });
    expect((await move(other.id, 'PRINTING')).errors?.[0]?.message).toBe('P-000002 is cancelled.');
  });

  it('lets only one of two people make the same move', async () => {
    const { id } = await order();
    const results = await Promise.all([move(id, 'PRINTING'), move(id, 'PRINTING', undefined, manager)]);
    expect(results.filter((result) => result.errors)).toHaveLength(1);
    const job = await as(operator, JOB, { id });
    expect(job.data?.printJob?.history.map((event) => event.stage)).toEqual(['WAITING', 'PRINTING']);
  });
});

describe('cancelPrintOrder once printing started', () => {
  it('is refused', async () => {
    const { id } = await order();
    await moveTo(id, 'PRINTING');
    const result = await as(manager, CANCEL, { id, input: { reason: 'Customer changed design' } });
    expect(result.errors?.[0]?.message).toBe('P-000001 is already being printed, so it cannot be cancelled.');
    expect(await variant(shop.shirt.variantId)).toMatchObject({ reserved: 2 });
  });
});

describe('logSpoilage', () => {
  it('writes off the misprint, keeps the hold through a spare from the shelf, costs and audits it', async () => {
    const { id } = await order();
    await moveTo(id, 'PRINTING');

    const result = await as(manager, SPOIL, { id, input: { size: 'M', quantity: 1, reason: 'Ink smudged' } });
    // One M costs the shop 8,000. DTF sheets cost nothing yet, so the print adds nothing.
    expect(result.data?.logSpoilage?.misprints).toEqual([
      { size: 'M', sku: expect.stringMatching(/-M$/), quantity: 1, reason: 'Ink smudged', wasteCost: 8_000, actorName: 'Baraka Mollel' },
    ]);
    expect(await variant(shop.shirt.variantId)).toMatchObject({ onHand: 9, reserved: 2 });

    const audit = await AuditLogModel.findOne({ action: 'MISPRINT_LOGGED' }).lean().orFail();
    expect(audit).toMatchObject({ entityType: 'PRINT_ORDER', reason: 'Ink smudged' });
    expect(audit.changes).toEqual(
      expect.arrayContaining([{ field: 'wasteCost', from: null, to: '8000' }]),
    );
  });

  it('hides the waste cost from the print operator', async () => {
    const { id } = await order();
    await moveTo(id, 'PRINTING', 'QUALITY_CHECK');
    const result = await as(operator, SPOIL, { id, input: { size: 'L', quantity: 1, reason: 'Print off centre' } });
    expect(result.data?.logSpoilage?.misprints[0]).toMatchObject({ quantity: 1, wasteCost: null });
  });

  it('needs a spare shirt to replace the misprint', async () => {
    const { id } = await order({ sizes: [{ size: 'L', quantity: 5 }] });
    await moveTo(id, 'PRINTING');
    const result = await as(operator, SPOIL, { id, input: { size: 'L', quantity: 1, reason: 'Ink smudged' } });
    expect(errorCode(result)).toBe('INSUFFICIENT_STOCK');
    expect(await variant(shop.largeId)).toMatchObject({ onHand: 5, reserved: 5 });
    expect(await AuditLogModel.countDocuments({ action: 'MISPRINT_LOGGED' })).toBe(0);
  });

  it('only while printing or checking, and only for the sizes and count on the order', async () => {
    const { id } = await order();
    const waiting = await as(operator, SPOIL, { id, input: { size: 'M', quantity: 1, reason: 'Ink smudged' } });
    expect(waiting.errors?.[0]?.message).toBe('P-000001 is waiting: misprints are logged while printing or checking.');

    await moveTo(id, 'PRINTING');
    const noSize = await as(operator, SPOIL, { id, input: { size: 'XL', quantity: 1, reason: 'Ink smudged' } });
    expect(noSize.errors?.[0]?.extensions?.issues).toEqual([{ path: 'size', message: 'P-000001 has no XL shirts.' }]);
    const tooMany = await as(operator, SPOIL, { id, input: { size: 'M', quantity: 3, reason: 'Ink smudged' } });
    expect(tooMany.errors?.[0]?.extensions?.issues).toEqual([{ path: 'quantity', message: 'P-000001 has only 2 M shirts.' }]);
    const vague = await as(operator, SPOIL, { id, input: { size: 'M', quantity: 1, reason: 'x' } });
    expect(vague.errors?.[0]?.extensions?.issues).toEqual([expect.objectContaining({ path: 'reason' })]);
  });
});

describe('printJobs', () => {
  it('lists open orders rush first, then earliest due, with filters for stage and overdue', async () => {
    const inDays = (days: number) => new Date(Date.now() + days * 24 * 3_600_000).toISOString();
    const late = await order({ dueDate: inDays(5) });
    const soon = await order({ dueDate: inDays(2) });
    await order({ dueDate: inDays(9), rush: true });
    const cancelled = await order();
    await as(manager, CANCEL, { id: cancelled.id, input: { reason: 'Customer changed design' } });

    const all = await as<{ printJobs: { number: string }[] }>(operator, JOBS);
    expect(all.data?.printJobs.map((job) => job.number)).toEqual(['P-000003', 'P-000002', 'P-000001']);

    await moveTo(soon.id, 'PRINTING');
    const printing = await as<{ printJobs: { number: string }[] }>(operator, JOBS, { filter: { stage: 'PRINTING' } });
    expect(printing.data?.printJobs.map((job) => job.number)).toEqual(['P-000002']);

    // Both due dates pass; the ready one is no longer overdue.
    await PrintOrderModel.updateMany({ _id: { $in: [late.id, soon.id] } }, { dueDate: new Date(Date.now() - 3_600_000) });
    await moveTo(soon.id, 'QUALITY_CHECK', 'READY');
    const overdue = await as<{ printJobs: { number: string; overdue: boolean }[] }>(operator, JOBS, {
      filter: { overdueOnly: true },
    });
    expect(overdue.data?.printJobs).toEqual([{ number: 'P-000001', stage: 'WAITING', overdue: true }]);
    expect((await as(manager, ORDER, { id: late.id })).data).toEqual({ printOrder: { stage: 'WAITING', overdue: true } });
    expect((await as(manager, ORDER, { id: soon.id })).data).toEqual({ printOrder: { stage: 'READY', overdue: false } });
  });
});

describe('permissions', () => {
  const someId = '000000000000000000000000';
  itEnforcesPermissions([
    { permission: 'printJobs', query: JOBS },
    { permission: 'printJob', query: JOB, variables: { id: someId } },
    { permission: 'movePrintJob', query: MOVE, variables: { id: someId, input: { stage: 'PRINTING' } } },
    {
      permission: 'logSpoilage',
      query: SPOIL,
      variables: { id: someId, input: { size: 'M', quantity: 1, reason: 'Ink smudged' } },
    },
  ]);
});
