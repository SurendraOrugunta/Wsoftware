# Helio ServiceDesk

A small, self-contained IT service desk used as a test target. It has an agent portal (create tickets, tasks, approvals, notes, attachments, history, SLA, child tickets) and an end-user portal (service catalog, request forms, watchers, approve/reject). All people, companies and data in it are fictional.

It also contains **intentional defects** (HD-01 to HD-14) so that a known set of test cases fails in a predictable way. They can be switched off.

## Run it locally

Requires Node 24 or newer.

```bash
cd app && npm install
```

```bash
cd app && npm start
```

- Agent portal: http://localhost:4100/login
- End-user portal: http://localhost:4200/internal-login
- The first start creates `app/.env` with test-only values (see `app/.env.example`). Sign in with `HELIO_ADMIN_LOGIN` / `HELIO_SEED_PASSWORD` from that file.

Reset the data to the seed state, including 10 demo tickets:

```bash
cd app && npm run reset
```

## Settings (`app/.env`)

| Key | Meaning |
|---|---|
| `HELIO_ADMIN_LOGIN`, `HELIO_SEED_PASSWORD` | Sign-in for the admin user. Seed users share the password. |
| `HELIO_API_REFRESH_TOKEN`, `HELIO_SESSION_SECRET` | Random secrets for the REST API and sessions. |
| `HELIO_CX_DEFECTS` | `on` (default), `off`, or a list such as `HD-01,HD-09`. `GET /__admin/defects` shows the active ones. |
| `HELIO_DEMO_DATA` | `on` (default) creates demo tickets BSR8600001 to BSR8600010 on every reset. |
| `HELIO_ENABLE_RESET` | `0` disables `POST /__admin/reset` (loopback-only by default). |

## Layout

- `app/server/src`: Express server, business rules (`engine.js`), SQLite schema (`db.js`), seed and demo data, intentional defects (`defects.js`).
- `app/public`: the two single-page front ends and the shared UI kit.
- `tools/replayer`: Playwright-based runner used for local verification.
- `docs`: decisions and plan, architecture and operations.

## Deploy on Netlify

The repository is ready for Netlify (`netlify.toml`). Pages are served as static files; every API route runs in one Netlify Function (`app/netlify/functions/helio.mjs`). The database is an in-memory SQLite (sql.js) saved to Netlify Blobs after each change, and uploaded files are stored in Blobs too.

1. In Netlify: **Add new project > Import an existing project > GitHub**, pick this repository. The build settings come from `netlify.toml`; leave them as they are.
2. Before the first deploy, add these under **Project configuration > Environment variables**:

| Variable | Value |
|---|---|
| `HELIO_SEED_PASSWORD` | Admin password (and the password of every seed user). Use a strong one. |
| `HELIO_API_REFRESH_TOKEN` | A long random value, used by API test steps to get a bearer token. |
| `HELIO_RESET_KEY` | A long random value (16+ characters). Send it as header `X-Helio-Reset-Key` with `POST /__admin/reset`. |
| `HELIO_ADMIN_LOGIN` | Optional, default `admin`. |
| `HELIO_CX_DEFECTS`, `HELIO_DEMO_DATA` | Optional, default `on`. |

3. Deploy. Agent portal: `https://<your-site>.netlify.app/login`. End-user portal: `https://<your-site>.netlify.app/internal-login`.
4. The first request creates the database with the seed and demo data. To start over, call the reset endpoint:

```bash
curl -X POST -H "X-Helio-Reset-Key: <your key>" https://<your-site>.netlify.app/__admin/reset
```

Changing `HELIO_SEED_PASSWORD` later only applies after a reset.

Try the Netlify setup on your machine first (same pages, redirects and function code, with Blobs kept in memory):

```bash
cd app && npm run netlify:local
```

Limits of the hosted version: each change rewrites the whole database blob (fine for test traffic, not for heavy use), and the first request after an idle period is slower while the function starts.
