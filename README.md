# Graph-Based Data Modeling and Query System (Order-to-Cash)

A Next.js 14+ TypeScript full-stack app for graph modeling of business datasets with LLM-natural-language query capabilities.

## Architecture

- **Frontend**: app router (`/app/page.tsx`) with React ForceGraph2D visualization and chat interface.
- **Backend**: serverless-friendly API routes in `/app/api`:
  - `GET /api/graph` returns full graph nodes/edges in JSON.
  - `POST /api/query` accepts `{question}` and responds with translated SQL/graph results.
- **Data**: SQLite (file `data/otc.db` created at startup) using `better-sqlite3`.
- **Graph model**: Entities as nodes, edges as relationships (orders→customer, order_items→product, payment→invoice, etc.) in `lib/graph.ts`.
- **LLM integration**: in `lib/llm.ts` with API key by `OPENROUTER_API_KEY` or `HUGGINGFACE_API_KEY`.

## Database schema

Tables:
- `customers`, `addresses`, `products`, `orders`, `order_items`, `deliveries`, `invoices`, `payments`.
- Sample seeded data inserted on first run.

## LLM prompt template

LLM receives:
- instruction to convert natural question into `JSON` with `type`, `result`, `highlight_ids`.
- context includes table names and graph nodes.

Example output expected:

```json
{
  "type": "sql",
  "result": "SELECT * FROM orders WHERE status = 'DELIVERED';",
  "highlight_ids": ["order:2"]
}
```

Graph traversal example:

```json
{
  "type": "graph",
  "result": "node_ids=order:1",
  "highlight_ids": ["customer:1", "product:2"]
}
```

## Guardrails

- Deny unsafe unrelated text using keyword blacklist: `porn`, `sex`, `drugs`, `violence`, `kill`, etc.
- Deny too-short queries.
- If LLM output cannot be parsed or does not match expected JSON, rejects with explanation.

## Query flow

1. `POST /api/query` receives question.
2. `translateNaturalLanguage(question)` calls OpenRouter or HuggingFace.
3. response parsed to determine `kind`: `sql` or `graph`.
4. if `sql`: run query against SQLite and return rows.
5. if `graph`: traverse nodes via `queryGraphById` or return all graph.

## UI features

- 2-panel layout for graph and chat.
- `react-force-graph-2d` visualizes nodes and links.
- node hover label display and highlight by query results.
- click toggles node highlight.

## Vercel readiness

- API routes are in `/app/api` and are serverless-friendly.
- Frontend is static-first in Next.js app router.
- SQLite is persisted in `data/otc.db` and can be replaced by PostgreSQL by updating `lib/db.ts`.

## Setup

1. Copy `.env.example` to `.env` and configure key.
2. `npm install`
3. `npm run seed-db` (optional, runs `lib/db.ts` initializer).
4. `npm run dev`
5. visit `http://localhost:3000`.

## Deploy

1. Push to GitHub.
2. Link repository in Vercel.
3. Set env secret `OPENROUTER_API_KEY` or `HUGGINGFACE_API_KEY` in Vercel settings.
4. Deploy.

## PostgreSQL support

- Replace `lib/db.ts` with `pg` client and reuse existing SQL schema logic.
- For serverless on Vercel, use connection pool from `pg` and set `DATABASE_URL`.

## Notes

- This is a starter implementation; you can add richer graph query DSL and better natural-language parsing.
- For production, add input sanitization for SQL injection and use parameterized queries.
