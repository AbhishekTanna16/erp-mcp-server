import { describe, expect, it } from 'vitest';
import { baseEnv, MOCK_KEY, TOKEN, call, connect, makeApp, rawRequest } from './helpers.js';
import { loadConfig } from '../src/config.js';

describe('endpoint protection', () => {
  it('answers the health check without a token', async () => {
    const { app } = makeApp();
    const res = await app.fetch(new Request('http://mcp.test/healthz'));
    expect(res.status).toBe(200);
  });

  it('answers 401 without a token', async () => {
    const { app } = makeApp();
    expect((await rawRequest(app)).status).toBe(401);
  });

  it('answers 401 with a wrong token and says how to authenticate', async () => {
    const { app } = makeApp();
    const res = await rawRequest(app, { token: 'x'.repeat(48) });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toMatch(/^Bearer/);
  });

  it('lets a caller with the right token through', async () => {
    const { app } = makeApp();
    expect((await rawRequest(app, { token: TOKEN })).status).toBe(200);
  });

  it('refuses a token sent in the URL', async () => {
    const { app } = makeApp();
    expect((await rawRequest(app, { token: TOKEN, path: `/mcp?access_token=${TOKEN}` })).status).toBe(400);
  });

  it('has the IP allow list off by default', async () => {
    const { app } = makeApp();
    expect((await rawRequest(app, { token: TOKEN, ip: '198.51.100.99' })).status).toBe(200);
  });

  it('blocks callers outside the allow list when one is set', async () => {
    const { app } = makeApp(baseEnv({ ALLOWED_IPS: '203.0.113.0/24' }));
    expect((await rawRequest(app, { token: TOKEN, ip: '198.51.100.99' })).status).toBe(403);
    expect((await rawRequest(app, { token: TOKEN, ip: '203.0.113.77' })).status).toBe(200);
  });

  it('reads the caller IP from the proxy header when configured', async () => {
    const { app } = makeApp(baseEnv({ ALLOWED_IPS: '203.0.113.0/24', CLIENT_IP_HEADER: 'X-Forwarded-For' }));
    const res = await rawRequest(app, { token: TOKEN, ip: '10.0.0.1', headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' } });
    expect(res.status).toBe(200);
  });
});

describe('safe configuration', () => {
  it('refuses a short access token', () => {
    expect(() => loadConfig(baseEnv({ MCP_ACCESS_TOKEN: 'short' }))).toThrow(/32 bytes/);
  });

  it('refuses an access token equal to the ERP key', () => {
    expect(() => loadConfig(baseEnv({ MCP_ACCESS_TOKEN: MOCK_KEY }))).toThrow(/differ/);
  });

  it('never shows the ERP key or the access token in tool output, errors or the audit log', async () => {
    const { app } = makeApp();
    const client = await connect(app);
    const outputs = [
      (await call(client, 'list_customers')).text,
      (await call(client, 'get_invoice', { id: 'inv_999' })).text,
    ];
    const log = JSON.stringify(app.audit.entries);
    for (const text of [...outputs, log]) {
      expect(text).not.toContain(MOCK_KEY);
      expect(text).not.toContain(TOKEN);
    }
  });
});
