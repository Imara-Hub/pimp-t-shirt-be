import type { Resolvers } from '../../types/graphql.ts';
import { getHealth } from './service.ts';

export const healthResolvers: Resolvers = {
  Query: {
    // Public on purpose: used by uptime monitors, so no role guard.
    health: () => getHealth(),
  },
};
