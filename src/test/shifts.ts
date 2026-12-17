import { execute } from './graphql.ts';

export const SHIFT_FIELDS = `id userName status openingFloat salesCount refundsCount expectedCash countedCash cashDifference note
  closedByName takings { method amount }`;

export const OPEN_SHIFT = /* GraphQL */ `
  mutation ($input: OpenShiftInput!) { openShift(input: $input) { ${SHIFT_FIELDS} } }
`;

/** Opens a shift for the user with this token and returns its id. */
export async function openTestShift(token: string, openingFloat = 50_000): Promise<string> {
  const result = await execute<{ openShift: { id: string } }>(OPEN_SHIFT, { token, variables: { input: { openingFloat } } });
  const id = result.data?.openShift.id;
  if (!id) throw new Error(`Shift not opened: ${JSON.stringify(result.errors)}`);
  return id;
}
