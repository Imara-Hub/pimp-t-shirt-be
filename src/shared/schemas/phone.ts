import { z } from 'zod';

/**
 * Tanzanian mobile number, stored as +255XXXXXXXXX.
 * Accepts 0712 345 678, 712345678, 255712345678, +255 712-345-678 and the common +255 0712… mix-up.
 */
export const tzPhoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .transform((value) => value.replace(/^(?:\+?255)?0?/, ''))
  .refine((digits) => /^[67]\d{8}$/.test(digits), 'must be a Tanzanian mobile number, e.g. 0712345678')
  .transform((digits) => `+255${digits}`);
