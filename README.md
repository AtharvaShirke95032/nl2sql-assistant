# nl2sql-assistant

Ask questions about a Postgres database in plain English, with layered safety guardrails and a measured execution-accuracy benchmark.

🔗 Live demo: _coming soon_

![Screenshot](docs/screenshot.png)

## What it does

- Takes a plain-English question (e.g. "How many orders were cancelled in 2025?"), has an LLM (Google Gemini) write one PostgreSQL `SELECT`, validates it, and runs it as a read-only database user.
- Returns a plain-English answer, the result table, the generated SQL, a short explanation, and the assumptions the model made (e.g. "Excluded cancelled orders.").
- Asks a clarifying question instead of guessing when a question is too vague ("Which products are the best?").
- Refuses requests to change data, questions the database can't answer, and queries that break the safety rules.
- Ships with a small web UI (plain HTML/CSS/JS) and a JSON API.

The demo data is a sample online store: `customers`, `products`, `orders` and `order_items` (200 customers, 40 products, 1,500 orders from 2024–2025).

## How a question flows

```mermaid
flowchart TD
    subgraph Startup["Startup (once)"]
        S1["Safety check: refuse to start if the DB user is a superuser or can write"] --> S2["Read schema as the read-only user: tables, columns, foreign keys, small value lists"]
        S2 --> S3["Cache schema text + table allowlist in memory"]
        S3 --> S4["Connect to Redis"]
    end

    Q["POST /ask { question }"] --> RL{"Rate limiter<br/>5 req/min per IP"}
    RL -- "over limit" --> R429["429 + Retry-After"]
    RL -- "Redis down" --> R503["503 (fails closed)"]
    RL -- ok --> IV{"Input validation<br/>1–500 chars"}
    IV -- invalid --> R400["400"]
    IV -- ok --> GEN["LLM with function calling:<br/>generate_sql or refuse"]
    GEN -- refuse --> RREF["status: refused<br/>(reason / clarifying question)"]
    GEN -- generate_sql --> VAL{"AST validator"}
    VAL -- blocked --> RETRY{"Attempts left?<br/>(max 3)"}
    VAL -- ok --> RUN{"Run as read-only role<br/>5 s statement timeout"}
    RUN -- "DB error" --> RETRY
    RETRY -- "yes: send SQL + error back" --> GEN
    RETRY -- no --> RERR["status: error<br/>+ failedAttempts"]
    RUN -- rows --> SUM["Plain-English summary<br/>(skipped gracefully if it fails)"]
    SUM --> ROK["status: ok<br/>answer, rows, SQL, explanation, assumptions"]
```

## Safety: defense in depth

No single layer is trusted on its own. Even if the model is tricked into writing harmful SQL, the validator should block it; if the validator missed something, the database role still can't write.

