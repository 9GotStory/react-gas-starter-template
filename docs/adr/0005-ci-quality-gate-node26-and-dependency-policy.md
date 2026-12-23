# Node 26 LTS + npm 12 pinning, dual-job CI gate, and Dependabot security policy

Status: accepted (amended 2026-12-23: npm 11 → npm 12)

Standardize runtime tooling strictly on Node.js 26 Active LTS and npm 12 across `.nvmrc`, `engines`, `packageManager`, and GitHub Actions CI, enforce both `quality` and `e2e` CI jobs as merge gates into `main`, and manage dependency vulnerabilities via Dependabot Alerts, Security Updates, and grouped weekly PRs instead of a brittle `npm audit` CI blocker. npm 12 is chosen over the npm 11 bundled with Node.js 26 because it is the current `latest` release and blocks unapproved dependency install scripts by default, which lowers supply-chain risk at the cost of a separate install.

## Considered Options

- **Strict Node 26 LTS + npm 12 pinning + required `quality` & `e2e` CI jobs + Dependabot Alerts/Security Updates (Selected):** Ensures documented runtime support matches what is actually tested in CI, prevents unverified code or broken production bundles from merging into `main`, and avoids flaky CI outages from unpatchable transitive devDependency advisories while maintaining clear vulnerability triage.
- **Broad `engines` range (`>=24`) without CI matrix + `npm audit` CI hard fail:** Claims untested runtime compatibility and risks blocking legitimate PRs on non-actionable transitive devDependency advisories.

## Consequences

- `.nvmrc`, `package.json` (`engines` and `packageManager`), and `.github/workflows/ci.yml` must remain synchronized on Node 26 LTS and npm 12.
- Node.js 26 bundles npm 11, so npm 12 is a separate install: CI installs the exact `packageManager` version before `npm ci`, and developers run `npm install -g npm@12` once. An older npm only warns (`EBADENGINE`).
- npm 12 blocks dependency install scripts unless `allowScripts` in `package.json` approves them. Two packages here have one, and both are set to `false` because they work without it: the `esbuild` platform binary arrives as an optional dependency, and `fsevents` (macOS only) ships a prebuilt binary. Do not run `npm install-scripts prune` on Linux or Windows; it drops the `fsevents` entry.
- The `e2e` CI job must depend on the `quality` build artifact (or explicitly build `frontend/dist/`) before running Playwright against `vite preview`; both jobs must pass before merging to `main`.
- Repository settings must enable Dependabot Alerts and Dependabot Security Updates alongside `.github/dependabot.yml` grouped updates, supported by a documented vulnerability triage policy.
- `backend/eslint.config.js` separates Node.js globals (`build.mjs`) from GAS runtime source files (`src/**/*.ts`).
