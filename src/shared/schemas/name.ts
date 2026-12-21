import { z } from 'zod';

/** A person's or product's name: trimmed, 1 to 80 characters. */
export const nameSchema = z.string().trim().min(1, 'is required').max(80, 'must be at most 80 characters');
