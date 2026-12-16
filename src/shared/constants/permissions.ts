import { ROLES, type Role } from './roles.ts';

/** Which roles may run each query and mutation. Every guarded resolver names its entry here. */
export const PERMISSIONS = {
  me: ROLES,
  users: ['OWNER'],
  createUser: ['OWNER'],
  updateUser: ['OWNER'],
  deactivateUser: ['OWNER'],
  auditLog: ['OWNER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
