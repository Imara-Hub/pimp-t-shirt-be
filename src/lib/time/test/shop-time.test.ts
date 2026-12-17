import { describe, expect, it } from 'vitest';
import { startOfShopMonth } from '../shop-time.ts';

describe('startOfShopMonth', () => {
  it('is midnight on the 1st in Tanzania, even when it is still the previous month in UTC', () => {
    expect(startOfShopMonth(new Date('2026-12-17T10:00:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    // 22:30 UTC on 30 November is already 1 December in Dar es Salaam.
    expect(startOfShopMonth(new Date('2026-11-30T22:30:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(startOfShopMonth(new Date('2026-11-30T20:30:00Z')).toISOString()).toBe('2026-10-31T21:00:00.000Z');
  });
});
