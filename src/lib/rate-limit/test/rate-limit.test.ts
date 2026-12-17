import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../rate-limit.ts';

describe('RateLimiter', () => {
  it('allows the limit per key and window, then refuses until the window ends', () => {
    const limiter = new RateLimiter(3, 60_000);
    const start = 1_000_000;
    expect([1, 2, 3, 4].map(() => limiter.take('a', start))).toEqual([true, true, true, false]);
    expect(limiter.take('b', start + 1)).toBe(true);
    expect(limiter.take('a', start + 59_999)).toBe(false);
    expect(limiter.take('a', start + 60_000)).toBe(true);
  });
});
