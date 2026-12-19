/** The shop is in Tanzania: East Africa Time, UTC+3 all year (no daylight saving). */
export const SHOP_TIME_ZONE = 'Africa/Dar_es_Salaam';
const SHOP_OFFSET = '+03:00';

/** Midnight at the start of the 1st of the current month, shop time. */
export function startOfShopMonth(now = new Date()): Date {
  return shopDayStart(`${shopDate(now).slice(0, 8)}01`);
}

/** The shop's calendar day of a moment, as YYYY-MM-DD. */
export function shopDate(moment: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE }).format(moment);
}

/** The hour of the shop's clock at a moment, 0 to 23. */
export function shopHour(moment: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TIME_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(moment));
}

/** Midnight at the start of a shop day given as YYYY-MM-DD. */
export function shopDayStart(date: string): Date {
  return new Date(`${date}T00:00:00${SHOP_OFFSET}`);
}

/** True when a YYYY-MM-DD string names a day that exists, e.g. not 2026-02-30 or 2026-13-01. */
export function isCalendarDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

/** The next calendar day after a YYYY-MM-DD date. */
export function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}
