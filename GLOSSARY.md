# Starter App Domain

Single-context domain glossary for a React + Google Apps Script starter template and applications built from it. Replace the starter `Item` sample entries below with your `Connected Project` domain terminology and Google Sheet mappings.

## Language

**Base Template**:
The repository in its standalone, unconnected state before binding to any live Google Apps Script project, Google Sheet, or deployment credentials. All verification must succeed offline in this state.
_Avoid_: Local mode, unconfigured repo, raw starter

**Connected Project**:
A project created from the Base Template and bound to real Google Apps Script and Google Sheets resources for Staging and Production environments while preserving offline verification.
_Avoid_: Downstream Project, live project, deployed repo, remote mode

**Verification Gate**:
The deterministic offline check suite that must pass before any change is accepted in either a Base Template or a Connected Project.
_Avoid_: CI check, local test run, pre-commit check

**Authenticated Read**:
A read of non-public data that the backend serves only after verifying the caller's own token and authorization. It is distinct from the Google-enforced sign-in that guards the Web App itself.
_Avoid_: Login read, protected read, private read

**Public Read**:
A read that the backend serves without knowing who the caller is, exposing only data that is safe for anyone who can reach the Web App.
_Avoid_: Anonymous read, open read

**Feature Module**:
All code and tests for one feature inside one workspace, kept in a single folder and used by the rest of that workspace only through its public entry.
_Avoid_: Slice, component folder, package

**Item** _(starter sample)_:
A sample catalog entity stored in the `Items` Google Sheet, identified by a generated UUID (`id`) and a leading-zero-preserving string code (`code`).
_Avoid_: Row, entry, record

## Sheet-to-Entity Mapping

| Sheet Name                 | Entity Name | Key Columns                       | Notes                                                          |
| -------------------------- | ----------- | --------------------------------- | -------------------------------------------------------------- |
| `Items` _(starter sample)_ | `Item`      | `id`, `code`, `name`, `createdAt` | Preserves leading zeros as text; replace in Connected Projects |
