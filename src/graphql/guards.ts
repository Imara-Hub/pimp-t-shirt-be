import { forbidden, unauthenticated } from '../lib/errors/errors.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { PERMISSIONS, type Permission } from '../shared/constants/permissions.ts';
import type { Role } from '../shared/constants/roles.ts';
import type { GraphQLContext } from './context.ts';

/** Whether the logged-in user's role may use `permission`; for fields hidden from some roles. */
export function hasPermission(ctx: GraphQLContext, permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return ctx.user !== null && allowed.includes(ctx.user.role);
}

/** Throws UNAUTHENTICATED unless the request comes from the online shop (its key in X-Online-Shop-Key). */
export function requireOnlineShop(ctx: GraphQLContext): void {
  if (!ctx.onlineShop) throw unauthenticated('Only the online shop can do this.');
}

/** Throws UNAUTHENTICATED or FORBIDDEN unless the user's role may run `permission`. */
export function requirePermission(ctx: GraphQLContext, permission: Permission): UserDoc {
  if (!ctx.user) throw unauthenticated();
  if (!hasPermission(ctx, permission)) throw forbidden();
  return ctx.user;
}
