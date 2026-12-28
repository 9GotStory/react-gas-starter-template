# Project Agent Guide

This repository is a vendor-agnostic, multi-agent-ready **Base Template** — a lean two-workspace monorepo (ADR-0001) with a React (Vite) + TypeScript + Tailwind CSS v4 + TanStack Query frontend consuming a Google Apps Script (GAS) Web App API (`TypeScript` + `esbuild` + `@google/clasp` v3) backed by Google Sheets, with **zero Optional libraries pre-installed**.

This **Base Template** is **not connected to a live Google Apps Script project or Google Sheet**. Clearly distinguish **Base Template** (offline) verification from **Connected Project** setup and deployment.

Read `CODING_STANDARDS.md`, `GLOSSARY.md`, `docs/adr/`, and `docs/runbooks/deployment-and-operations.md` on demand before making architectural, schema, auth, or deployment changes.

## Repository Map

- `frontend/` — React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + TanStack Query v5 SPA (`src/App.tsx` composes `src/features/<name>/`; shared code in `src/api/`, `src/lib/`), plus dev-only offline mock middleware (`frontend/dev/mockGasMiddleware.ts`).
- `backend/` — TypeScript GAS Web App (`src/main.ts` entrypoints and action whitelist, `src/features/<name>/`, shared code in `src/shared/`, bundled to `dist/` and deployed via `@google/clasp` v3).
- `tests/` — Shared plain `Item` fixtures (`tests/fixtures/items.ts`), cross-workspace API contract tests (`tests/contract/`), and offline Playwright E2E + Axe tests (`tests/e2e/`).
- `scripts/` — Guarded Staging/Production GAS deployment script (`scripts/gas-deploy.mjs`), the Feature Module ESLint rule (`scripts/eslint-feature-boundaries.mjs`), and their offline tests.
- `CLAUDE.md` — Single-line cross-platform Claude Code import adapter (`@AGENTS.md`).
- `docs/adr/` — Architecture Decision Records (`0000-template.md`, `0001`–`0010`).
- `docs/agents/` — Repository Matt Pocock agent configuration (`issue-tracker.md`, `triage-labels.md`, `domain.md`).
- `docs/agent-workflow.md` — Read-on-demand proportional execution workflow, impact-driven 3-tier UI overlay, GAS browser verification boundaries, and optional Global Skills bootstrap guide.
- `docs/runbooks/deployment-and-operations.md` — Staging/Production setup, Security Review, releases, hotfixes, rollbacks, and Expand–Contract migrations.
- `.github/` — Offline CI merge gates (`workflows/ci.yml`: `quality` → `e2e`), weekly grouped Dependabot (`dependabot.yml`), and PR/Issue templates.
- `CODING_STANDARDS.md`, `GLOSSARY.md`, `CHANGELOG.md` — Standards, domain vocabulary, and Keep a Changelog history.

## Quick Routing

For task-specific execution flows (New Project, New Feature, UI Redesign, Bug Fix, Refactoring, Maintenance), impact-driven UI Tier 1–3 selection (skip UI tools on non-UI work; require PO Design Approval before new UI surfaces or major redesigns), Graceful Degradation when skills are missing, GAS interactive vs. automated browser verification boundaries, or optional Global Skills bootstrap, read [docs/agent-workflow.md](docs/agent-workflow.md) on demand.

## Hard Guardrails

