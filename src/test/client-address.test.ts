import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { useTestDb } from './db.ts';

useTestDb();

/** Sends 11 wrong logins claiming to come from `first`, then one claiming `second`; returns the last two answers. */
async function wrongLogins(trustProxy: boolean | number, first: string, second: string): Promise<[string, string]> {
  server = createApp({ isDev: false, trustProxy }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`;
  const send = async (from: string) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': from },
      body: JSON.stringify({ query: 'mutation { login(input: { userId: "0123456789abcdef01234567", pin: "0000" }) { expiresAt } }' }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await response.json()) as { errors: { extensions: { code: string } }[] };
    return body.errors[0]?.extensions.code ?? '';
  };
  let last = '';
  // A fresh made-up address in front each time: what a browser could add before the proxies' own entries.
  for (let i = 0; i < 11; i += 1) last = await send(`10.9.9.${i}, ${first}`);
  return [last, await send(second)];
}

let server: Server | undefined;
afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
});

describe('the login limit behind a proxy', () => {
  it('with TRUST_PROXY, tells devices apart by the address the proxy forwarded', async () => {
    expect(await wrongLogins(true, '203.0.113.9', '198.51.100.4')).toEqual(['RATE_LIMITED', 'UNAUTHENTICATED']);
  });

  it('with TRUST_PROXY=2 (Vercel, then Render), takes the address the outer proxy saw, not what the browser added', async () => {
    expect(await wrongLogins(2, '203.0.113.9, 10.0.0.1', '198.51.100.4, 10.0.0.1')).toEqual(['RATE_LIMITED', 'UNAUTHENTICATED']);
  });

  it('without it, ignores the header a browser could fake', async () => {
    expect(await wrongLogins(false, '192.0.2.1', '192.0.2.2')).toEqual(['RATE_LIMITED', 'RATE_LIMITED']);
  });
});
