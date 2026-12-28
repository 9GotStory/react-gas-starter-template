# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.1.0] - 2026-12-28

### Added

- **Feature Module rules (ADR-0010, `[ARCH-5]`):** each feature keeps its code and tests in `src/features/<name>/` of each workspace. A new ESLint rule, `architecture/feature-boundaries`, rejects imports between features, from shared code into a feature, and past a feature's `index.ts`. `CODING_STANDARDS.md` lists the steps for adding a feature.

### Changed

- **`Item` sample moved into `features/items/`:** `App.tsx`, `gasClient.ts`, and `main.ts` keep only what every feature shares, and `gasClient` gains `postGasAction` for feature API functions. `backend/src/sheetsLogic.ts` and `backend/src/logger.ts` are now in `backend/src/features/items/` and `backend/src/shared/`. The UI, API, and Sheet schema are unchanged, and an existing `Connected Project` does not need to migrate.

## [3.0.0] - 2026-12-26

Major release because an existing `Connected Project` must act before its next deploy. The requests and responses between the frontend and the GAS backend are unchanged, so the two can be updated separately.

1. Replace `npm run gas:push` and `npm run gas:deploy` with their `:staging` or `:prod` variants.
2. If `backend/appsscript.json` lists OAuth scopes beyond Sheets, or opens `executionApi`, record the reviewed values in `GAS_APPROVED_OAUTH_SCOPES` / `GAS_APPROVED_EXECUTION_API_ACCESS` for each environment.
3. If the backend logs its own context fields, add them to `LOG_CONTEXT_KEYS` in `backend/src/logger.ts`.
4. Make sure `VITE_GAS_API_URL` is an `https://` URL or a relative path.

### Added

- **Refused requests are logged:** the backend emits `gas.request.rejected` (`WARN`) for every `INVALID_ACTION`, `INVALID_JSON`, and `VALIDATION_ERROR` answer, with the error code and whitelisted action name only. The Security Review checklist now asks the same of `UNAUTHENTICATED` and `FORBIDDEN`.
- **Security Review checklist:** new items for row-level authorization, CSRF, browser token storage, hosting headers (`Content-Security-Policy`), and read, write, and rate limits. Pagination and rate limiting stay out of the `Base Template` by design.
- **Deploy guard covers the whole manifest (ADR-0003):** `scripts/gas-deploy.mjs` also refuses a manifest without `oauthScopes`, OAuth scopes beyond Sheets, and an `executionApi.access` wider than `MYSELF`, unless the target environment approves them (`GAS_APPROVED_OAUTH_SCOPES`, `GAS_APPROVED_EXECUTION_API_ACCESS`). A `Connected Project` that already uses extra scopes must add that approval before its next push. `verify:gas-bundle` fails on unreadable access levels or scopes.

### Changed

- **HTTPS-only API URL:** `gasClient` refuses a URL that is neither `https://` nor a relative path with the new client error code `CONFIG_INVALID`, before sending anything.
- **Allowlisted log fields:** `backend/src/logger.ts` writes only `handler`, `action`, `phase`, `errorCode`, `errorName`, and `rowCount` instead of filtering sensitive-looking key names, and context can no longer overwrite `severity`, `timestamp`, or `event`. A `Connected Project` that logs other fields must add them to `LOG_CONTEXT_KEYS`.
- **GitHub Actions pinned to commit SHAs:** CI runs the same action versions as before, but a moved tag can no longer change what it executes. Dependabot keeps updating them.
- **Quieter installs and builds:** `package.json` records the `esbuild` and `fsevents` install scripts as denied (`allowScripts`), so npm 12 no longer lists them after every install. The Vite and Vitest configs are now compatible with the `native` config loader that Vite plans to make its default (`"type": "module"` at the root and explicit `.ts` extensions in config imports), which removes its warning.

### Removed

- **Unguarded `gas:push` and `gas:deploy`:** these single-environment scripts called `clasp` directly and could publish a public Web App without the ADR-0003 approval. Use `gas:push:staging` / `gas:deploy:staging` instead.

## [2.0.1] - 2026-12-23

Development tooling only: the frontend and GAS backend behave as in 2.0.0. After updating, run `npm install -g npm@12` once, then `npm ci`.

### Changed

