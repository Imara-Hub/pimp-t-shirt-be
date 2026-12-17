import { z } from 'zod';

/** An amount in TZS: a whole number, never negative. */
export const moneySchema = z.number().int('must be a whole number of TZS').min(0, 'cannot be negative');
