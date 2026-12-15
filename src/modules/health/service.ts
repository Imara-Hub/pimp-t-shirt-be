import { isDbConnected } from '../../config/db.ts';
import type { Health } from '../../types/graphql.ts';

export function getHealth(): Health {
  return {
    status: 'ok',
    db: isDbConnected() ? 'UP' : 'DOWN',
    uptimeSeconds: Math.floor(process.uptime()),
    time: new Date(),
  };
}
