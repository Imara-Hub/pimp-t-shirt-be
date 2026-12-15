import { forbidden, unauthenticated } from '../lib/errors/errors.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { PERMISSIONS, type Permission } from '../shared/constants/permissions.ts';
import type { Role } from '../shared/constants/roles.ts';
import type { GraphQLContext } from './context.ts';

/** Throws UNAUTHENTICATED or FORBIDDEN unless the user's role may run `permission`. */
export function requirePermission(ctx: GraphQLContext, permission: Permission): UserDoc {
  if (!ctx.user) throw unauthenticated();
  const allowed: readonly Role[] = PERMISSIONS[permission];
  if (!allowed.includes(ctx.user.role)) throw forbidden();
  return ctx.user;
}
