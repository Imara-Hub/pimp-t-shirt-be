import { describe, expect, it } from 'vitest';
import { isCalendarDate, nextDate, shopDate, shopDayStart, startOfShopMonth } from '../shop-time.ts';

describe('startOfShopMonth', () => {
  it('is midnight on the 1st in Tanzania, even when it is still the previous month in UTC', () => {
    expect(startOfShopMonth(new Date('2026-12-17T10:00:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    // 22:30 UTC on 30 November is already 1 December in Dar es Salaam.
    expect(startOfShopMonth(new Date('2026-11-30T22:30:00Z')).toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(startOfShopMonth(new Date('2026-11-30T20:30:00Z')).toISOString()).toBe('2026-10-31T21:00:00.000Z');
  });
});

describe('shop days', () => {
  it('reads the calendar day in Dar es Salaam, not UTC', () => {
    expect(shopDate(new Date('2026-12-16T21:30:00Z'))).toBe('2026-12-17');
    expect(shopDate(new Date('2026-12-16T20:30:00Z'))).toBe('2026-12-16');
  });

  it('starts a day at local midnight and steps across month and year ends', () => {
    expect(shopDayStart('2026-12-17').toISOString()).toBe('2026-12-16T21:00:00.000Z');
    expect(nextDate('2026-02-28')).toBe('2026-03-01');
    expect(nextDate('2026-12-31')).toBe('2027-01-01');
  });
});

describe('isCalendarDate', () => {
  it('passes days that exist and refuses the ones that do not', () => {
    for (const date of ['2026-12-19', '2028-02-29', '2026-01-31']) expect(isCalendarDate(date)).toBe(true);
    for (const date of ['2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '2026-00-10', '2026-12-00']) {
      expect(isCalendarDate(date)).toBe(false);
    }
  });
});
