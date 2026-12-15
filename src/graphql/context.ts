import { isValidObjectId } from 'mongoose';
import type { YogaInitialContext } from 'graphql-yoga';
import { verifyToken } from '../lib/jwt/jwt.ts';
import { UserModel, type UserDoc } from '../modules/users/model.ts';

interface AuthContext {
  /** The logged-in, active user; null when there is no valid token. */
  user: UserDoc | null;
}

export type GraphQLContext = YogaInitialContext & AuthContext;

/**
 * Reads `Authorization: Bearer <token>` and loads the user fresh from the DB, so a deactivated
 * account or a changed role takes effect on the very next request.
 */
export async function buildContext({ request }: YogaInitialContext): Promise<AuthContext> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const userId = token ? verifyToken(token) : null;
  const user = userId && isValidObjectId(userId) ? await UserModel.findById(userId) : null;
  return { user: user?.active ? user : null };
}