- **npm 12 (ADR-0005):** the pinned npm moves from 11 to 12 (`engines`, `packageManager`, CI, and docs). Node.js 26 still bundles npm 11, so run `npm install -g npm@12` once before `npm ci`; CI installs the exact version named in `packageManager`. No dependency version changes.

### Fixed

- **`@google/clasp` transitive advisories (development only):** a root `overrides` entry replaces the exactly pinned `gaxios@7.1.3` copies with `^7.3.1`, which no longer depends on `rimraf`, so the vulnerable `glob` 10.x and `minimatch` 9.x copies leave the lockfile. The override applies only to requests that accept 7.1.3, so a dependency asking for `gaxios` 8 is not held back. Also refreshed the locked `hono` to 4.13.28 (GHSA-fchq-xxfc-3c5m). A second override gives `@google/clasp` `zod` 4 instead of the vulnerable 3.x (GHSA-mrhx-c7xc-m3w5, #37); it uses `zod` only for its MCP server tool schemas, which list and validate the same tools under both versions. `npm audit` now reports 0 vulnerabilities. Drop each override once `@google/clasp` no longer requests the affected version.

## [2.0.0] - 2026-12-22

Major release because of one breaking API change: `Item` data is now read through a `POST` action instead of `GET` (ADR-0009). A `Connected Project` must deploy the new backend and the new frontend together; an older frontend calling `GET ?action=listItems` against the new backend receives `INVALID_ACTION`.

### Added

- **Authenticated Read Transport (ADR-0009):** Added `docs/adr/0009-authenticated-reads-via-post-actions.md`, the lock-free `doPost` read action `listItems`, the credential-free `doGet` `Public Read` `ping` (no Script Properties or Sheet access) with its `pingGas` client, the `Authenticated Read` / `Public Read` glossary terms, and Security Review checklist items for token position, verification order, `UNAUTHENTICATED` / `FORBIDDEN` envelopes, and frontend token hygiene. Token verification itself remains Project-Specific (ADR-0003).
- **Web App Access Approval Guard (ADR-0003):** `scripts/gas-deploy.mjs` now refuses to push or deploy (including `--dry-run`) a built manifest whose `webapp.access` is wider than the fail-closed `MYSELF` default unless the target environment's gitignored `backend/.env.staging` / `backend/.env.prod` records that exact reviewed level as `GAS_APPROVED_WEBAPP_ACCESS` (documented in `backend/.env.example`); a Staging approval never covers Production. `verifyGasBundle` reports the manifest level as `webappAccess`, and `npm run verify:gas-bundle` prints it as `access=<level>`.
- **Missing `VITE_GAS_API_URL` Build Warning:** Added the build-only Vite plugin `frontend/dev/missingApiUrlWarning.ts`, which warns when a production frontend bundle is built without `VITE_GAS_API_URL` (the build still succeeds so the unconnected `Base Template` keeps passing the offline `Verification Gate`).
- **Global-First Multi-Agent & Frontend Design Baseline (ADR-0008):** Added `docs/adr/0008-global-first-multi-agent-and-frontend-design-baseline.md` superseding `ADR-0007`, and added the read-on-demand execution playbook `docs/agent-workflow.md` covering the 6-task Proportional Workflow Matrix, decoupled Impact-Driven 3-Tier Frontend Design Overlay (`impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`), mandatory PO Design Approval Gate, GAS browser verification boundaries, Downstream Artifact Policy, Graceful Degradation Contract, and manual opt-in Verified Global Skills Bootstrap Guide.
- **Template Lifecycle Glossary Terms:** Added `Base Template`, `Connected Project`, and `Verification Gate` definitions to `GLOSSARY.md` alongside the preserved starter `Item` sample and Sheet-to-Entity Mapping.
- **`.impeccable/` Ignore Hygiene:** Ignored `.impeccable/` runtime artifacts consistently across `.gitignore`, `.prettierignore`, and ESLint configs (`frontend/eslint.config.js`, `backend/eslint.config.js`, `scripts/eslint.config.mjs`).

### Changed

- **BREAKING — `Item` reads moved from `GET` to `POST` (ADR-0009):** `fetchItems` now sends `POST` `{ "action": "listItems" }` as `text/plain;charset=utf-8`, `doPost` dispatches whitelisted actions (lock-free reads, locked writes), and `GET ?action=listItems` returns `INVALID_ACTION`. The shared mock controller (`tests/fixtures/items.ts`), dev middleware, contract tests, and E2E were moved to the same contract.
- **Canonical SSOT & Matt Pocock Agent Configs:** Refactored `AGENTS.md` into a concise Global-First SSOT preserving all GAS guardrails and adding the `setup-matt-pocock-skills` override rule protecting single-line `CLAUDE.md` (`@AGENTS.md`) plus Quick Routing to `docs/agent-workflow.md`; upgraded `docs/agents/issue-tracker.md` (Target Repository verification, explicit `--repo` targeting, bootstrap safety, `.scratch/` Local Markdown fallback), `docs/agents/domain.md` (single-context default + multi-context expansion), and `docs/agents/triage-labels.md` (Bootstrap & Remote Label Safety).
- **Governance & Documentation Alignment:** Updated `ADR-0007` status to `superseded by ADR-0008` (preserving its body verbatim), removed the retired skill path comment from `docs/adr/0000-template.md`, aligned `CODING_STANDARDS.md`, `.github/workflows/ci.yml` offline check step label, `.github/pull_request_template.md`, and `README.md` with the Global-First baseline and `Connected Project` terminology.

### Removed

- Retired all 15 bundled repository skills under `.agents/skills/` (including `ui-ux-pro-max`), `skills-lock.json`, project-level MCP configuration files (`.mcp.json`, `.codex/config.toml`), legacy multi-agent scripts and tests (`scripts/skills-sync.*`, `scripts/agents-setup.*`, `scripts/agents-check.*`) and their npm scripts (`skills:sync`, `agents:setup`, `agents:check`), obsolete `.claude/skills` ignore entries, and the unused local `@playwright/cli` devDependency (retaining `@playwright/test` and `@axe-core/playwright` intact for core automated E2E and WCAG 2.2 AA scans).

### Fixed

- **E2E No Longer Overwrites the Deployable Frontend Bundle:** `npm run test:e2e` (and therefore `npm run verify`) rebuilt `frontend/dist/` against the mock API path `/api/gas`, silently replacing a bundle built with the real `VITE_GAS_API_URL`. Playwright now builds and previews a dedicated `frontend/dist-e2e/` bundle (`tests/e2e/bundleDir.ts`; ignored by Git, Prettier, and ESLint), the CI `e2e` job downloads the `frontend-dist` artifact into that folder, and `PLAYWRIGHT_SKIP_BUILD=1` now reuses `frontend/dist-e2e/`.
- **Runbook Log Field Names:** Corrected `docs/runbooks/deployment-and-operations.md` Section 10 to the fields and events `backend/src/logger.ts` and `backend/src/main.ts` actually emit (`severity`, `errorCode`, `gas.request.error`, etc. instead of `level`, `code`, `doPost.error`) and replaced the `jsonPayload.*` Logs Explorer filters, which cannot match string-serialized Apps Script `console` output, with severity and text-search filters.
- **Deploy guard environment isolation:** `scripts/gas-deploy.mjs` now strips inline `#` comments and quotes from `.env.staging` / `.env.prod` values and compares `SPREADSHEET_ID` by its bare ID, so the same spreadsheet written with a trailing comment, in quotes, or as a full Google Sheets URL in one environment is still rejected as shared between Staging and Production.
- **Deploy guard on Windows:** the guard starts npm and `@google/clasp` through their JavaScript entrypoints with the current Node binary instead of spawning `npm.cmd` / `npx.cmd`, which Node refuses to run without a shell. A missing clasp installation is reported instead of downloaded. Not exercised on a Windows host.
- **Stale `Item` list after a failed create:** `useCreateItem` now refreshes the list when a create settles, not only when it succeeds, so a row GAS wrote before a client-side `TIMEOUT` appears instead of inviting a duplicate submit.
- **False empty state while offline:** the `Item` list shows a waiting status while its first load is paused without a network connection instead of "No items found.", and keeps already-loaded rows visible next to the error when a later refresh fails.
- **Test coverage of existing guards:** pinned the `doPost` action whitelist (inherited object keys such as `constructor`, non-string actions, and non-object bodies return `INVALID_ACTION` before any Script Properties, Sheet, or lock access) and the deploy sequence stopping at the first failing `clasp` step.
- **Undeclared lint toolchain:** the root `lint` script (for `tests/` and `scripts/`) and the `backend` workspace used `eslint`, `@eslint/js`, `globals`, and `typescript-eslint` without declaring them, so they resolved to whatever npm happened to hoist: an ESLint 9 copy for `backend/` and the root while `frontend/` ran ESLint 10. The root now declares all four and `backend/` declares `eslint`, at the ranges `frontend/` already used, so every lint run uses one ESLint 10 install and dependency updates can no longer break module resolution.
- **`minimatch` advisory (development only):** refreshed the locked `minimatch` 11.x copy to a patched release. The remaining 9.x copy comes from `@google/clasp` through an exact upstream pin (`gaxios@7.1.3` → `rimraf` → `glob`) and has no patched 9.x release; nothing in that chain imports it at runtime.
- **Backend DOM ban is now enforced (`[ARCH-1]`):** `backend/tsconfig.json` limits `lib` to `ES2022` and `backend/eslint.config.js` restricts browser-only globals in GAS runtime sources, so a `document` or `window` reference fails both `typecheck` and `lint` instead of passing silently.
- **Offline mock request body cap:** the shared mock controller (`tests/fixtures/items.ts`) now rejects bodies over 16,384 characters with the backend's `VALIDATION_ERROR`, and a contract test keeps the mock's size limits equal to the backend's.
- **Add Item form feedback:** a failed validation moves focus to the first blank field, an earlier server error no longer reappears after a later validation error is corrected, text typed while a save is in flight is kept, and a successful save is announced to assistive technology through a visually hidden status region.
- **Documentation corrections:** the runbook no longer claims reordered headers cause `SCHEMA_ERROR` (headers are matched by name) and lists the browser-side cause of `CONFIG_MISSING`; `[FE-3]` documents the client-raised `CONFIG_MISSING` and the `GAS_ERROR` fallback; `[SEC-1]` matches the `Public Read`-only `doGet` (ADR-0009); remaining "downstream project" wording uses `Connected Project`; the `Item` glossary entry no longer uses its own avoided word; README setup uses `npm ci` and shows the real `backend/package.json` deploy script paths.
- **Tooling coverage:** the root `vitest.config.ts` is now linted and type-checked, and the stale `.agents/` entry was removed from `.prettierignore`.

## [1.0.0] - 2026-11-28

First production-ready release of the **React + GAS Standard Starter Template** — a lean, security-by-default, offline-verifiable two-workspace monorepo (`frontend/` and `backend/`) with full multi-agent support (**Antigravity**, **Claude Code**, and **OpenAI Codex CLI**) and zero Optional libraries pre-installed.

### Added

- **Architecture Decision Records & Domain Docs:** Added `docs/adr/0001` through `docs/adr/0007`, aligned `docs/adr/0000-template.md` with the 3-criteria ADR format, added starter `Item` domain definitions in `GLOSSARY.md`, and configured GitHub Issues tracker, triage labels, and domain pointers in `docs/agents/`.
- **Frontend API Client & Resilience (ADR-0001):** Added configurable request timeout (`20_000` ms default) with `AbortController` and `AbortSignal` forwarding (`TIMEOUT` vs `ABORTED`), relative and absolute URL support, HTTP 200 HTML/non-JSON detection (`NON_JSON_RESPONSE`), canonical error code classification, and selective TanStack Query retries (max 1 retry on transient query errors only; `mutations.retry: 0`).
- **Backend Concurrency, Integrity & Structured Logging (ADR-0002):** Added strict `SPREADSHEET_ID` Script Properties enforcement (`CONFIG_MISSING`), strictly read-only `doGet` (`[]` on missing sheet/rows, `SCHEMA_ERROR` on invalid headers), `LockService` + `SpreadsheetApp.flush()` + `finally` unlock in `doPost`, strict string/length/payload validation, extended formula injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`), `@` plain-text formatting across all `Item` text columns, blank-row filtering and `Date` → ISO-8601 read normalization, structured JSON Cloud Logging (`backend/src/logger.ts`) redacting secrets/PII/Spreadsheet IDs, generic `INTERNAL_ERROR` responses, and offline GAS entrypoint integration tests with in-memory GAS service doubles (`backend/test/mockGasHarness.ts`).
- **Offline Testing Pyramid & WCAG 2.2 AA Baseline (ADR-0004):** Added cross-workspace API contract tests (`tests/contract/api.contract.test.ts`), dev-only Vite offline mock middleware (`frontend/dev/mockGasMiddleware.ts`) sharing plain `Item` fixtures (`tests/fixtures/items.ts`), automated Playwright E2E + responsive + `@axe-core/playwright` WCAG 2.2 AA suite (`tests/e2e/app.spec.ts`), and accessible starter UI controls (explicit `<label>`s, visible focus styles, `role="status"` / `aria-busy`, `role="alert"`, and in-flight submit disabling).
- **Runtime Pinning, GAS Bundle Guard & Offline CI (ADR-0005):** Pinned Node.js 26 Active LTS and npm 11 across `.nvmrc`, `package.json`, and CI; split `backend/eslint.config.js` between GAS runtime sources and Node.js scripts; added offline GAS bundle verifier (`backend/verify-gas-bundle.mjs`, `npm run verify:gas-bundle`) and unified `npm run verify`; added GitHub Actions offline merge-gate workflow (`.github/workflows/ci.yml`: `quality` → `e2e`), weekly grouped `.github/dependabot.yml`, and PR/Issue templates.
- **Isolated Environments, Deployment Safety Guard & Runbook (ADR-0006):** Added `scripts/gas-deploy.mjs` wrapping `clasp -P` for isolated Staging and Production immutable versioned deployments (`push` → `create-version` → `update-deployment`) with `scriptId`/`deploymentId`/`SPREADSHEET_ID` collision checks, clean Git tree + SemVer + confirmation + CI auto-deploy block for Production, `backend/.env.example`, and `docs/runbooks/deployment-and-operations.md`.
- **Multi-Agent SSOT & Offline Governance (ADR-0007):** Added pinned `skills-lock.json` covering all 15 canonical skills (12 Matt Pocock workflow skills, `ui-ux-pro-max`, Vercel `web-design-guidelines`, and `playwright-cli`), cross-platform `CLAUDE.md` (`@AGENTS.md`), secret-free MCP parity between `.mcp.json` and `.codex/config.toml` plus manual Antigravity guidance, `scripts/skills-sync.mjs`, non-destructive `scripts/agents-setup.mjs`, and offline CI drift checker `scripts/agents-check.mjs` (`npm run agents:check`).

### Changed

- **Fail-Closed GAS Manifest (ADR-0003):** Updated `backend/appsscript.json` default access from `ANYONE_ANONYMOUS` to `MYSELF` with explicit least-privilege `oauthScopes` (`https://www.googleapis.com/auth/spreadsheets`).
- **Consolidated Coding Standards & Documentation:** Updated `CODING_STANDARDS.md` with the finalized Core / Optional (with adoption criteria) / Project-Specific Capability Tiers matrix, `[TEST-3]`, security/idempotency/vulnerability policies (`[SEC-4]`–`[SEC-6]`), and operational/multi-agent governance (`[OPS-1]`–`[OPS-2]`); aligned `AGENTS.md`, `README.md`, `GLOSSARY.md`, ADR template, agent docs, and operational runbook around GitHub Issues and the offline Base Template boundary.
- **Package Versions:** Bumped root and workspace (`frontend`, `backend`) package versions from `0.1.0` to `1.0.0`.

### Removed

- Removed six unused design skills (`banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`) after confirming zero cross-skill dependencies.
- Removed `SpreadsheetApp.getActiveSpreadsheet()` fallback in `backend/src/main.ts` (ADR-0002).
- Replaced POSIX `CLAUDE.md` symlink with a cross-platform plain-text `@AGENTS.md` import file (ADR-0007).

### Security

- Enforced fail-closed GAS Web App defaults (`MYSELF` + explicit `spreadsheets` scope) and documented mandatory pre-deploy Security Review and server-side token verification (`iss`, `aud`, `exp`, signature, `POST` body transport) before enabling `ANYONE_ANONYMOUS` in downstream projects.
- Neutralized spreadsheet formula injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`), redacted sensitive fields in structured backend logs, enforced secret-free MCP configs in `agents:check`, and adopted Dependabot Alerts + Security Updates + documented vulnerability triage SLAs.
