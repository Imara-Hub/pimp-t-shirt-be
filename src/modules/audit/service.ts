import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import { pageArgs, toPage, type Page } from '../../lib/pagination/pagination.ts';
import { parseInput } from '../../lib/validation/validation.ts';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../../shared/constants/audit.ts';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';
import { AuditLogModel, type AuditLogDoc } from './model.ts';

const auditLogQuerySchema = z.object({
  filter: z
    .object({
      entityType: z.enum(AUDIT_ENTITY_TYPES).nullish(),
      entityId: objectIdSchema.nullish(),
      actorId: objectIdSchema.nullish(),
      action: z.enum(AUDIT_ACTIONS).nullish(),
      from: z.date().nullish(),
      to: z.date().nullish(),
    })
    .refine((f) => !f.from || !f.to || f.from < f.to, { message: 'must be before `to`', path: ['from'] })
    .nullish(),
  ...pageArgs,
});

export async function listAuditLog(input: unknown): Promise<Page<AuditLogDoc>> {
  const { filter, first, after } = parseInput(auditLogQuerySchema, input);

  const query: QueryFilter<AuditLogDoc> = {};
  if (filter?.entityType) query.entityType = filter.entityType;
  if (filter?.entityId) query.entityId = filter.entityId;
  if (filter?.actorId) query.actorId = filter.actorId;
  if (filter?.action) query.action = filter.action;
  if (filter?.from || filter?.to) {
    query.createdAt = { ...(filter.from ? { $gte: filter.from } : {}), ...(filter.to ? { $lt: filter.to } : {}) };
  }
  if (after) query._id = { $lt: after };

  const rows = await AuditLogModel.find(query).sort({ _id: -1 }).limit(first + 1).exec();
  return toPage(rows, first);
}
