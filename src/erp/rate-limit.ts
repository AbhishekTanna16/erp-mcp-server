import { ErpError } from './errors.js';

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  /** Longest a call may wait for a free slot before it fails with a clear message. */
  maxWaitMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Sliding-window limiter, so Claude can never flood the ERP. */
export class RateLimiter {
  private readonly stamps: number[] = [];
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: RateLimitOptions) {
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? realSleep;
  }

  async acquire(): Promise<void> {
    const started = this.now();
    for (;;) {
      const t = this.now();
      while (this.stamps.length > 0 && this.stamps[0]! <= t - this.opts.windowMs) this.stamps.shift();
      if (this.stamps.length < this.opts.limit) {
        this.stamps.push(t);
        return;
      }
      const wait = this.stamps[0]! + this.opts.windowMs - t;
      if (t - started + wait > this.opts.maxWaitMs) {
        throw new ErpError(
          `Too many requests: this server allows ${this.opts.limit} ERP calls per ${Math.round(this.opts.windowMs / 1000)} s. ` +
          `Try again in about ${Math.ceil(wait / 1000)} s, or narrow the request.`,
          429,
        );
      }
      await this.sleep(wait);
    }
  }
}
