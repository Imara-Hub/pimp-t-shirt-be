import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { createTestUser, type TestUser } from '../../../test/factories.ts';
import { execute } from '../../../test/graphql.ts';
import { itEnforcesPermissions } from '../../../test/permissions.ts';

// The figures themselves are checked against a whole day of trading in src/test/shop-day.test.ts.
const REPORT = /* GraphQL */ `
  query ($input: ReportInput!) {
    report(input: $input) { days { date total } money { total } }
  }
`;

useTestDb();

let manager: TestUser;

beforeEach(async () => {
  manager = await createTestUser('MANAGER');
});

describe('report', () => {
  it('gives a row for every day, and refuses a backwards or too long range', async () => {
    const result = await execute<{ report: { days: { date: string; total: number }[]; money: { total: number } } }>(REPORT, {
      token: manager.token,
      variables: { input: { from: '2026-02-27', to: '2026-03-02' } },
    });
    expect(result.data?.report.days.map((day) => day.date)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    expect(result.data?.report.money.total).toBe(0);
    const issue = async (from: string, to: string) =>
      (await execute(REPORT, { token: manager.token, variables: { input: { from, to } } })).errors?.[0]?.extensions?.issues;
    expect(await issue('2026-03-02', '2026-03-01')).toEqual([{ path: 'to', message: 'must be on or after the start date' }]);
    expect(await issue('2026-01-01', '2026-06-01')).toEqual([{ path: 'to', message: 'a report covers at most 92 days' }]);
    expect(await issue('17/12/2026', '2026-12-17')).toEqual([expect.objectContaining({ path: 'input.from' })]);
    // Days that do not exist are refused, not read as another day or turned into a server error.
    expect(await issue('2026-02-30', '2026-03-02')).toEqual([{ path: 'input.from', message: 'is not a real date' }]);
    expect(await issue('2026-12-01', '2026-13-01')).toEqual([{ path: 'input.to', message: 'is not a real date' }]);
  });
});

describe('permissions', () => {
  itEnforcesPermissions([{ permission: 'report', query: REPORT, variables: { input: { from: '2026-12-01', to: '2026-12-01' } } }]);
});
