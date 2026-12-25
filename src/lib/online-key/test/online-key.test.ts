import { describe, expect, it } from 'vitest';
import { isOnlineShop } from '../online-key.ts';

const KEY = 'test-only-online-shop-key-0123456789abcdef';

describe('isOnlineShop', () => {
  it('accepts only the configured key', () => {
    expect(isOnlineShop(KEY, KEY)).toBe(true);
    expect(isOnlineShop(`${KEY}x`, KEY)).toBe(false);
    expect(isOnlineShop('short', KEY)).toBe(false);
    expect(isOnlineShop('', KEY)).toBe(false);
    expect(isOnlineShop(null, KEY)).toBe(false);
  });

  it('is closed while no key is configured', () => {
    expect(isOnlineShop(KEY, undefined)).toBe(false);
    expect(isOnlineShop('', '')).toBe(false);
  });
});