- **Single instruction source & Claude adapter contract**: `AGENTS.md` is the canonical single source of truth for Project Rules across Claude Code, Codex CLI, and Antigravity; `CLAUDE.md` must remain strictly a single-line cross-platform import (`@AGENTS.md`). Whenever Matt Pocock setup skills (`setup-matt-pocock-skills`) or instruction updates run, they **must update only `AGENTS.md` and never edit `CLAUDE.md`**.
- **Global-First skills & artifacts**: rely on host-level Global Skills; keep the repository free of bundled local skills, project-level hooks, or placeholder `PRODUCT.md` / `DESIGN.md` files in the `Base Template`, and keep `.impeccable/` ignored.
- **Base Template offline boundary & secrets**: never create a GAS project, bind Google Sheets, run `clasp push`/`deploy` (`npm run gas:push*`, `npm run gas:deploy*`), or request Google credentials to verify the `Base Template`. Never read, print, or commit `.env*`, `.clasp*.json`, `.clasprc.json`, Spreadsheet IDs, or API secrets. Never run destructive Sheet operations or `npm run gas:push*` / `npm run gas:deploy*` in a `Connected Project` without explicit user confirmation.
- **Feature Modules (ARCH-5, ADR-0010)**: put every new feature in its own `frontend/src/features/<name>/` and `backend/src/features/<name>/` with its tests, following the `items` example and the steps in `CODING_STANDARDS.md` ("Adding a Feature Module"). Use a feature only through its `index.ts`, never import one feature from another or from shared code, and never disable `architecture/feature-boundaries` to make lint pass.
- **Generated directories & workspace boundaries**: do not manually edit `node_modules/`, `dist/`, or `build/`. Keep `frontend/` free of GAS/backend imports and `backend/` runtime code (`src/**/*.ts`, excluding tests) free of DOM, React, or Node.js globals. Keep Optional libraries (`react-router`, Zod, shadcn/ui, etc.) uninstalled until required by an approved spec.

## Verification Gate (Required)

Runtime is pinned to **Node.js 26 Active LTS** (`.nvmrc`) and **npm 12** (`engines` / `packageManager`; Node.js 26 bundles npm 11, so install it once with `npm install -g npm@12`). Run from the repository root:

```bash
npm run verify
```

`npm run verify` runs 100% offline with zero GAS credentials or external network calls:

1. `npm run check` — `typecheck`, `lint`, `format:check`, and `test` (frontend, backend, `test:contract`, `test:tooling`).
2. `npm run build` — production `frontend/dist/` and `backend/dist/` bundles (warns when `VITE_GAS_API_URL` is unset; expected only in the unconnected `Base Template`).
3. `npm run verify:gas-bundle` — offline check of `backend/dist/` files, global `doGet`/`doPost` entrypoints, valid manifest JSON, and size budget.
4. `npm run test:e2e` — `@playwright/test` + `@axe-core/playwright` WCAG 2.2 AA scans against `vite preview` using `page.route()` and `tests/fixtures/items.ts`, built into a dedicated mock-API bundle `frontend/dist-e2e/` so the deployable `frontend/dist/` is never overwritten (first-time browser install: `npx playwright install chromium`; set `PLAYWRIGHT_SKIP_BUILD=1` to reuse a prebuilt `frontend/dist-e2e/`; Axe alone is a minimum gate, not full WCAG 2.2 AA compliance).

Useful targeted commands:

- **Single test:** `npm --workspace=frontend run test -- path/to/file.test.ts` (or `--workspace=backend`, `npm run test:contract`, `npm run test:tooling`)
- **Offline dev mock API:** `npm run dev` serves dev-only `frontend/dev/mockGasMiddleware.ts` (`apply: 'serve'`, never bundled into `frontend/dist/`) at `/api/gas` when `VITE_GAS_API_URL` is unset or `/api/gas`.
- **Interactive browser QA:** use host-level `playwright-cli` against `npm run dev` in the `Base Template`; verify live GAS CORS, HTTP `302` redirect to `script.googleusercontent.com`, and JSON response reading in a real browser **only** in a `Connected Project`.
- **Guarded GAS deployment (`Connected Project` only, ADR-0006):** `npm run gas:push:staging`, `npm run gas:deploy:staging`, `npm run gas:push:prod`, and `npm run gas:deploy:prod` wrap `clasp -P` via `scripts/gas-deploy.mjs` (enforcing build + `verifyGasBundle`, per-environment approval before any manifest `webapp.access` (`GAS_APPROVED_WEBAPP_ACCESS`) or `executionApi.access` (`GAS_APPROVED_EXECUTION_API_ACCESS`) wider than `MYSELF` or any OAuth scope beyond Sheets (`GAS_APPROVED_OAUTH_SCOPES`), distinct `scriptId`/`deploymentId`/`SPREADSHEET_ID`, clean Git tree + SemVer + explicit confirmation + CI auto-deploy block for Production, and immutable `push` → `create-version` → `update-deployment`; supports `-- --dry-run`); `gas:status:staging`/`prod` and `gas:open:staging`/`prod` invoke `clasp -P` directly via `backend`.

