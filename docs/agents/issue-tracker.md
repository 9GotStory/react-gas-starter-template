# Issue tracker: GitHub (with Local Markdown Offline Fallback)

Issues and specs for this repository default to GitHub Issues managed through the `gh` CLI. The target repository is inferred dynamically from `git remote -v` rather than hardcoded, so every downstream `Connected Project` created from this `Base Template` targets its own repository.

## Target Repository Safety Rules

- **Verify before operating**: before ANY GitHub Issues or Labels operation (reading, listing, creating, editing, commenting, labeling, assigning, or closing), confirm the Target Repository with:

  ```bash
  gh repo view --json nameWithOwner
  ```

  and inspect `git remote -v`. If the resolved repository is not the user's intended Target Repository, stop and confirm with the user first.

- **Explicit repository targeting**: pass `--repo <owner>/<repo>` explicitly on every `gh` Issues or Labels command (and substitute `<owner>/<repo>` in `gh api` paths) so fork or upstream defaults cannot misroute reads or writes.
- **Never write to upstream templates or skill repos**: never file issues or create labels in an upstream starter template repository or `mattpocock/skills` unless that repository is the user's confirmed Target Repository.
- **No automatic remote creation during bootstrap**: template initialization or setup must never automatically create GitHub Issues or Labels on a remote repository.

## Conventions (GitHub)

- **Create an issue**: `gh issue create --repo <owner>/<repo> --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --repo <owner>/<repo> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --repo <owner>/<repo> --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --repo <owner>/<repo> --parent <parent> ...`, or `gh issue edit <parent> --repo <owner>/<repo> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (numeric database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh issue create --repo <owner>/<repo> --blocked-by <n>,<n> ...` or `gh issue edit <child> --repo <owner>/<repo> --add-blocked-by <blocker>` (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; `0` means startable). `gh issue view <n> --repo <owner>/<repo> --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --repo <owner>/<repo> --body "..."`.
- **Apply / remove labels**: `gh issue edit <number> --repo <owner>/<repo> --add-label "..."` / `--remove-label "..."`.
- **Close**: post the explanation with `gh issue comment <number> --repo <owner>/<repo> --body "..."`, then `gh issue close <number> --repo <owner>/<repo>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits `0`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents (always with `--repo <owner>/<repo>`):

- **Read a PR**: `gh pr view <number> --repo <owner>/<repo>`, then `gh pr view <number> --repo <owner>/<repo> --comments` (off a TTY, `--comments` prints only the comments, not the body), and `gh pr diff <number> --repo <owner>/<repo>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/<owner>/<repo>/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment <number> --repo <owner>/<repo>`, `gh pr edit <number> --repo <owner>/<repo> --add-label`/`--remove-label`, `gh pr close <number> --repo <owner>/<repo>`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42 --repo <owner>/<repo>` and fall back to `gh issue view 42 --repo <owner>/<repo>`.

## When a skill says "publish to the issue tracker"

After verifying the Target Repository, create a GitHub issue with `--repo <owner>/<repo>`. When operating offline or without a GitHub remote, write under `.scratch/<feature-slug>/` instead (see **Offline Fallback: Local Markdown** below).

## When a skill says "fetch the relevant ticket"

Read the GitHub issue as in **Read an issue** above, or read the referenced `.scratch/` markdown file when using the local fallback.

## Wayfinding operations (GitHub)

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets. Verify the Target Repository and pass `--repo <owner>/<repo>` on every `gh` call.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body: `gh issue create --repo <owner>/<repo> --label wayfinder:map --title "..." --body "..."`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, assign the ticket to the driving dev.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the map's open children (`gh issue list --repo <owner>/<repo> --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (see **Count open blockers**, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --repo <owner>/<repo> --add-assignee @me`, the session's first write.
- **Resolve**: post the explanation with `gh issue comment <n> --repo <owner>/<repo> --body "<answer>"`, then `gh issue close <n> --repo <owner>/<repo>`, then append a context pointer (gist + link) to the map's Decisions-so-far.

## Offline Fallback: Local Markdown

For solo projects, offline sessions, or repositories without a GitHub remote, track issues and specs as local markdown files under `.scratch/`.

### Local conventions

- One feature per directory: `.scratch/<feature-slug>/`.
- The spec lives at `.scratch/<feature-slug>/spec.md`.
- Implementation issues are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file.
- Triage state is recorded as a `Status:` line near the top of each issue file (using the role strings in `docs/agents/triage-labels.md`).
- Blocking dependencies are recorded as a `Blocked by: NN, NN` line near the top of the file. A ticket is unblocked when every referenced file has `Status: resolved` (or is closed).
- Comments and conversation history append to the bottom of the file under a `## Comments` heading.
- **Publish**: create a new file under `.scratch/<feature-slug>/` (creating the directory if needed).
- **Fetch**: read the file at the referenced path or issue number.

### Local wayfinding operations

Used by `/wayfinder` when running with the Local Markdown fallback. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `.scratch/<effort>/issues/<NN>-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Status:` line records `claimed`/`resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier**: scan `.scratch/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
