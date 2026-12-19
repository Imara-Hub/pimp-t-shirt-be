import { createHash, randomBytes } from 'node:crypto';

/**
 * What is stored instead of a random secret (a recovery code, a link's code). A fast hash is enough: unlike a PIN,
 * these are random and far too long to guess, so there is nothing to slow down.
 */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** 256 random bits, safe in a URL. */
export function newUrlToken(): string {
  return randomBytes(32).toString('base64url');
}
