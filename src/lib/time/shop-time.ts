/** The shop is in Tanzania: East Africa Time, UTC+3 all year (no daylight saving). */
export const SHOP_TIME_ZONE = 'Africa/Dar_es_Salaam';
const SHOP_OFFSET = '+03:00';

/** Midnight at the start of the 1st of the current month, shop time. */
export function startOfShopMonth(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE, year: 'numeric', month: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return new Date(`${part('year')}-${part('month')}-01T00:00:00${SHOP_OFFSET}`);
}
