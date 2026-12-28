# Feature Modules with lint-enforced boundaries

Status: accepted

The sample `Item` code used to share `main.ts`, `sheetsLogic.ts`, `gasClient.ts`, and `App.tsx` with the plumbing every feature needs, so each new feature in a `Connected Project` had to grow the same four files. Each feature now lives in one `Feature Module` per workspace (`src/features/<name>/`) with an `index.ts` as its only public entry, `Item` is the working example, and ESLint rejects imports that cross the boundaries, because people and agents copy the code they find more reliably than a written rule.

## Considered Options

- **Feature folders, `Item` migrated as the example, boundaries enforced by a small in-repo ESLint rule (Selected):** One feature is one folder to read, change, or delete in each workspace, and a broken boundary fails the `Verification Gate`. Costs one custom rule to maintain (`scripts/eslint-feature-boundaries.mjs`).
- **Written rules only:** No code moves, but the only example in the repository would contradict the rules.
- **Keep folders by technical layer (`hooks/`, `api/`, one logic file):** Familiar and smallest for one feature, but every feature touches every folder and shared files grow without limit.
- **One workspace package per feature, or a lint plugin such as `eslint-plugin-boundaries`:** Stronger isolation or more configuration options, but adds build boundaries (`ADR-0001`) or a dependency for three simple rules. The built-in `no-restricted-imports` matches import text only, so it cannot tell `../orders` (another feature) from `../logic` (the same feature, one folder up).

## Consequences

- `backend/src/main.ts` lists every `doPost` action by name instead of merging per-feature tables. A merge would let two features silently overwrite the same action name; the explicit list turns that into a type error and gives a Security Review one place to read.
- Shared code (`backend/src/shared/`, `frontend/src/api/`, `frontend/src/lib/`) never imports a feature. It holds what the entrypoints use and the safety rules every feature must apply, such as formula neutralization. Other code stays in its feature until a second feature needs it (`ARCH-4`).
- Features cannot import each other. A screen or action that needs two features is combined in a file directly in `src/`.
- Tests in `tests/` may import a feature's inner files, because they verify the wire format rather than build on the feature.
- Existing `Connected Projects` are not required to migrate. The API, Sheet schema, and UI did not change.