## GAS Security, Runtime & Deployment Invariants

- **Frontend API & TanStack Query**: no `useEffect` + `fetch` in `frontend/` — route all calls through `frontend/src/api/gasClient.ts` + TanStack Query hooks (`refetchOnWindowFocus: false`, `staleTime: 5 * 60 * 1000`, at most 1 query retry strictly on transient errors `TIMEOUT`, `NETWORK_ERROR`, `LOCK_TIMEOUT`, HTTP `429`/`5xx`, and `mutations.retry: 0`). Enforce configurable 20s timeout (`TIMEOUT`) distinct from caller cancellation (`ABORTED`), support absolute `https://` and relative URLs only (`CONFIG_INVALID` otherwise), classify HTTP 200 HTML/non-JSON responses as `NON_JSON_RESPONSE`, validate response envelopes as `unknown`, and send GAS `POST` as `text/plain;charset=utf-8` or `application/x-www-form-urlencoded` without unnecessary custom headers (avoid CORS preflight). Read `Item` data through `POST` read actions (`fetchItems` → `listItems`), never `GET`; a `POST` read stays a `useQuery` and keeps the query retry policy (ADR-0009).
- **Fail-closed GAS manifest & auth (ADR-0003)**: keep `backend/appsscript.json` fail-closed (`executeAs: "USER_DEPLOYING"`, `access: "MYSELF"`, explicit least-privilege `oauthScopes`). Never switch a `Connected Project` to `ANYONE_ANONYMOUS` without a pre-deploy Security Review and real backend token verification (signature, `iss`, `aud`, `exp`, tokens sent strictly in `POST` body). Token verification stays Project-Specific with no placeholder auth in the `Base Template`; a `Connected Project` adding an `Authenticated Read` follows the ADR-0009 conventions (top-level `token` body field, verification before opening the Spreadsheet, `UNAUTHENTICATED`/`FORBIDDEN` envelopes, token never in a `queryKey`/URL/`VITE_*`/log, query cache cleared on sign-out or user switch). For transactional writes in a `Connected Project`, enforce server-side `requestId` idempotency inside `LockService` backed by a durable Sheet key (never `CacheService` alone).
- **Sheets I/O, locking & sanitization (ADR-0002, ADR-0009)**: require explicit `SPREADSHEET_ID` from Script Properties (`CONFIG_MISSING` when unset; no `getActiveSpreadsheet()` fallback). Keep `doGet` strictly read-only and limited to `Public Reads` (the no-data `ping`): it never receives credentials and never touches Script Properties or Sheets. Serve `Item` reads and every `Authenticated Read` as lock-free `doPost` read actions, never on both `GET` and `POST`. Use batch Sheets I/O only (`getValues()` / `setValues()`), apply `.setNumberFormat("@")` to all `Item` text columns (`id`, `code`, `name`, `createdAt`) before `.setValues()`, filter blank rows and normalize `Date` cells to ISO-8601 on read, wrap `doPost` write actions + `SpreadsheetApp.flush()` in `LockService.getScriptLock()` (`finally` release), neutralize formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`), emit structured JSON logs without secrets/PII/Spreadsheet IDs with generic `INTERNAL_ERROR` responses, and respect official GAS quotas without premature queueing frameworks.

## Agent skills

### Issue tracker

GitHub Issues via `gh` CLI inferred from the Git remote with mandatory Target Repository verification and explicit `--repo` targeting, plus a Local Markdown offline fallback under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical Matt Pocock triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), with no automatic remote label creation during template bootstrap. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout using root `GLOSSARY.md` and `docs/adr/`, with multi-context expansion documented for larger `Connected Project` repos. See `docs/agents/domain.md`.
