import jwt from 'jsonwebtoken';
import { env } from '../../config/env.ts';

const ALGORITHM = 'HS256';
export const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

export interface SignedToken {
  token: string;
  expiresAt: Date;
}

/** Signs a token carrying only the user id; role and status are read from the DB per request. */
export function signToken(userId: string): SignedToken {
  // Fix the issue time ourselves so expiresAt matches the token's own `exp` to the second.
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = jwt.sign({ iat: issuedAt }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  });
  return { token, expiresAt: new Date((issuedAt + TOKEN_LIFETIME_SECONDS) * 1000) };
}

/** Returns the user id, or null if the token is malformed, tampered with or expired. */
export function verifyToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}
