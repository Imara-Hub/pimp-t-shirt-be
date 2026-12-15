import { z } from 'zod';

export const pinSchema = z.string().regex(/^\d{4,6}$/, 'must be 4 to 6 digits');
