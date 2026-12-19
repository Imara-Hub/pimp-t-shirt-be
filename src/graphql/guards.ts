import { appError, ErrorCode, forbidden, unauthenticated } from '../lib/errors/errors.ts';
import type { UserDoc } from '../modules/users/model.ts';
import { PERMISSIONS, type Permission } from '../shared/constants/permissions.ts';
import type { Role } from '../shared/constants/roles.ts';
import { mustChangePin, SIX_DIGITS_NEEDED } from '../shared/schemas/pin.ts';
import type { GraphQLContext } from './context.ts';

/** Whether the logged-in user's role may use `permission`; for fields hidden from some roles. */
export function hasPermission(ctx: GraphQLContext, permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return ctx.user !== null && allowed.includes(ctx.user.role);
}

/** What an Owner or Manager still on a 4-digit PIN may do: see who they are and choose a 6-digit PIN. */
const BEFORE_PIN_CHANGE: ReadonlySet<Permission> = new Set(['me', 'changeMyPin']);

/**
 * Throws UNAUTHENTICATED or FORBIDDEN unless the user's role may run `permission`, and PIN_CHANGE_REQUIRED while an
 * Owner or Manager has not yet chosen a 6-digit PIN.
 */
export function requirePermission(ctx: GraphQLContext, permission: Permission): UserDoc {
  if (!ctx.user) throw unauthenticated();
  if (mustChangePin(ctx.user) && !BEFORE_PIN_CHANGE.has(permission)) {
    throw appError(ErrorCode.PIN_CHANGE_REQUIRED, `${SIX_DIGITS_NEEDED}: choose one to carry on.`);
  }
  if (!hasPermission(ctx, permission)) throw forbidden();
  return ctx.user;
}
