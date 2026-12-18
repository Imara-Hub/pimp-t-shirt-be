/**
 * Counts events per key (e.g. a client address) in fixed windows, in memory. Enough for one server
 * process; a restart forgets the counts, which only ever lets someone in sooner.
 */
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** True when the key has already used up its events for this window. */
  isBlocked(key: string, now = Date.now()): boolean {
    this.forgetExpired(now);
    return (this.windows.get(key)?.count ?? 0) >= this.limit;
  }

  /** Records one event for the key. */
  record(key: string, now = Date.now()): void {
    this.forgetExpired(now);
    const window = this.windows.get(key);
    if (window) window.count += 1;
    else this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
  }

  /** Keeps the map from growing with every address ever seen. */
  private forgetExpired(now: number): void {
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
  }
}
