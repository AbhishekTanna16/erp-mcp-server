import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp(config);
const port = Number(process.env.PORT ?? 8080);

/** Minimal Node adapter: Node request -> web Request -> app.fetch -> Node response. */
createServer(async (req, res) => {
  try {
    const host = req.headers.host ?? `localhost:${port}`;
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Readable.toWeb(req) as unknown as ReadableStream);
    const request = new Request(`http://${host}${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body,
      duplex: 'half',
    } as RequestInit);
    const response = await app.fetch(request, { remoteAddress: req.socket.remoteAddress });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) res.write(chunk);
    }
    res.end();
  } catch (e) {
    console.error('request failed', e instanceof Error ? e.message : e);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal error' }));
  }
}).listen(port, () => {
  console.log(`erp-mcp-server listening on :${port} (IP allow list ${config.allowedIps.length ? 'on' : 'off'})`);
});
