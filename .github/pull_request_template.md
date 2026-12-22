## Summary

<!-- Briefly describe what changed and why. -->

-

## Linked Issue

<!-- Use `Closes #<number>` for standalone issues or `Part of #<number>` for sub-tickets. -->

Closes #

## Verification

- [ ] `npm run verify` passes locally offline (`check`, `build`, `verify:gas-bundle`, `test:e2e`)
- [ ] `/code-review` completed against `CODING_STANDARDS.md` and the linked issue/spec
- [ ] Both required CI merge gates (`quality` and `e2e`) are green (merging to `main` never auto-deploys Production)

## Security & Schema Checklist

- [ ] No secrets, `.env*`, `.clasp*.json`, `.clasprc.json`, Spreadsheet IDs, or tokens are committed
- [ ] Backend changes (if any): explicit `SPREADSHEET_ID` (`CONFIG_MISSING`), `Public Read`-only `doGet` with non-public reads served as lock-free `doPost` read actions (ADR-0009), `LockService` + `SpreadsheetApp.flush()` + `finally` unlock, `@` plain-text formatting, and formula injection sanitization preserved
- [ ] Manifest / auth changes (if any): fail-closed defaults preserved or pre-deploy Security Review completed before `ANYONE_ANONYMOUS`
- [ ] Sheet schema changes (if any): Expand–Contract migration plan documented and `GLOSSARY.md` / ADRs updated
- [ ] UI changes (if any): project `DESIGN.md` adhered to (when present), mandatory PO Design Approval obtained before new UI surfaces or major redesigns, and explicit labels, visible focus, live regions, responsive checks, and manual keyboard/accessibility checks verified
