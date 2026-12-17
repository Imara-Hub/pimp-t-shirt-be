import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { buildReport } from './service.ts';

export const reportsResolvers: Resolvers = {
  Query: {
    report: (_parent, args, ctx) => {
      requirePermission(ctx, 'report');
      return buildReport(args);
    },
  },
};
