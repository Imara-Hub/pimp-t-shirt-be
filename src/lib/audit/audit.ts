import type { ClientSession, Types } from 'mongoose';
import { AuditLogModel, type AuditChange } from '../../modules/audit/model.ts';
import type { UserDoc } from '../../modules/users/model.ts';
import { SYSTEM_ACTOR_NAME, type AuditAction, type AuditEntityType } from '../../shared/constants/audit.ts';

interface AuditEntry {
  /** The logged-in user who made the change; null for the system. */
  actor: UserDoc | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: Types.ObjectId;
  changes?: AuditChange[];
  reason?: string;
}

type AuditValue = string | boolean | number | null | undefined;

/**
 * The only way to write to the audit log. Pass the session of the transaction that makes the
 * change, so the change and its entry are saved together or not at all.
 */
export async function recordAudit(entry: AuditEntry, session?: ClientSession): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorId: entry.actor?._id ?? null,
        actorName: entry.actor?.name ?? SYSTEM_ACTOR_NAME,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        changes: entry.changes ?? [],
        reason: entry.reason ?? null,
      },
    ],
    { session: session ?? null },
  );
}

/** Builds the change list from [field, before, after] triples, keeping only fields that changed. */
export function auditChanges(fields: [field: string, from: AuditValue, to: AuditValue][]): AuditChange[] {
  return fields
    .map(([field, from, to]) => ({ field, from: toDisplay(from), to: toDisplay(to) }))
    .filter((change) => change.from !== change.to);
}

function toDisplay(value: AuditValue): string | null {
  return value == null ? null : String(value);
}
