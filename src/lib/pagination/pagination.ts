import { z } from 'zod';
import { objectIdSchema } from '../../shared/schemas/object-id.ts';

export const MAX_PAGE_SIZE = 200;

/** `first` and `after` of a newest-first list. Spread into a zod object. */
export const pageArgs = {
  first: z.number().int().min(1).max(MAX_PAGE_SIZE),
  after: objectIdSchema.nullish(),
};

export interface Page<T> {
  items: T[];
  /** Pass as `after` to get the next page; null on the last page. */
  nextCursor: string | null;
}

/**
 * Lists are read newest first by _id, `first + 1` rows at a time: the extra row only tells
 * whether another page exists.
 */
export function toPage<T extends { id: string }>(rows: T[], first: number): Page<T> {
  const items = rows.slice(0, first);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > first && last ? last.id : null };
}
