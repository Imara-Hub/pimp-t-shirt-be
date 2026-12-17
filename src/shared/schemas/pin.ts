import { z } from 'zod';

/** Rule for new PINs: the user picks 4 or 6 digits. */
export const pinSchema = z.string().regex(/^(?:\d{4}|\d{6})$/, 'must be 4 or 6 digits');
