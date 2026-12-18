import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../rate-limit.ts';

describe('RateLimiter', () => {
  it('blocks a key once it has the limit of events in its window, until the window ends', () => {
    const limiter = new RateLimiter(3, 60_000);
    const start = 1_000_000;
    for (let i = 0; i < 2; i += 1) limiter.record('a', start);
    expect(limiter.isBlocked('a', start)).toBe(false);
    limiter.record('a', start);
    expect(limiter.isBlocked('a', start + 59_999)).toBe(true);
    expect(limiter.isBlocked('b', start)).toBe(false);
    expect(limiter.isBlocked('a', start + 60_000)).toBe(false);
  });
});
