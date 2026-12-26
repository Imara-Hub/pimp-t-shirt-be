/**
 * Why stock changed. RECEIVE, RETURN, SALE, SPOILAGE and ADJUST change what is on the shelf;
 * RESERVE and RELEASE hold or free shelf stock for a print order without moving it. The ONLINE_
 * reasons are the online shop's: ONLINE_HOLD and ONLINE_RELEASE hold or free shirts for an online
 * order, ONLINE_SALE takes them off the shelf when it ships or is picked up, ONLINE_RETURN puts
 * returned shirts back. Online sales never touch the till's takings or shifts.
 */
export const STOCK_REASONS = [
  'SALE',
  'RECEIVE',
  'ADJUST',
  'SPOILAGE',
  'RESERVE',
  'RELEASE',
  'RETURN',
  'ONLINE_HOLD',
  'ONLINE_RELEASE',
  'ONLINE_SALE',
  'ONLINE_RETURN',
] as const;

export type StockReason = (typeof STOCK_REASONS)[number];

/** The reasons a person can pick when correcting stock by hand. */
export const ADJUST_REASONS = ['ADJUST', 'SPOILAGE'] as const satisfies readonly StockReason[];

/** Most shirts one stock line can move at once; guards against typos like 10000 for 100. */
export const MAX_STOCK_QUANTITY = 10_000;
