import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  type AuditAction,
  type AuditEntityType,
} from '../../shared/constants/audit.ts';

/** One field's change, as display strings; null means "no value". */
export interface AuditChange {
  field: string;
  from: string | null;
  to: string | null;
}

interface AuditLogRecord {
  /** Null when the system made the change. */
  actorId: Types.ObjectId | null;
  /** Snapshot, so the entry still reads correctly after the user is renamed. */
  actorName: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: Types.ObjectId;
  changes: AuditChange[];
  reason: string | null;
  createdAt: Date;
}

const auditChangeSchema = new Schema<AuditChange>(
  {
    field: { type: String, required: true },
    from: { type: String, default: null },
    to: { type: String, default: null },
  },
  { _id: false },
);

/** Append-only: entries are only ever created, never updated or deleted. */
const auditLogSchema = new Schema<AuditLogRecord>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String, required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entityType: { type: String, enum: AUDIT_ENTITY_TYPES, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    changes: { type: [auditChangeSchema], default: [] },
    reason: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Newest-first lists use _id (it grows with time); these serve the common filters.
auditLogSchema.index({ entityType: 1, entityId: 1, _id: -1 });
auditLogSchema.index({ actorId: 1, _id: -1 });
auditLogSchema.index({ action: 1, _id: -1 });

export type AuditLogDoc = HydratedDocument<AuditLogRecord>;

export const AuditLogModel = model<AuditLogRecord>('AuditLog', auditLogSchema);
