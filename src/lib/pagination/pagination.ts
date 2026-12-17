import type { HydratedDocument, Model, QueryFilter } from 'mongoose';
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
function toPage<T extends { _id: unknown }>(rows: T[], first: number): Page<T> {
  const items = rows.slice(0, first);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > first && last ? String(last._id) : null };
}

/** One page of a newest-first list: rows matching `filter`, older than the `after` cursor. */
export async function findPage<R>(
  model: Model<R>,
  filter: QueryFilter<R>,
  { first, after }: { first: number; after?: string | null | undefined },
): Promise<Page<HydratedDocument<R>>> {
  const query: QueryFilter<R> = after ? { $and: [filter, { _id: { $lt: after } }] } : filter;
  const rows: HydratedDocument<R>[] = await model.find(query).sort({ _id: -1 }).limit(first + 1).exec();
  return toPage(rows, first);
}

/** A createdAt condition for an optional from (inclusive) and to (exclusive); undefined when neither is set. */
export function createdBetween(from: Date | null | undefined, to: Date | null | undefined) {
  if (!from && !to) return undefined;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
}
