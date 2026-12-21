import { execute } from './graphql.ts';

export const SHIFT_FIELDS = `id userName status openingFloat salesCount refundsCount expectedCash countedCash cashDifference note
  closedByName takings { method amount }`;

export const START_SHIFT = /* GraphQL */ `mutation { startShift { ${SHIFT_FIELDS} } }`;

/** Starts today's shift for the Cashier with this token, as the app does when it opens, and returns its id. */
export async function startTestShift(token: string): Promise<string> {
  const result = await execute<{ startShift: { id: string } }>(START_SHIFT, { token });
  const id = result.data?.startShift.id;
  if (!id) throw new Error(`Shift not started: ${JSON.stringify(result.errors)}`);
  return id;
}
