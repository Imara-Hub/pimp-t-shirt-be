import { z } from 'zod';

/** A case-insensitive pattern matching `text` anywhere, with regex characters typed by a user made harmless. */
export function searchPattern(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

/** The optional search text a list query accepts. */
export const searchSchema = z.string().trim().max(80).nullish();
