# Triage Labels

The Matt Pocock engineering skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repository's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (for example, "apply the AFK-ready triage label"), use the corresponding label string from the **Label in our tracker** column. Downstream `Connected Project` repos may edit that column to match existing tracker labels.

## Bootstrap & Remote Label Safety

- **No automatic remote creation during bootstrap**: initializing a project from this `Base Template` must never automatically create labels on a remote GitHub repository.
- **Explicit creation when enabling GitHub triage**: when enabling `/triage` in a downstream `Connected Project`, first verify the Target Repository (`gh repo view --json nameWithOwner`), then explicitly create any missing labels with:

  ```bash
  gh label create <name> --repo <owner>/<repo>
  ```
