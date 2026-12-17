import { isValidObjectId } from 'mongoose';
import type { YogaInitialContext } from 'graphql-yoga';
import { verifyToken } from '../lib/jwt/jwt.ts';
import { UserModel, type UserDoc } from '../modules/users/model.ts';
import { createLoaders, type Loaders } from './loaders.ts';

interface AuthContext {
  /** The logged-in, active user; null when there is no valid token. */
  user: UserDoc | null;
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
 * Reads `Authorization: Bearer <token>` and loads the user fresh from the DB, so a deactivated
 * account, a changed role or a new PIN (which ends older sessions) takes effect on the very next request.
 */
export async function buildContext({ request }: YogaInitialContext): Promise<AuthContext> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const owner = token ? verifyToken(token) : null;
  const user = owner && isValidObjectId(owner.id) ? await UserModel.findById(owner.id) : null;
  return {
    user: user?.active && user.sessionVersion === owner?.sessionVersion ? user : null,
    loaders: createLoaders(),
  };
}
