/**
 * An online order's hold on shop stock. HELD expires unless the online shop confirms it (a paid or phone-confirmed
 * order); CONFIRMED waits for shipping or pickup; SOLD has left the shelf; RELEASED gave the shirts back.
 */
export const ONLINE_HOLD_STATUSES = ['HELD', 'CONFIRMED', 'SOLD', 'RELEASED'] as const;

export type OnlineHoldStatus = (typeof ONLINE_HOLD_STATUSES)[number];

/** How long a HELD hold lasts when the online shop does not say: twice its 10-minute checkout hold, plus margin. */
export const DEFAULT_ONLINE_HOLD_MINUTES = 30;

/** Most lines and shirts one online order may hold. */
export const MAX_ONLINE_LINES = 50;
export const MAX_ONLINE_LINE_QUANTITY = 100;
