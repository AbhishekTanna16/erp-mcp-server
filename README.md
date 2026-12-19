# erp-mcp-server

A small, secure **remote MCP server** that lets Claude answer questions from your ERP, such as *"Which invoices are overdue?"*, without ever seeing a password or API key.

It is a template: point it at your ERP's REST API, adjust the resource table, deploy the container, and add it to Claude as a custom connector.

[![How erp-mcp-server works: Claude asks, the server checks the token, uses a read-only key Claude never sees, logs the call and answers](docs/erp-mcp-demo.gif)](docs/erp-mcp-demo.mp4)

*How it works, in about a minute. Click the preview for the full video with sound ([docs/erp-mcp-demo.mp4](docs/erp-mcp-demo.mp4), 64 s).*

```
Claude ──(HTTPS + access token)──▶ MCP server ──(HTTPS + read-only key)──▶ your ERP API
                                     │
                                     ├─ checks the token (and, optionally, the caller's IP)
                                     ├─ validates every input
                                     ├─ rate-limits calls to the ERP
                                     ├─ returns compact JSON
                                     └─ writes one audit line per call
```

## Tools

Twelve read-only tools, one list and one get tool per resource:

| Resource  | Tools                             | List filters                              |
|-----------|-----------------------------------|-------------------------------------------|
| Customers | `list_customers`, `get_customer`  | `q`                                       |
| Products  | `list_products`, `get_product`    | `q`                                       |
| Invoices  | `list_invoices`, `get_invoice`    | `status`, `customer_id`, `date_from`, `date_to` |
| Orders    | `list_orders`, `get_order`        | `status`, `customer_id`, `date_from`, `date_to` |
| Payments  | `list_payments`, `get_payment`    | `customer_id`, `date_from`, `date_to`     |
| Suppliers | `list_suppliers`, `get_supplier`  | `q`                                       |

All list tools take `page` and `per_page` (up to 100) and return `{ data, page, per_page, total, has_more }`. Every tool is marked `readOnlyHint`.

To change what is exposed, edit the table in [`src/erp/resources.ts`](src/erp/resources.ts).

## Security

- **Access token.** Claude sends `Authorization: Bearer <token>`. Tokens in the URL are refused. Comparison is constant-time.
- **The ERP key stays on the server.** It is read from the environment and redacted from every output and log line.
- **Read-only by design.** The ERP client only sends `GET`. Use a read-only key on the ERP side too.
- **Optional IP allow list** (`ALLOWED_IPS`), with support for a proxy header.
- **Input validation** with zod: ids, enums, dates and page sizes are checked before the ERP is called.
- **Rate limit** so the ERP is never flooded, plus one retry for timeouts, server errors and `429 Retry-After`.
- **Prompt-injection aware.** Text inside records is returned as data, and the server instructions tell Claude to treat it that way.
- **Audit log.** One JSON line per call: tool, parameters, ERP status, number of calls, rows, duration, outcome.

## Run it locally

```bash
npm ci
npm run mock          # fake ERP on http://localhost:4010/api (prints a demo key)

# in a second terminal
cp .env.example .env  # set MCP_ACCESS_TOKEN (npm run token:new), ERP_BASE_URL=http://localhost:4010/api, ERP_API_KEY=<demo key>
npm run dev           # MCP endpoint on http://localhost:8080/mcp
```

## Tests

```bash
npm test
```

28 tests run the server through a real MCP client against the mock ERP: token checks, IP allow list, configuration checks, secret redaction, every tool's schema and annotations, paging, filters, input validation, compact output, error messages, retries, timeouts, rate limiting and the audit log.

## Deploy

Build the Docker image and run it on any container host (Cloud Run, Fly.io, Render). Set the variables from `.env.example` as secrets, and put the server behind HTTPS.

## Connect it to Claude

Add a custom connector in Claude with the URL `https://<your-host>/mcp` and the access token as the `Authorization` header. For production, OAuth is the recommended way to authenticate connectors; the static token here keeps the template simple.

## License

MIT, see [LICENSE](LICENSE).
