import { isValidObjectId } from 'mongoose';
import type { YogaInitialContext } from 'graphql-yoga';
import { env } from '../config/env.ts';
import { verifyToken } from '../lib/jwt/jwt.ts';
import { isOnlineShop, ONLINE_SHOP_HEADER } from '../lib/online-key/online-key.ts';
import { readSessionToken } from '../lib/session/cookie.ts';
import { UserModel, type UserDoc } from '../modules/users/model.ts';
import { createLoaders, type Loaders } from './loaders.ts';

interface AuthContext {
  /** The logged-in, active user; null when there is no valid token. */
  user: UserDoc | null;
  /** True when the request carries the online shop's key (never together with a user). */
  onlineShop: boolean;
  /** Per-request DataLoaders. */
  loaders: Loaders;
}

/** What the HTTP layer hands every request. */
export interface ServerContext {
  /** The caller's address, for limits such as login attempts. */
  clientAddress?: string | undefined;
}

export type GraphQLContext = YogaInitialContext & ServerContext & AuthContext;

/**
 * Reads the session cookie (the only place a login lives) and loads the user fresh from the DB, so a deactivated
 * account, a changed role, a new PIN or a log out (which end older sessions) takes effect on the very next request.
 */
export async function buildContext({ request }: YogaInitialContext): Promise<AuthContext> {
  // The online shop is a server, not a person: it never has a session, and a staff login never counts as it.
  if (isOnlineShop(request.headers.get(ONLINE_SHOP_HEADER), env.ONLINE_SHOP_API_KEY)) {
    return { user: null, onlineShop: true, loaders: createLoaders() };
  }
  const token = readSessionToken(request);
  const owner = token ? verifyToken(token) : null;
  const user = owner && isValidObjectId(owner.id) ? await UserModel.findById(owner.id) : null;
  return {
    user: user?.active && user.sessionVersion === owner?.sessionVersion ? user : null,
    onlineShop: false,
    loaders: createLoaders(),
  };
}
