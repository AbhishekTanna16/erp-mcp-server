export interface AppConfig {
  /** Token Claude sends as "Authorization: Bearer <token>". */
  accessToken: string;
  /** Base URL of the ERP's REST API, without a trailing slash. */
  erpBaseUrl: string;
  /** Read-only API key for the ERP. Kept out of every log line and tool output. */
  erpApiKey: string;
  erpTimeoutMs: number;
  /** Most ERP calls this server makes per minute. */
  rateLimitPerMinute: number;
  /** Optional CIDR allow list for callers. Empty means any caller with a valid token. */
  allowedIps: string[];
  /** Header that carries the real client IP behind a proxy, e.g. x-forwarded-for. */
  clientIpHeader: string | undefined;
  /** "stdout", "memory" or a file path for the JSON-lines audit log. */
  auditLog: string;
}

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): AppConfig {
  const accessToken = env.MCP_ACCESS_TOKEN ?? '';
  if (!accessToken) throw new Error('MCP_ACCESS_TOKEN is not set. Generate one with: npm run token:new');
  if (Buffer.byteLength(accessToken) < 32) throw new Error('MCP_ACCESS_TOKEN must be at least 32 bytes long.');

  const erpApiKey = env.ERP_API_KEY ?? '';
  if (!erpApiKey) throw new Error('ERP_API_KEY is not set.');
  if (erpApiKey === accessToken) throw new Error('MCP_ACCESS_TOKEN must differ from ERP_API_KEY.');

  const erpBaseUrl = (env.ERP_BASE_URL ?? '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(erpBaseUrl)) throw new Error('ERP_BASE_URL must be an http(s) URL.');

  return {
    accessToken,
    erpBaseUrl,
    erpApiKey,
    erpTimeoutMs: Number(env.ERP_TIMEOUT_MS ?? 10_000),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE ?? 120),
    allowedIps: (env.ALLOWED_IPS ?? '').split(',').map(s => s.trim()).filter(Boolean),
    clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase() || undefined,
    auditLog: env.AUDIT_LOG ?? 'stdout',
  };
}
