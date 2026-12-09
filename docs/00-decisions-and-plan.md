# Decisions and build plan

## User decisions (2026-12-09)
1. **People data: fictional.** Every real person in the CX steps is replaced by a fictional person (same "First Last (email)" shape). CX steps / locators that embed names must be edited in Arcus using `arcus/substitutions.json` (single source of truth; the replayer applies the same file).
2. **Elements: exact locators.** The new app reproduces the DOM so the CX element locators (xpath / id / css / link text) resolve. Styling and branding are new. A per-locator conformance report is produced by `tools/replayer`.
3. **Hosting: this Mac (localhost).** Agent portal `http://localhost:4100/login`, end-user portal `http://localhost:4200/internal-login`, REST API `http://localhost:4100` (same paths as CX: `/secure/oauth/token`, `/secure/api/service_requests…`, `/request/create_request`, `/task/…`).

## Branding
- Product: **Helio ServiceDesk** by fictional **Heliotrope Labs**.
- Customer org in seed data: **Example Corp** (replaces the real customer name), supplier **Demo Supplier Ltd**, e-mail domain `example.com`.

## Reference sources (read-only extraction from CX)
- `reference/raw/definitions.json` – step definitions of all 39 TCs + 3 prerequisites + 80 step groups (secrets redacted)
- `reference/raw/tc_*.json` – run 52872 step results (actual results)
- `reference/raw/element_catalog.json` – 497 elements used by enabled steps
- `reference/raw/datadriven.json`, `testdata_profiles_used.json`, `testdata_profile_63.json`, `api_steps.json`

## Architecture
- Node 24, Express, `node:sqlite` (file DB `server/data/helio.db`), multer for uploads.
- Frontend: dependency-free JS SPA per portal; DOM templates mirror the Angular-Material structure required by the locators (custom tags like `e-root`, `mat-form-field`, `mat-option` are plain HTML elements).
- `tools/replayer`: Playwright-based interpreter of the CX NLP steps (click / enter / verify / wait / store / API) to verify every scenario against the new app, with substitutions applied.

## Verification approach
Each CX test case is replayed step-by-step (step groups expanded, disabled steps skipped, prerequisites run first) against a freshly reset database. Results → `docs/07-verification-results.md`.