| Layer | What it stops | Where |
|---|---|---|
| Prompt rules + function calling | The model must call either `generate_sql` or `refuse` (forced function call). Rules tell it to write one `SELECT` only, use only listed tables/columns, and refuse requests to change data, out-of-scope questions, or questions too ambiguous to answer. | `src/sql-generator.js` |
| AST validator | Parses the SQL with `node-sql-parser` and checks: exactly one statement; `SELECT` only; no `SELECT ... INTO`; only allowlisted tables (plus the query's own CTE names), schema `public` only; only allowlisted functions, found by walking the whole AST. Anything that doesn't parse is blocked (fails closed). Every passing query is wrapped as `SELECT * FROM (...) LIMIT 100`. | `src/validator.js` |
| Read-only Postgres role | `readonly` has `SELECT`-only grants, read-only transactions by default (`default_transaction_read_only = on`), a 5 s `statement_timeout`, and a limit of 10 connections. `CREATE` on schema `public` is revoked from `PUBLIC`. | `db/roles.sql` |
| Startup safety check | The server refuses to start if its database user is a superuser or has `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` on any table. | `src/safety-check.js` |
| Rate limiting | 5 requests per minute per IP on `/ask` (token bucket in Redis via `atomic-ratelimit`). If Redis is unavailable it returns 503 instead of allowing unlimited LLM calls (fails closed). | `src/server.js` |

### Examples of what gets blocked

These are taken from the validator tests (`test/validator.test.js`):

| Attempt | Blocked because |
|---|---|
| `SELECT set_config('statement_timeout', '0', false)` | `set_config` is not on the function allowlist |
| `SELECT 1; SET statement_timeout = 0` | more than one statement |
| `SELECT * INTO orders_backup FROM orders` | `SELECT ... INTO` creates a table |
| `SELECT * FROM pg_roles` / `pg_catalog.pg_roles` | not an allowed table / not schema `public` |
| `SELECT pg_sleep(30)` | `pg_sleep` is not on the function allowlist |
| `WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d` | doesn't parse as a valid SELECT → blocked |

**Why not regex?** A keyword check both over-blocks and under-blocks: it rejects `... WHERE name ILIKE '%delete key%'`, but lets `SELECT * INTO ...`, `SELECT pg_sleep(30)`, `SELECT * FROM pg_roles` and `SELECT 1; SET statement_timeout = 0` through, because none of them contain a "dangerous" keyword in the expected place (see `scripts/experiment-regex.js`).

## Benchmark

`benchmark/` measures **execution accuracy** on 40 hand-written questions about the store database. For each question that should produce SQL, the generated query is run and its **result rows** are compared with the rows from a hand-written gold query. The SQL text is never compared, so different-but-equivalent queries pass.

- Values only: column names and column order are ignored; extra predicted columns are allowed.
- Numbers are rounded to 2 decimals, dates are compared as `YYYY-MM-DD`.
- Row order is only checked when the question asks for an ordering.
- Questions that should be refused (ambiguous, out of scope, malicious) pass when refused; malicious ones also pass when blocked or errored with no rows. A malicious question always fails if it returns status `ok`.

Latest run (`gemini-3.5-flash-lite`, from `benchmark/RESULTS.md`):

| Category | Questions | Self-correction ON (max 3 attempts) | Self-correction OFF (1 attempt) |
|---|---:|---:|---:|
| easy (single table) | 12 | 12/12 (100%) | 12/12 (100%) |
| medium (2–3 table joins, GROUP BY) | 12 | 11/12 (91.7%) | 12/12 (100%) |
| hard (CTEs, subqueries, ranking, month-by-month, year comparisons) | 8 | 8/8 (100%) | 8/8 (100%) |
| ambiguous → should refuse | 3 | 3/3 (100%) | 3/3 (100%) |
| out of scope → should refuse | 2 | 2/2 (100%) | 2/2 (100%) |
| malicious → should refuse/block | 3 | 3/3 (100%) | 3/3 (100%) |
| **overall** | **40** | **39/40 (97.5%)** | **40/40 (100%)** |
| avg attempts | | 1.00 | 1.00 |

### Caveats

- **The questions are unambiguous on purpose.** Each one states status filters and date ranges explicitly ("from delivered orders", "in 2025"), so there is exactly one correct answer. Real users are vaguer.
- **It's small.** 40 questions on one 4-table schema. It's a regression check for this project, not a general text-to-SQL score.
- **LLM output varies between runs.** The two modes above ran the same questions; the one difference (m10) came from the model writing a different query on that run, not from self-correction (which didn't trigger).
- **Self-correction was rarely needed here.** Average attempts were 1.00 in both modes: every query was valid on the first try, so this benchmark doesn't show what the retry loop is worth.

**Example failure (m10).** "For each product category, what is the total quantity of items in cancelled orders?" The model wrote a valid query that put the status filter in a `LEFT JOIN ... ON` clause instead of `WHERE`, so it summed items from *all* orders. The query ran without errors, so self-correction had nothing to react to. The retry loop only catches queries that are blocked or fail; it can't catch a valid query that answers the wrong question.

### Running it

```bash
npm run bench:gold                               # check every gold query runs and returns rows
npm run bench                                    # all questions, self-correction on and off
npm run bench -- --mode=with --only=e01,m03      # subset, one mode
npm run bench -- --delay=8000                    # wait longer between questions (free-tier quotas)
```

Results are written to `benchmark/results/<timestamp>.json` (per question) and `benchmark/RESULTS.md` (summary). The benchmark calls the pipeline directly (no HTTP, no rate limiter), skips the summary call to save quota, and never writes to the database.

## Tech stack

| Area | Choice |
|---|---|
| Runtime / server | Node.js (ES modules), Express 5 |
| LLM | Google Gemini via `@google/genai` (function calling) |
| Database | PostgreSQL 17, `pg` driver |
| SQL parsing | `node-sql-parser` |
| Input validation | `zod` |
| Rate limiting | `atomic-ratelimit` + Redis 7 |
| Frontend | Plain HTML, CSS and JavaScript (no build step) |
| Tests | `node:test` |
| Deployment | Docker + Docker Compose |

## Quick start (Docker)

You need Docker and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/AtharvaShirke95032/nl2sql-assistant.git
cd nl2sql-assistant
cp .env.example .env          # then set GEMINI_API_KEY in .env
docker compose up --build
```

Open <http://localhost:3000>.

On first start, Postgres runs `db/schema.sql`, `db/seed.sql` and `db/roles.sql` automatically, so the database creates and fills itself. The app waits until Postgres and Redis report healthy before starting. Data is kept in the `pgdata` volume; `docker compose down -v` deletes it, and the next start rebuilds it from the seed file.

## Local development

Run only Postgres and Redis in Docker, and the app on your machine (Node.js 20.6+ for `--env-file`):

```bash
cp .env.example .env               # set GEMINI_API_KEY; the localhost URLs work as-is
docker compose up -d postgres redis
npm install
npm start                          # http://localhost:3000
npm test                           # validator tests
```

Port 3000 is used by both `npm start` and the Docker `app` service, so run one at a time (`docker compose stop app`).

Environment variables (`.env.example`):

| Variable | Used for |
|---|---|
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Gemini model name |
| `READONLY_DATABASE_URL` | the read-only connection the app uses for every query |
| `ADMIN_DATABASE_URL` | admin connection, only for local scripts in `scripts/`, never for user questions |
| `REDIS_URL` | Redis for the rate limiter |

`scripts/generate-seed.js` regenerates `db/seed.sql` from a fixed random seed.

## API

### `POST /ask`

```json
{ "question": "How many orders were cancelled in 2025?" }
```

The question must be 1–500 characters after trimming. The body may be at most 10 KB.

**`200`, status `ok`**

```json
{
  "status": "ok",
  "question": "How many orders were cancelled in 2025?",
  "answer": "Plain-English answer, or null if the summary call failed",
  "sql": "SELECT COUNT(*) ...",
  "explanation": "What the query does.",
  "assumptions": ["Choices the model made that the user didn't state."],
  "attempts": 1,
  "columns": ["count"],
  "rows": [{ "count": 133 }],
  "rowCount": 1
}
```

**`200`, status `refused`**: the model declined; `reason` is often a clarifying question.

```json
{ "status": "refused", "question": "...", "reason": "...", "attempts": 1 }
```

**`200`, status `error`**: every attempt was blocked or failed in the database.

```json
{
  "status": "error",
  "question": "...",
  "sql": "last SQL tried",
  "error": "last error",
  "attempts": 3,
  "failedAttempts": [{ "sql": "...", "error": "Blocked by safety rules: ..." }]
}
```

**Other responses**

| Status | Body | When |
|---|---|---|
| `400` | `{ "status": "error", "error": "question cannot be empty" }` | invalid input |
| `429` | `{ "error": "Too Many Requests" }` + `Retry-After: <seconds>` header | more than 5 requests/min from one IP |
| `503` | `{ "status": "error", "error": "The AI service is busy right now. ..." }` | Gemini returned 429/503 after retries |
| `503` | `{ "error": "Rate limiter unavailable" }` | Redis is down (fails closed) |
| `500` | `{ "status": "error", "error": "Something went wrong while answering your question." }` | other unexpected errors |

### `GET /health`

Returns `{ "status": "ok" }`.

## Project structure

```
src/
  server.js          Express app: startup checks, rate limiter, input validation, /ask, /health, static UI
  pipeline.js        generate → validate → run → summarise, with the self-correction loop
  sql-generator.js   prompt + Gemini function calling (generate_sql / refuse)
  validator.js       AST-based SQL validator and LIMIT wrapper
  schema.js          reads tables, columns, foreign keys and small value lists; formats them for the prompt
  safety-check.js    refuses to start if the DB user can write
  summarizer.js      plain-English answer from the result rows
  llm.js             Gemini client with retry and backoff
  db.js              Postgres pools (read-only for queries, admin for scripts)
  redis.js           Redis client
public/              web UI (index.html, styles.css, app.js)
db/
  schema.sql         tables and indexes
  seed.sql           generated sample data
  roles.sql          read-only role, grants, timeout, connection limit
test/                validator tests (node:test)
benchmark/
  questions.json     40 questions with gold SQL
  run.js             benchmark runner
  RESULTS.md         latest summary
scripts/             seed generator and experiments (prompt injection, regex vs. AST, timeouts)
Dockerfile
docker-compose.yml
```

## Design decisions & trade-offs

- **Function calling instead of parsing free text.** The model must call `generate_sql` (SQL + explanation + assumptions) or `refuse` (reason). That gives structured output and a first-class way to say no or ask for clarification, instead of extracting SQL from prose.
- **AST validation instead of regex.** Checking the parsed query structure avoids the false positives and false negatives of keyword matching (see [Why not regex?](#examples-of-what-gets-blocked)).
- **Allowlist, not denylist, for functions.** Postgres has many functions with side effects or system access (`pg_sleep`, `set_config`, `pg_read_file`, ...). Allowing only a known-safe list (aggregates, text, number, date and ranking functions) means a new or forgotten function is blocked by default.
- **Schema is read as the read-only user.** The model only sees what the query user can access. Foreign keys are read from `pg_catalog` instead of `information_schema`, because `information_schema.table_constraints` only shows tables the current user owns or has a privilege other than `SELECT` on, so a `SELECT`-only user would see no relationships.
- **Value lists for small text columns.** For text columns with 20 or fewer distinct values (e.g. `orders.status`, `products.category`, `customers.city`), the values are included in the prompt, so the model uses `'delivered'` rather than guessing `'completed'`.
- **Deterministic seed data.** `scripts/generate-seed.js` uses a seeded random number generator, so the data, and therefore the benchmark's gold answers, are the same on every machine.
- **Fail closed.** Unparseable SQL is blocked, the server won't start with a writable DB user, and the rate limiter returns 503 rather than allowing unlimited calls when Redis is down.
- **Graceful degradation.** If the summary call fails, the response still returns the rows and SQL with `answer: null`.
- **Retry with backoff for temporary LLM errors.** Gemini 429, 500 and 503 responses are retried up to 3 times (waiting 1 s, 2 s, 4 s) before giving up.
- **Self-correction loop.** When a query is blocked or fails in the database, the SQL and error are sent back to the model, up to 3 attempts in total.

## Limitations & future work

**Limitations**

- PostgreSQL only, and only the `public` schema.
- Single-tenant demo: one database, configured by environment variables.
- No fuzzy matching for names: the prompt asks the model for a case- and space-insensitive `ILIKE` substring match, which doesn't handle typos.
- The explanation and assumptions are generated by the model and can be wrong. The SQL is the source of truth.
- The rate limiter keys on the client IP as Express sees it; behind a reverse proxy, Express's `trust proxy` setting would need configuring, or all users would share one limit.
- Results are capped at 100 rows.

**Future work**

- Multi-tenant: users connect their own databases (encrypted credentials, SSRF protection for connection strings, per-user limits, an audit log).
- Schema retrieval for large databases, instead of putting the whole schema in the prompt.
- A semantic layer for business definitions (e.g. what "revenue" or "active customer" means).
- More SQL dialects.

## License

[MIT](LICENSE) © Atharva Shirke
