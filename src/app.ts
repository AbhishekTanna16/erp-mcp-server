import { createHash, timingSafeEqual } from 'node:crypto';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { AppConfig } from './config.js';
import { AuditLog } from './audit.js';
import { ErpClient, type FetchFn } from './erp/client.js';
import { RateLimiter } from './erp/rate-limit.js';
import { ipAllowed } from './ip.js';
import { buildServer } from './tools/register.js';

export interface AppOptions {
  /** Injected in tests: a fake ERP. Production uses the global fetch. */
  erpFetch?: FetchFn;
  rateWindowMs?: number;
  rateMaxWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface RequestInfo {
  /** Socket address, used when no trusted proxy header is configured. */
  remoteAddress?: string;
}

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Builds the whole service as one web-standard fetch handler. */
export function createApp(config: AppConfig, options: AppOptions = {}) {
  const secrets = [config.erpApiKey, config.accessToken];
  const redact = (text: string) => secrets.reduce((t, s) => t.split(s).join('[redacted]'), text);

  const audit = new AuditLog(config.auditLog, redact);
  const limiter = new RateLimiter({
    limit: config.rateLimitPerMinute,
    windowMs: options.rateWindowMs ?? 60_000,
    maxWaitMs: options.rateMaxWaitMs ?? 15_000,
    sleep: options.sleep,
  });
  const client = new ErpClient({
    baseUrl: config.erpBaseUrl,
    apiKey: config.erpApiKey,
    timeoutMs: config.erpTimeoutMs,
    limiter,
    fetchImpl: options.erpFetch,
    sleep: options.sleep,
  });
  const mcp = createMcpHandler(() => buildServer({ client, audit }));
  const tokenDigest = digest(config.accessToken);

  function clientIp(request: Request, info: RequestInfo): string | undefined {
    if (config.clientIpHeader) {
      const header = request.headers.get(config.clientIpHeader);
      if (header) return header.split(',')[0]?.trim();
    }
    return info.remoteAddress;
  }

  function authorized(request: Request): boolean {
    const match = /^Bearer\s+(.+)$/i.exec((request.headers.get('authorization') ?? '').trim());
    // Compare fixed-length digests in constant time.
    return !!match && timingSafeEqual(digest(match[1]!), tokenDigest);
  }

  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  async function fetch(request: Request, info: RequestInfo = {}): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/healthz') return json(200, { status: 'ok' });
    if (url.pathname !== '/mcp') return json(404, { error: 'Not found' });

    if (config.allowedIps.length > 0 && !ipAllowed(clientIp(request, info), config.allowedIps)) {
      return json(403, { error: 'Forbidden' });
    }
    // The access token goes in the Authorization header only, never in the URL.
    for (const name of ['token', 'access_token', 'api_key', 'key']) {
      if (url.searchParams.has(name)) return json(400, { error: 'Send the access token in the Authorization header, not in the URL.' });
    }
    if (!authorized(request)) {
      return json(401, { error: 'Missing or invalid access token.' }, { 'www-authenticate': 'Bearer realm="erp-mcp-server"' });
    }
    return mcp.fetch(request);
  }

  return { fetch, audit, close: () => mcp.close() };
}
