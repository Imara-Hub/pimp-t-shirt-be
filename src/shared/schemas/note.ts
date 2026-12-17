import { z } from 'zod';

/** A free-text note kept with a record: trimmed, at most 200 characters. */
export const noteSchema = z.string().trim().max(200, 'must be at most 200 characters');
