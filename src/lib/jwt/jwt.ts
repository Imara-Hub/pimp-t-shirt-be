import jwt from 'jsonwebtoken';
import { env } from '../../config/env.ts';

const ALGORITHM = 'HS256';
export const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

export interface SignedToken {
  token: string;
  expiresAt: Date;
}

/** Who a token belongs to. A token stops working once the user's sessionVersion moves on. */
export interface TokenOwner {
  id: string;
  sessionVersion: number;
}

/** Signs a token carrying the user id and session version; role and status are read from the DB per request. */
export function signToken(owner: TokenOwner): SignedToken {
  // Fix the issue time ourselves so expiresAt matches the token's own `exp` to the second.
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = jwt.sign({ iat: issuedAt, ver: owner.sessionVersion }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: owner.id,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  });
  return { token, expiresAt: new Date((issuedAt + TOKEN_LIFETIME_SECONDS) * 1000) };
}

/** Returns the token's owner, or null if the token is malformed, tampered with or expired. */
export function verifyToken(token: string): TokenOwner | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
    if (typeof payload !== 'object' || typeof payload.sub !== 'string') return null;
    const version: unknown = payload.ver;
    return typeof version === 'number' ? { id: payload.sub, sessionVersion: version } : null;
  } catch {
    return null;
  }
}
