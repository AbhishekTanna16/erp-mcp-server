import { ErpError, toErpError, type CallTrace } from './errors.js';
import type { RateLimiter } from './rate-limit.js';

export type FetchFn = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
export type Query = Record<string, string | number | boolean | undefined>;

export interface ClientOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  limiter: RateLimiter;
  fetchImpl?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
}

export interface Page {
  data: unknown[];
  page: number;
  per_page: number;
  total: number | null;
  has_more: boolean;
}

const realSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Read-only client for the ERP's REST API. It only ever sends GET requests. */
export class ErpClient {
  private readonly fetchImpl: FetchFn;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: ClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? realSleep;
  }

  async get(path: string, query: Query, thing: string, trace: CallTrace): Promise<unknown> {
    return this.request(path, query, thing, trace);
  }

  async list(path: string, query: Query, thing: string, trace: CallTrace): Promise<Page> {
    const body = await this.request(path, query, thing, trace);
    return normalisePage(body, Number(query.page ?? 1), Number(query.per_page ?? 25));
  }

  private async request(path: string, query: Query, thing: string, trace: CallTrace): Promise<unknown> {
    const url = new URL(this.opts.baseUrl + path);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }
    // One retry for timeouts, server errors and rate limits; then a clear message.
    for (let attempt = 0; ; attempt++) {
      await this.opts.limiter.acquire();
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${this.opts.apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(this.opts.timeoutMs),
        });
      } catch (e) {
        trace.calls++; trace.status = 0;
        if (attempt === 0) continue;
        const why = e instanceof Error && e.name === 'TimeoutError' ? `did not answer within ${this.opts.timeoutMs / 1000} s` : 'could not be reached';
        throw new ErpError(`The ERP ${why}. Try again in a few minutes.`, 504);
      }
      trace.calls++; trace.status = response.status;
      if (response.ok) return response.status === 204 ? {} : await response.json();
      if (attempt === 0 && response.status === 429) {
        await this.sleep(retryAfterMs(response.headers.get('Retry-After')));
        continue;
      }
      if (attempt === 0 && response.status >= 500) continue;
      throw toErpError(response.status, thing);
    }
  }
}

function retryAfterMs(header: string | null): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds, 10) * 1000 : 1000;
}

/** Normalises common list shapes: { data, meta: { total, page, per_page } }, { data, total } or a bare array. */
export function normalisePage(body: unknown, page: number, perPage: number): Page {
  if (Array.isArray(body)) {
    return { data: body, page, per_page: perPage, total: null, has_more: body.length === perPage };
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const data = Array.isArray(b.data) ? b.data : [];
  const meta = (b.meta ?? b) as Record<string, unknown>;
  const total = typeof meta.total === 'number' ? meta.total : null;
  const current = typeof meta.page === 'number' ? meta.page : page;
  const size = typeof meta.per_page === 'number' ? meta.per_page : perPage;
  const hasMore = total !== null ? current * size < total : data.length === size;
  return { data, page: current, per_page: size, total, has_more: hasMore };
}
