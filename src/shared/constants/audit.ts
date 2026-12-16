/** Every kind of audited change. Each feature adds its own actions here. */
export const AUDIT_ACTIONS = ['USER_CREATED', 'USER_UPDATED', 'USER_DEACTIVATED', 'USER_LOCKED'] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITY_TYPES = ['USER'] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

/** Shown as the actor when no logged-in user made the change (seed script, automatic lockout). */
export const SYSTEM_ACTOR_NAME = 'SYSTEM';
