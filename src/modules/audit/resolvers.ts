import { requirePermission } from '../../graphql/guards.ts';
import type { Resolvers } from '../../types/graphql.ts';
import { listAuditLog } from './service.ts';

export const auditResolvers: Resolvers = {
  Query: {
    auditLog: (_parent, args, ctx) => {
      requirePermission(ctx, 'auditLog');
      return listAuditLog(args);
    },
  },
  AuditLogEntry: {
    actorId: (entry) => entry.actorId?.toString() ?? null,
    entityId: (entry) => entry.entityId.toString(),
  },
};
