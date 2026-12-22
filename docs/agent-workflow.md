# Execution Workflow & Frontend Design Overlay

Read-on-demand playbook for executing engineering and UI tasks proportionally across **Claude Code**, **Codex CLI**, and **Antigravity**. Skills listed here are **supportive tools, not rigid mandatory ceremony**—scale workflow depth to actual scope, complexity, and risk.

> **Base Template invariant:** Developing, testing, building, verifying the GAS bundle, running automated Playwright E2E + Axe checks, and passing `npm run verify` require **zero** AI agents, **zero** Global Skills, **zero** GAS credentials, and **zero** external network access.

## 1. Proportional Workflow Matrix (6 Task Types)

Select the lightest workflow justified by impact, complexity, and risk. All core steps rely strictly on skills active across all three supported agents.

| Task Type       | Scope / Risk Tier       | Recommended Flow (Core Cross-Agent Skills)                                                                       | Explicit Shortcuts Permitted                                                                 |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **New Project** | Greenfield product      | `grill-with-docs` → `domain-modeling` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate    | Skip `domain-modeling` only when no new domain terms or ADRs emerge                          |
| **New Feature** | Large / high-risk       | `grill-with-docs` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Gate                        | Combine spec & tickets for moderate single-PR features                                       |
| **New Feature** | Small / low-risk        | Focused `tdd` + implementation → optional `code-review` → Gate                                                   | **Explicitly skip grilling, formal spec, and ticket slicing**                                |
| **UI Redesign** | Single or multi-surface | `grill-with-docs` → optional `to-spec`/`to-tickets` → **PO Design Approval** → UI Tier → `code-review` → Gate    | Skip `to-spec`/`to-tickets` for single-surface redesigns; **never skip PO Design Approval**  |
| **Bug Fix**     | Localized or systemic   | `diagnosing-bugs` (repro, falsifiable hypotheses, root cause) → regression test (`tdd`) → minimal fix → Gate     | Skip `code-review` for small isolated fixes; run `code-review` for broad or high-risk fixes  |
| **Refactoring** | Architectural / wide    | `codebase-design` → optional expand-and-contract `to-tickets` → behavior-preserving tests → `code-review` → Gate | Use `codebase-design` when reshaping module seams or deepening interfaces                    |
| **Refactoring** | Minor / localized       | Behavior-preserving cleanup with existing tests green → Gate                                                     | **Explicitly skip `codebase-design`** for minor structural cleanups                          |
| **Maintenance** | Routine chores / docs   | Direct scoped execution → Gate                                                                                   | Skip grilling, specs, tickets, and UI tools unless introducing breaking/architectural change |

- **Gate** always refers to the offline **Verification Gate** (`npm run verify`).

## 2. Impact-Driven 3-Tier Frontend Design Overlay

Frontend design rigor is **decoupled from task type**. Choose **None / Tier 1 / Tier 2 / Tier 3** strictly by **UI impact, complexity, and risk**—never by task label alone (for example, a backend/GAS-only **New Feature** uses **None**, while a visual **Bug Fix** may use **Tier 1**).

| UI Tier    | When to Select                                                               | Required Frontend Tools & Sequence                                                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **None**   | Backend, GAS, Sheets logic, schemas, scripts, docs, CI, or non-UI tasks      | **Skip all frontend design skills completely.**                                                                                                                                                                                                  |
| **Tier 1** | Low-impact or localized UI tweak (copy, spacing, state fix, one control)     | `impeccable` (scoped polish/fix) → targeted real-browser verification with `playwright-cli`.                                                                                                                                                     |
| **Tier 2** | Moderate-impact UI (new screen, component flow, or multi-state surface)      | Read project `DESIGN.md` (when present) → **PO Design Approval** (mandatory for new UI surfaces) → **implement & craft** (`impeccable`) → static audit (`web-design-guidelines`) → desktop/mobile check (`playwright-cli`).                      |
| **Tier 3** | High-impact UI (greenfield visual direction or major multi-surface redesign) | `frontend-design` (creative direction) → `impeccable` (visual system & Open `DESIGN.md` Spec; `PRODUCT.md` optional) → **PO Design Approval** (mandatory) → **implement** → `web-design-guidelines` → full-flow desktop/mobile `playwright-cli`. |

