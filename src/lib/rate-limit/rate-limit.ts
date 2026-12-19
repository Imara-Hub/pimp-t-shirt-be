import { model, Schema } from 'mongoose';

interface RateWindowRecord {
  /** The limiter's name and the key, e.g. `failed-logins:10.0.0.7`. */
  _id: string;
  count: number;
  resetAt: Date;
}

const rateWindowSchema = new Schema<RateWindowRecord>(
  { _id: { type: String, required: true }, count: { type: Number, required: true }, resetAt: { type: Date, required: true } },
  { collection: 'rate_limits', versionKey: false },
);
// MongoDB deletes a window once it has ended (its sweep runs about once a minute; ended windows are ignored anyway).
rateWindowSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

const RateWindowModel = model<RateWindowRecord>('RateWindow', rateWindowSchema);

/**
 * Counts events per key (e.g. a client address) in fixed windows, kept in MongoDB: the counts outlive a restart and
 * every server process shares them.
 */
export class RateLimiter {
  private readonly name: string;
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(name: string, limit: number, windowMs: number) {
    this.name = name;
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** True when the key has already used up its events for this window. */
  async isBlocked(key: string, now = new Date()): Promise<boolean> {
    const window = await RateWindowModel.findOne({ _id: this.id(key), resetAt: { $gt: now } }).lean();
    return (window?.count ?? 0) >= this.limit;
  }

  /** Records one event for the key, in one atomic write: a new window starts once the last one has ended. */
  async record(key: string, now = new Date()): Promise<void> {
    const live = { $gt: ['$resetAt', now] };
    await RateWindowModel.updateOne(
      { _id: this.id(key) },
      [
        {
          $set: {
            count: { $cond: [live, { $add: ['$count', 1] }, 1] },
            resetAt: { $cond: [live, '$resetAt', new Date(now.getTime() + this.windowMs)] },
          },
        },
      ],
      { upsert: true, updatePipeline: true },
    );
  }

  private id(key: string): string {
    return `${this.name}:${key}`;
  }
}
