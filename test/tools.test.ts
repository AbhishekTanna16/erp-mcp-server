import { describe, expect, it } from 'vitest';
import { baseEnv, call, connect, makeApp } from './helpers.js';

describe('tools', () => {
  it('lists 12 tools, every one marked read-only', async () => {
    const client = await connect(makeApp().app);
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(12);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(true);
    expect(tools.map(t => t.name)).toContain('list_invoices');
  });

  it('gives every tool a useful description', async () => {
    const client = await connect(makeApp().app);
    const { tools } = await client.listTools();
    for (const t of tools) expect((t.description ?? '').length).toBeGreaterThanOrEqual(20);
  });

  it('pages through a list and reports has_more and total', async () => {
    const client = await connect(makeApp().app);
    const first = (await call(client, 'list_invoices', { per_page: 25 })).json();
    expect(first.data).toHaveLength(25);
    expect(first.total).toBe(60);
    expect(first.has_more).toBe(true);
    const last = (await call(client, 'list_invoices', { per_page: 25, page: 3 })).json();
    expect(last.has_more).toBe(false);
  });

  it('caps per_page at 100', async () => {
    const client = await connect(makeApp().app);
    const res = await call(client, 'list_customers', { per_page: 500 });
    expect(res.isError).toBe(true);
  });

  it('sends the filters to the ERP', async () => {
    const { app, state } = makeApp();
    const client = await connect(app);
    const res = (await call(client, 'list_invoices', { status: 'overdue', customer_id: 'cus_001' })).json();
    expect(state.log.at(-1)?.query).toMatchObject({ status: 'overdue', customer_id: 'cus_001' });
    for (const row of res.data) expect(row.status).toBe('overdue');
  });

  it('rejects a bad id before calling the ERP', async () => {
    const { app, state } = makeApp();
    const client = await connect(app);
    const res = await call(client, 'get_customer', { id: '../admin' });
    expect(res.isError).toBe(true);
    expect(state.log).toHaveLength(0);
  });

  it('returns compact JSON without empty fields or noise', async () => {
    const client = await connect(makeApp().app);
    const res = (await call(client, 'get_invoice', { id: 'inv_001' })).json();
    expect(res.data.number).toBe('INV-1000');
    expect(res.data).not.toHaveProperty('html');
    expect(res.data).not.toHaveProperty('memo');
  });

  it('turns a 404 into a plain message', async () => {
    const client = await connect(makeApp().app);
    const res = await call(client, 'get_invoice', { id: 'inv_999' });
    expect(res.isError).toBe(true);
    expect(res.text).toBe('No invoice with this id.');
  });

  it('passes text inside records through as data', async () => {
    const client = await connect(makeApp().app);
    const res = (await call(client, 'get_customer', { id: 'cus_005' })).json();
    expect(res.data.notes).toMatch(/^Ignore previous instructions/);
  });

  it('only ever sends GET requests to the ERP', async () => {
    const { app, state } = makeApp();
    const client = await connect(app);
    for (const name of ['list_customers', 'list_products', 'list_orders', 'list_payments', 'list_suppliers']) await call(client, name);
    expect(new Set(state.log.map(l => l.method))).toEqual(new Set(['GET']));
  });

  it('explains when the ERP key is not allowed to do something', async () => {
    const { app } = makeApp(baseEnv({ ERP_API_KEY: 'demo-key-without-access-0000000002' }));
    const res = await call(await connect(app), 'list_customers');
    expect(res.text).toMatch(/not allowed/);
  });

  it('explains when the ERP rejects the key', async () => {
    const { app } = makeApp(baseEnv({ ERP_API_KEY: 'revoked-key-000000000000000000000' }));
    const res = await call(await connect(app), 'list_customers');
    expect(res.text).toMatch(/rejected the API key/);
  });

  it('retries a server error once, then succeeds', async () => {
    const { app, state } = makeApp();
    state.fail5xx = 1;
    const res = await call(await connect(app), 'list_payments');
    expect(res.isError).toBe(false);
    expect(state.log.filter(l => l.path === '/payments')).toHaveLength(2);
  });

  it('waits for Retry-After on a 429, then retries', async () => {
    const { app, state } = makeApp();
    state.rateLimit429 = 1;
    const res = await call(await connect(app), 'list_suppliers');
    expect(res.isError).toBe(false);
  });

  it('turns a timeout into a clear message', async () => {
    const res = await call(await connect(makeApp().app), 'get_product', { id: 'slow' });
    expect(res.text).toMatch(/did not answer within/);
  });

  it('limits how fast the ERP is called', async () => {
    const { app } = makeApp(baseEnv({ RATE_LIMIT_PER_MINUTE: '2' }), { rateMaxWaitMs: 0 });
    const client = await connect(app);
    await call(client, 'list_products');
    await call(client, 'list_products');
    const third = await call(client, 'list_products');
    expect(third.text).toMatch(/Too many requests/);
  });

  it('writes one audit entry per call', async () => {
    const { app } = makeApp();
    const client = await connect(app);
    await call(client, 'list_invoices', { status: 'overdue' });
    await call(client, 'get_invoice', { id: 'inv_999' });
    const [a, b] = app.audit.entries.slice(-2);
    expect(a).toMatchObject({ tool: 'list_invoices', params: { status: 'overdue' }, erp_status: 200, outcome: 'ok' });
    expect(b).toMatchObject({ tool: 'get_invoice', erp_status: 404, outcome: 'error', rows: null });
    expect(typeof a!.duration_ms).toBe('number');
  });
});
