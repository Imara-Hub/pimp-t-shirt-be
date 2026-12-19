import { describe, expect, it } from 'vitest';
import { useTestDb } from '../../../test/db.ts';
import { RateLimiter } from '../rate-limit.ts';

useTestDb();

describe('RateLimiter', () => {
  it('blocks a key once it has the limit of events in its window, until the window ends', async () => {
    const limiter = new RateLimiter('test', 3, 60_000);
    const at = (ms: number) => new Date(1_000_000 + ms);
    for (let i = 0; i < 2; i += 1) await limiter.record('a', at(0));
    expect(await limiter.isBlocked('a', at(0))).toBe(false);
    await limiter.record('a', at(10));
    expect(await limiter.isBlocked('a', at(59_999))).toBe(true);
    expect(await limiter.isBlocked('b', at(0))).toBe(false);
    expect(await limiter.isBlocked('a', at(60_000))).toBe(false);

    // A new window starts from 1 after the old one ended.
    await limiter.record('a', at(60_000));
    expect(await limiter.isBlocked('a', at(60_001))).toBe(false);
  });

  it('keeps each limiter apart, and the counts are shared by every limiter of the same name', async () => {
    const one = new RateLimiter('one', 1, 60_000);
    await one.record('a');
    expect(await one.isBlocked('a')).toBe(true);
    expect(await new RateLimiter('two', 1, 60_000).isBlocked('a')).toBe(false);
    // Another server process: same name, same counts.
    expect(await new RateLimiter('one', 1, 60_000).isBlocked('a')).toBe(true);
  });
});
