import { createHash, timingSafeEqual } from 'node:crypto';

/** The header the online shop sends its key in. */
export const ONLINE_SHOP_HEADER = 'x-online-shop-key';

const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * Whether `given` is the online shop's key. False when no key is configured, so the online operations stay closed
 * until ONLINE_SHOP_API_KEY is set. Compared as fixed-length digests, in time that does not depend on the text.
 */
export function isOnlineShop(given: string | null, configured: string | undefined): boolean {
  if (!configured || !given) return false;
  return timingSafeEqual(digest(given), digest(configured));
}