### GAS-Specific Browser Verification Boundaries

- **Core Automated E2E + Accessibility (`npm run test:e2e`, ADR-0004):** Always runs inside `npm run verify` using `@playwright/test` and `@axe-core/playwright` offline against `vite preview` of the dedicated mock-API bundle `frontend/dist-e2e/` (never the deployable `frontend/dist/`) with `page.route()` and `tests/fixtures/items.ts`. Automated Axe scans are a minimum WCAG 2.2 AA gate only and never replace manual keyboard, focus, and semantic checks.
- **Interactive Browser QA in the `Base Template` (Offline):** Run host-level `playwright-cli` against `npm run dev` (served by the dev-only offline mock API `frontend/dev/mockGasMiddleware.ts` at `/api/gas`). Never create a GAS project, bind Google Sheets, run `clasp push`/`deploy`, or request Google credentials during `Base Template` work.
- **Live GAS Browser Verification (`Connected Project` Only):** Once a downstream `Connected Project` is connected to a live Google Apps Script Web App deployment, verify real browser requests via `playwright-cli`—confirming CORS behavior, the HTTP `302` redirect to `script.googleusercontent.com`, and JSON body parsing (rather than an HTML login/error page)—before concluding live GAS integration works.

## 3. Cross-Cutting Guardrails

