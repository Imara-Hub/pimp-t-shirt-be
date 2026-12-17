import type { ExecutionResult } from 'graphql';
import { createYogaServer } from '../graphql/yoga.ts';

const yoga = createYogaServer({ isDev: false });

interface ExecuteOptions {
  variables?: Record<string, unknown> | undefined;
  /** Sent as `Authorization: Bearer <token>`. */
  token?: string | undefined;
  /** The caller's address; each call gets its own unless a test needs them to share one. */
  clientAddress?: string | undefined;
}

let calls = 0;

/** Runs one GraphQL operation against the real Yoga server, without opening a port. */
export async function execute<TData = Record<string, unknown>>(
  query: string,
  { variables, token, clientAddress = `test-${++calls}` }: ExecuteOptions = {},
): Promise<ExecutionResult<TData>> {
  const response = await yoga.fetch('http://test/graphql', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  }, { clientAddress });
  return (await response.json()) as ExecutionResult<TData>;
}

/** The code of the first error, e.g. 'FORBIDDEN'. */
export function errorCode<TData>(result: ExecutionResult<TData>): unknown {
  return result.errors?.[0]?.extensions?.code;
}
