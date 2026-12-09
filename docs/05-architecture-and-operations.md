# Helio ServiceDesk — architecture and operations

Helio ServiceDesk (fictional vendor *Heliotrope Labs*; fictional customer *Example Corp*) is an independent application. It reproduces the business workflows the 39 CX test cases exercise. No code, assets, data or credentials from the reference product are used. Only the DOM *structure* needed by the existing locators is reproduced, with Helio's own styling.

## 1. Components

| Component | Path | Technology | Purpose |
|---|---|---|---|
| Server | `app/server/src/server.js` | Node 24, Express 4, multer | Serves the agent portal and REST API on port 4100, and the end-user portal on port 4200. Binds to 127.0.0.1 only. |
| Domain engine | `app/server/src/engine.js` | plain JS | Ticket and task life cycle, approvals, SLA clocks, child tickets, history, validation. |
| Database | `app/server/src/db.js` → `app/server/data/helio.db` | SQLite via built-in `node:sqlite` (WAL) | Users, teams, categories, catalog items, tickets, tasks, approvals, notes, attachments, watchers, history, SLA, sessions. |
| Seed and reset | `seed-data.js`, `seed.js`, `reset.js` | plain JS | Fictional, deterministic seed data. A reset rebuilds the database and clears uploads. |
| Agent portal | `app/public/agent/` | dependency-free JS single-page app | Login, create ticket, ticket detail (9 side tabs and activity), My Approvals, global search. |
| End-user portal | `app/public/eup/` | dependency-free JS single-page app | Login, service catalog, item page with FAQ and form, watchers, ticket view with approve/reject, search. |
| Shared UI kit | `app/public/shared/ui.js`, `fields.js`, `style.css` | plain JS/CSS | Builds Material-style DOM (mat-form-field, mat-option, dialogs, paginator, editors) and catalog forms with fixed field slots. |
| Replayer | `tools/replayer/` | Playwright-core 1.58 with the cached Chromium | Executes the exported CX definitions unchanged (after substitution) against localhost. Produces the verification and locator reports. |

Both portals share one process and one database, so an action taken in one portal is visible in the other immediately. That is how the agent-to-end-user test cases work.

### Request flow
Browser → static single-page app → `/api/*` JSON endpoints (cookie session) → engine → SQLite.
External/API clients → `/secure/oauth/token` (refresh token → bearer) → `/secure/api/service_requests…`.
Cookie-based internal endpoints (`/request/create_request`, `/task/...`) mirror the paths used by the CX API steps. The paths are kept identical so the steps run unedited.

### Status model (summary; full model in `02-functional-specification.md` §5)
Created → *Pending Approval / Pending Approval* (if the item has approval steps) → each step Approved → *Open / Assigned* (SLA clocks start, automatic tasks created).
Any rejection → *Closed / Rejected*.
Task changes drive the ticket:
- All tasks closed → *Closed / Closed*.
- Awaiting User → *On Hold / Awaiting User*. A new response then → *Open / User Responded*.

## 2. Security
- Listens on 127.0.0.1 only. No connection to any external host. The replayer aborts any non-localhost request.
- `app/.env` is generated on first start with test-only values: the sign-in `admin` / `admin@123` you asked for, plus a random `HELIO_API_REFRESH_TOKEN` and `HELIO_SESSION_SECRET`. It has mode 600 and is not committed anywhere.
- No reference credentials are reused. Redacted values in the exported steps are replaced at run time from `app/.env`. Reference `Authorization: Basic …`, `clientId` and `serviceAccount` headers are dropped.
- Passwords are scrypt-hashed. Sessions use random tokens with HttpOnly cookies. Refresh-token checks are timing-safe.
- Rich text is sanitised on output. Only local `/files/` and `data:image` images are allowed.
- `POST /__admin/reset` answers only to loopback clients. Set `HELIO_ENABLE_RESET=0` to disable it.

## 3. Operating instructions (macOS, this machine)

Prerequisite: Node 24 or newer.

Install once:
```bash
cd app && npm install
```

Start both portals (they run in the foreground; stop with Ctrl-C):
```bash
cd app && npm start
```
- Agent portal: http://localhost:4100/login
- End-user portal: http://localhost:4200/internal-login
- Sign in with user name `admin` and password `admin@123` (set by `HELIO_ADMIN_LOGIN` and `HELIO_SEED_PASSWORD` in `app/.env`; change them there and run `npm run reset`). The `admin` account is the main persona used by the test cases (user 416875). Other seed users sign in with their e-mail address and the same password.
- No URL contains the reference product's name.

Start in the background, then stop:
```bash
cd app && nohup npm start > server.log 2>&1 &
```
```bash
pkill -f server/src/server.js
```

Restart: stop, then start again.

Reset the data to the seed state (works while the server is stopped or running):
```bash
cd app && npm run reset
```
```bash
curl -X POST http://localhost:4100/__admin/reset
```

Health check:
```bash
curl http://localhost:4100/healthz
```

## 4. Running the verification
```bash
cd tools/replayer && npm install && python3 -I normalize.py ../../reference/raw cases.json
```
```bash
cd tools/replayer && node runner.mjs
```
```bash
cd tools/replayer && python3 -I report.py ../..
```
- `node runner.mjs 402 1641` runs selected cases only. Their results are written to `verification/*-partial.*`.
- `--headed` shows the browser.
- Each case runs in a new browser context after a database reset, with its prerequisite chain first. This makes runs isolated and repeatable.

## 5. Using it from Arcus
- `arcus/substitutions.json` lists every URL and text replacement (fictional people, domain and vendor names) to apply to the CX steps, test data and locators.
- Element locators need no change other than these substitutions.
- Arcus needs a runner that can reach this Mac's `localhost` (for example, a local agent). Deployment inside Arcus was not assumed or attempted.

## 6. Intentional defects and demo data
- **Intentional defects.** Helio reproduces the 25 failures of CX run 52872 with 14 intentional defects (HD-01 to HD-14), so the same cases fail at the same step. Set `HELIO_CX_DEFECTS` in `app/.env` to `on` (default), `off`, or a comma list such as `HD-01,HD-09`. Restart the server after changing it. `GET http://localhost:4100/__admin/defects` lists the active ones. Details and the case-by-case comparison: `08-defect-register.md`.
- **Demo data.** Every reset creates 10 dummy tickets, BSR8600001 to BSR8600010. They cover pending approval (one waits for the admin's approval in My Approvals), open, on hold, closed and rejected tickets, with tasks, notes and history. They use dummy users only. Set `HELIO_DEMO_DATA=off` in `app/.env` to skip them. Tickets created by the test cases still start at BSR8700001 and tasks at SCTASK738601, so the demo data does not shift any expected IDs.
