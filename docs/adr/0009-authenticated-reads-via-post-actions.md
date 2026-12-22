# Authenticated Reads are POST actions; doGet serves Public Reads only

Status: accepted

`ADR-0003` forbids tokens in URL query parameters and custom `Authorization` headers, so an `Authenticated Read` can never travel through `doGet`. The `Base Template` therefore reads the sample `Item` list through a lock-free `doPost` action (`listItems`) that the frontend actually uses, and `doGet` serves `Public Reads` only (shipping a single no-data `ping`). A `Connected Project` that adds login then adds a token to an existing `POST` body instead of rewriting its read transport, while token verification itself stays in the Project-Specific tier (`ADR-0003`).

## Considered Options

- **`Item` reads move to a `doPost` action; `doGet` keeps only a no-data `ping` (Selected):** One read path per entity, exercised end-to-end by the frontend, contract tests, and E2E, so it cannot rot; `doGet` stays a working, tested `Public Read` example that is safe to open without a token during Security Review browser verification.
- **Serve `listItems` on both `doGet` and `doPost`:** Keeps the familiar `GET` read, but a `Connected Project` that adds token verification to the `POST` path and forgets the `GET` path keeps exposing the same data to everyone — a fail-open trap.
- **Document the rule only and keep `GET` reads in the template:** Zero code change, but every project that needs login must rebuild action dispatch, lock-free reads, the client function, mocks, and contract tests at Security Review time, where mistakes (such as routing reads through `LockService`) are most costly.
- **Retire `doGet` and route every action through `POST`:** Leaves a single entrypoint to review, but removes the only credential-free endpoint for verifying the `/exec` deployment, the HTTP `302` redirect, and JSON delivery in a real browser.
- **Ship an auth seam (token slot + `authorize` hook) or a reference token verifier:** A hook must default to allow-all (the fail-open placeholder `ADR-0003` rejects) or deny-all (breaks the offline sample, so its first edit is to stub it open); a real verifier needs `UrlFetchApp` (extra `script.external_request` scope) or a bundled RSA library and locks every project into one identity provider.

## Consequences

- `GET ?action=listItems` is a breaking removal: it returns `INVALID_ACTION`, and `doGet` never reads Script Properties or Sheets, so `ping` succeeds even when `SPREADSHEET_ID` is unset.
- `doPost` dispatches a whitelist of actions after body-size and JSON validation. Read actions run without `LockService` (never `LOCK_TIMEOUT`, never queued behind writers); write actions keep `LockService` + `SpreadsheetApp.flush()` + `finally` release (`ADR-0002`).
- A `POST` read is still a TanStack Query `useQuery`: it keeps the single transient-error retry, because the read has no side effects. `mutations.retry: 0` applies to `useMutation`, not to the HTTP method.
- `Connected Projects` implementing `Authenticated Reads` must follow these conventions, enforced by the Security Review checklist in `docs/runbooks/deployment-and-operations.md`:
  - The token is a top-level `token` field of the `POST` body beside `action` and `payload`, never inside `payload`.
  - Token and action/role authorization are verified after body-size, JSON, and action-whitelist validation and before the Spreadsheet is opened.
  - Failures return the error envelope with `UNAUTHENTICATED` (missing, invalid, or expired token) or `FORBIDDEN` (valid token, action not permitted). The `Base Template` does not ship these codes because nothing in it emits them.
  - On the frontend the token never enters a `queryKey`, a URL, a `VITE_*` variable, or a log, and the whole query cache is cleared on sign-out or user switch (the 5-minute `staleTime` would otherwise show one user's data to the next).
- Any data left reachable through `doGet` in a `Connected Project` is a `Public Read` by definition and must be safe for anyone who can reach the Web App.
