# Domain Docs

How engineering skills consume this repository's domain documentation when exploring the codebase. This `Base Template` defaults to a **single-context** layout using root `GLOSSARY.md` and root `docs/adr/`.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or **`GLOSSARY-MAP.md`** at the repo root if a downstream `Connected Project` has expanded to multiple contexts (read each context's `GLOSSARY.md` relevant to the topic).
- **`docs/adr/`**: read ADRs that touch the area you are about to work in. In multi-context repositories, also check context-scoped `docs/adr/` directories (for example, `frontend/src/<context>/docs/adr/` or `backend/src/<context>/docs/adr/`).

If any of these files do not exist yet, **proceed silently**. Do not flag their absence or suggest creating them upfront. The `/domain-modeling` skill creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo (default for this `Base Template` and most `Connected Project` repos):

```text
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0000-template.md
│   ├── 0001-two-workspace-contracts-and-optional-zod.md
│   └── ...
├── frontend/
└── backend/
```

Multi-context expansion (for a downstream `Connected Project` that genuinely grows multiple bounded contexts, signaled by `GLOSSARY-MAP.md` at the root):

```text
/
├── GLOSSARY-MAP.md
├── docs/adr/                          <- system-wide decisions
├── frontend/src/
│   ├── <context-a>/
│   │   ├── GLOSSARY.md
│   │   └── docs/adr/                  <- context-specific decisions
│   └── <context-b>/
│       ├── GLOSSARY.md
│       └── docs/adr/
└── backend/src/
    ├── <context-a>/
    │   └── docs/adr/
    └── <context-b>/
        └── docs/adr/
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, refactor proposal, hypothesis, or test name), use the exact term defined in `GLOSSARY.md` (for example: `Base Template`, `Connected Project`, `Verification Gate`, `Item`) and avoid synonyms listed under `_Avoid_`.

If the concept you need is not in the glossary yet, either you are inventing language the project does not use (reconsider) or there is a real domain gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your proposal or output contradicts an existing ADR, surface the conflict explicitly rather than silently overriding it:

> _Contradicts ADR-0001 (two-workspace contracts), but worth reopening because…_
