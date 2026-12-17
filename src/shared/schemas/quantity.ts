import { z } from 'zod';
import { MAX_STOCK_QUANTITY } from '../constants/stock.ts';

/** How many shirts: a whole number from 1 to the stock limit. */
export const quantitySchema = z
  .number()
  .int('must be a whole number')
  .min(1, 'must be at least 1')
  .max(MAX_STOCK_QUANTITY, `must be at most ${MAX_STOCK_QUANTITY}`);

/** For `.refine`: true when no two items have the same value in `field`, e.g. each size listed once. */
export function distinct<K extends string>(field: K) {
  return (items: readonly Record<K, unknown>[]) => new Set(items.map((item) => item[field])).size === items.length;
}