- **PO Design Approval Gate (Mandatory):** Before implementing any **new UI surface** (Tier 2) or **major UI redesign / greenfield direction** (Tier 3), present the proposed visual direction, layout structure, and `DESIGN.md` changes to the Product Owner and obtain explicit approval first.
- **Global Design Hooks Are Advisory Only:** Host-level Global Design Hooks (such as Impeccable hooks) are self-correcting advisory aids—never a quality gate and never a substitute for the offline **Verification Gate**.
- **Never Weaken the Verification Gate:** Every code or documentation change must pass `npm run verify` (`typecheck`, `lint`, `format:check`, `test` across frontend/backend/contract/tooling, `build`, `verify:gas-bundle`, and `test:e2e`) 100% offline before completion.
- **Cross-Agent Skill Compatibility:** Core workflows use **only** skills active across Claude Code, Codex CLI, and Antigravity:
  - **Core engineering skills (active on all 3 agents):** `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `triage`, `codebase-design`, `tdd`, `implement`, `diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`, `retro`, `wizard`, `writing-for-agents`, `setup-matt-pocock-skills`.
  - **Core frontend design 4-tool matrix (active on all 3 agents):** `impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`.
  - **Core developer utilities (active on all 3 agents):** `gh`, `find-docs`.
  - **Agent-optional skills (disabled on one or more agents; never assumed by core workflows):** `grill-me`, `improve-codebase-architecture`, `implement-spec`, `wayfinder`, `handoff`, `ask-matt`, `teach`, `to-questionnaire`, `wait-what`, `find-skills`. Use the cross-agent core equivalents (`grill-with-docs`, `codebase-design`, `implement`) in shared workflows.

## 4. Downstream Artifact Policy (`DESIGN.md`, `PRODUCT.md`, `.impeccable/`)

- **No placeholders in the Base Template:** This `Base Template` intentionally ships **without** `PRODUCT.md` or `DESIGN.md`, preventing AI tools from mistaking starter boilerplate for confirmed product truth or an incumbent design system.
- **Project-level `DESIGN.md`:** Once a downstream `Connected Project` commits to deliberate UI design, create and commit a project-level `DESIGN.md` following the Open `DESIGN.md` Spec. Honor an existing `DESIGN.md` whenever present; never silently overwrite an existing design system or invent tokens without user confirmation.
- **Optional `PRODUCT.md`:** Treat `PRODUCT.md` as optional. Prefer existing repository documentation (`README.md`, `GLOSSARY.md`, `docs/adr/`, issues) first. **Never fabricate product or design context by guessing.**
- **`.impeccable/` runtime artifacts:** The entire `.impeccable/` directory is ignored by default across root, frontend, and backend via Git (`.gitignore`), Prettier (`.prettierignore`), and ESLint configurations (`frontend/eslint.config.js`, `backend/eslint.config.js`, `scripts/eslint.config.mjs`). Enabling Impeccable Live Mode or committing any shared `.impeccable/` configuration requires explicit project-level approval.

## 5. Graceful Degradation Contract

When running on a machine where a referenced skill is missing, unavailable, or disabled on the active agent:

1. **State the gap honestly** before proceeding (name the unavailable or disabled skill clearly).
2. **Never claim or imply** that the missing skill was executed.
3. **Offer and follow the manual equivalent** matching the same workflow discipline (for example: structured clarifying questions instead of `grill-with-docs`, manual red-green-refactor instead of `tdd`, manual Standards + Spec review instead of `code-review`, or manual responsive/accessibility checks instead of `web-design-guidelines` / `playwright-cli`), while still passing `npm run verify`.

## 6. Optional Global Skills Bootstrap Guide (Manual, Opt-In)

This guide is **100% optional and manual**. Template initialization never downloads binaries, installs skills, or mutates remote repositories automatically. Install Global Skills only into your **host-level** global skills directory—never inside this repository.

### Verified Upstream Sources & Pinned Baseline

Aligned with the Fedora Workstation Handbook v1.3.0 baseline (verified 6 Dec 2026):

| Skill Pack / Tool         | Verified Upstream Source                      | Pinned Version / Commit                                | Scope                                                                                               |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Matt Pocock Skills**    | `https://github.com/mattpocock/skills`        | `bbadaa631c37af594e5a05c9cefacd9956136b18`             | Core engineering & productivity skills (`grill-with-docs`, `tdd`, `implement`, `code-review`, etc.) |
| **Impeccable**            | `https://github.com/pbakaus/impeccable`       | `v4.13.1` (`2c8eadfe116fd49e53ac8bc7e0b90495758335e5`) | Primary frontend design execution, critique, polish, and `DESIGN.md` craft                          |
| **Frontend Design**       | `https://github.com/anthropics/skills`        | `c82f95bc9d46711013adb11f692bcd915f559ce0`             | Greenfield / Tier 3 creative direction (`skills/frontend-design/SKILL.md`)                          |
| **Web Design Guidelines** | `https://github.com/vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb`             | Static web interface & accessibility audit (`skills/web-design-guidelines/SKILL.md`)                |
| **Playwright CLI**        | `@playwright/cli` (npm)                       | `0.1.25`                                               | External real-browser DOM, layout, and flow verification                                            |
| **GitHub CLI Skill**      | `https://github.com/cli/cli`                  | `529111a21612ff1e29dc45e567a157df24e0e243`             | Structured `gh` CLI patterns (`skills/gh/SKILL.md`)                                                 |

### Manual Opt-In Steps (Host Level Only)

1. Install your preferred global skills into your machine's host-level global agent skills directory (linked into your host agent configs) pinned to the verified commits/versions above.
2. Install `@playwright/cli@0.1.25` globally if you run Tier 1–3 interactive browser checks against `npm run dev` (keep `@playwright/test` and `@axe-core/playwright` in root `package.json` for core automated E2E/Axe regression per ADR-0004, and do not re-add local `@playwright/cli`).
3. Keep this repository free of bundled local skill directories, skill lockfiles, project hooks, and vendor configs—agents discover Project Rules from [AGENTS.md](../AGENTS.md) (and [CLAUDE.md](../CLAUDE.md) via `@AGENTS.md`) while resolving skills from your Global Skills baseline.
