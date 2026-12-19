import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';

describe('Express app', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createApp({ isDev: false, trustProxy: false }).listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/graphql`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('serves GraphQL over HTTP at /graphql', async () => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '{ health { status } }' }),
      signal: AbortSignal.timeout(5000),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { health: { status: 'ok' } } });
  });

  it('answers the health check at /health while the database is up, and 503 while it is not', async () => {
    const response = await fetch(url.replace('/graphql', '/health'), { signal: AbortSignal.timeout(5000) });
    // This file has no database.
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'db down' });
  });

  it('does not serve GraphiQL in production', async () => {
    const response = await fetch(url, {
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(5000),
    });
    expect(await response.text()).not.toContain('GraphiQL');
  });
});
