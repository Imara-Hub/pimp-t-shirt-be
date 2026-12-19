import { z } from 'zod';
import type { Role } from '../constants/roles.ts';

/** Rule for new PINs: the user picks 4 or 6 digits. */
export const pinSchema = z.string().regex(/^(?:\d{4}|\d{6})$/, 'must be 4 or 6 digits');

/** The people who can see the money and change everything: a 4-digit PIN (10,000 choices) is too easy to guess. */
const SIX_DIGIT_ROLES: readonly Role[] = ['OWNER', 'MANAGER'];

export const SIX_DIGITS_NEEDED = 'Owners and Managers need a 6-digit PIN';

export function needsSixDigits(role: Role): boolean {
  return SIX_DIGIT_ROLES.includes(role);
}

/** True for an Owner or Manager still on a 4-digit PIN: they must choose a 6-digit one before anything else. */
export function mustChangePin(user: { role: Role; pinLength: number }): boolean {
  return needsSixDigits(user.role) && user.pinLength !== 6;
}
