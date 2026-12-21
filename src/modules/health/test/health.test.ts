import { describe, expect, it } from 'vitest';
import { disconnectDb } from '../../../config/db.ts';
import { connectTestDb, useTestDb } from '../../../test/db.ts';
import { errorCode, execute } from '../../../test/graphql.ts';

interface HealthData {
  health: { status: string; db: 'UP' | 'DOWN'; uptimeSeconds: number; time: string };
}

const HEALTH = /* GraphQL */ `
  query {
    health {
      status
      db
      uptimeSeconds
      time
    }
  }
`;

useTestDb();

describe('health query', () => {
  it('reports ok with the database UP, without logging in', async () => {
    const result = await execute<HealthData>(HEALTH);

    expect(result.errors).toBeUndefined();
    expect(result.data?.health.status).toBe('ok');
    expect(result.data?.health.db).toBe('UP');
    expect(result.data?.health.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(result.data?.health.time ?? ''))).toBe(false);
  });

  it('reports the database DOWN after disconnecting', async () => {
    await disconnectDb();
    try {
      const result = await execute<HealthData>(HEALTH);
      expect(result.data?.health.db).toBe('DOWN');
    } finally {
      await connectTestDb();
    }
  });

  it('rejects an unknown field with GRAPHQL_VALIDATION_FAILED', async () => {
    const result = await execute('query { health { nope } }');
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('GRAPHQL_VALIDATION_FAILED');
  });
});
