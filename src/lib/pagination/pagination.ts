import type { HydratedDocument, Model, QueryFilter } from 'mongoose';
import { z } from 'zod';

export const MAX_PAGE_SIZE = 200;

/** `first` and `offset` of a newest-first list, read a page at a time. Spread into a zod object. */
export const pageArgs = {
  first: z.number().int().min(1).max(MAX_PAGE_SIZE),
  offset: z.number().int().min(0).default(0),
};

export interface Page<T> {
  items: T[];
  /** How many match `filter`, over every page. */
  total: number;
}

/** One page of a newest-first list: rows matching `filter`, skipping the `offset` newest, and how many match in all. */
export async function findPage<R>(
  model: Model<R>,
  filter: QueryFilter<R>,
  { first, offset }: { first: number; offset: number },
): Promise<Page<HydratedDocument<R>>> {
  const [items, total] = await Promise.all([
    model.find(filter).sort({ _id: -1 }).skip(offset).limit(first).exec(),
    model.countDocuments(filter).exec(),
  ]);
  return { items, total };
}

/** A createdAt condition for an optional from (inclusive) and to (exclusive); undefined when neither is set. */
export function createdBetween(from: Date | null | undefined, to: Date | null | undefined) {
  if (!from && !to) return undefined;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
}
