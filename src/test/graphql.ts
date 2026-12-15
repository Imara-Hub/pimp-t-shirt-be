import type { ExecutionResult } from 'graphql';
import { createYogaServer } from '../graphql/yoga.ts';

const yoga = createYogaServer({ isDev: false });

/** Runs one GraphQL operation against the real Yoga server, without opening a port. */
export async function execute<TData>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<ExecutionResult<TData>> {
  const response = await yoga.fetch('http://test/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()) as ExecutionResult<TData>;
}
