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

## Hosting note

The server keeps its data in a local SQLite file and serves two ports. Static hosts with short-lived functions (for example Netlify) cannot run it as is. Either run it on a host that keeps a Node process and a disk, or adapt the backend to that platform's functions and storage.
