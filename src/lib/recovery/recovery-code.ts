import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

/** Crockford's base 32: no I, L, O or U, so a code copied by hand is hard to get wrong. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GROUPS = 4;
const GROUP_LENGTH = 4;

/** A new random recovery code, e.g. `7K3M-Q9TD-2XHC-WP4R`: 80 random bits, far too many to guess. */
export function newRecoveryCode(): string {
  return Array.from({ length: GROUPS }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  ).join('-');
}

/** The code as typed, made comparable: any case, spaces or dashes, and O / I / L read as 0 / 1 / 1. */
function normalise(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

/**
 * What is stored instead of the code. A fast hash is enough: unlike a PIN, the code is random and far too long to
 * guess, so there is nothing to slow down.
 */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(normalise(code)).digest('hex');
}

export function recoveryCodeMatches(typed: string, storedHash: string): boolean {
  const typedHash = Buffer.from(hashRecoveryCode(typed), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return typedHash.length === stored.length && timingSafeEqual(typedHash, stored);
}
