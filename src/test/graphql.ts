import type { ExecutionResult } from 'graphql';
import { createYogaServer } from '../graphql/yoga.ts';
import { SESSION_COOKIE } from '../lib/session/cookie.ts';

const yoga = createYogaServer({ isDev: false });

interface ExecuteOptions {
  variables?: Record<string, unknown> | undefined;
  /** Sent as the session cookie, as a logged-in browser does. */
  token?: string | undefined;
  /** The caller's address; each call gets its own unless a test needs them to share one. */
  clientAddress?: string | undefined;
  /** Extra request headers, e.g. the online shop's key. */
  headers?: Record<string, string> | undefined;
}

let calls = 0;

/** Runs one GraphQL operation against the real Yoga server, without opening a port, and returns the whole response. */
export function send(
  query: string,
  { variables, token, clientAddress = `test-${++calls}`, headers = {} }: ExecuteOptions = {},
): Promise<Response> {
  return Promise.resolve(
    yoga.fetch(
      'http://test/graphql',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
          ...headers,
        },
        body: JSON.stringify({ query, variables }),
      },
      { clientAddress },
    ),
  );
}

/** Runs one GraphQL operation and returns its result. */
export async function execute<TData = Record<string, unknown>>(
  query: string,
  options: ExecuteOptions = {},
): Promise<ExecutionResult<TData>> {
  return (await (await send(query, options)).json()) as ExecutionResult<TData>;
}

/** The session token a response set in its cookie: '' when it cleared the cookie, undefined when it set none. */
export function sessionTokenFrom(response: Response): string | undefined {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  return cookie?.slice(SESSION_COOKIE.length + 1).split(';')[0];
}

/** The code of the first error, e.g. 'FORBIDDEN'. */
export function errorCode<TData>(result: ExecutionResult<TData>): unknown {
  return result.errors?.[0]?.extensions?.code;
}
