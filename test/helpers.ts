import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { createMockState, mockErpFetch, MOCK_KEY, type MockState } from '../scripts/mock-erp.js';

export const TOKEN = 'test-mcp-access-token-0123456789-abcdefghijklmnop';
export { MOCK_KEY };

export function baseEnv(extra: Record<string, string> = {}): Record<string, string> {
  return {
    MCP_ACCESS_TOKEN: TOKEN,
    ERP_BASE_URL: 'https://erp.example.com/api',
    ERP_API_KEY: MOCK_KEY,
    ERP_TIMEOUT_MS: '200',
    AUDIT_LOG: 'memory',
    ...extra,
  };
}

export function makeApp(env: Record<string, string> = baseEnv(), opts: { rateWindowMs?: number; rateMaxWaitMs?: number } = {}) {
  const state: MockState = createMockState();
  const app = createApp(loadConfig(env), { erpFetch: mockErpFetch(state), sleep: async () => {}, ...opts });
  return { app, state };
}

export function rawRequest(app: ReturnType<typeof makeApp>['app'], opts: { token?: string; ip?: string; path?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  return app.fetch(new Request(`http://mcp.test${opts.path ?? '/mcp'}`, {
    method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  }), { remoteAddress: opts.ip ?? '203.0.113.10' });
}

export async function connect(app: ReturnType<typeof makeApp>['app']) {
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('http://mcp.test/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
    fetch: (input, init) => app.fetch(new Request(input, init), { remoteAddress: '203.0.113.10' }),
  });
  await client.connect(transport);
  return client;
}

export async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as Array<{ type: string; text?: string }>).map(c => c.text ?? '').join('\n');
  return { isError: result.isError === true, text, json: () => JSON.parse(text) };
}
