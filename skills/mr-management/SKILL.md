---
name: mr-management
description: Merge requests — when one may be opened, labels, assignee and reviewer, size; never merge, approve or enable auto-merge, and the handover is where a task ends.
---

# Merge Request Management

A merge request is a request for the user's attention, not the completion of
work. The work is complete when the commit sits on its branch.

## Opening one

- **Only when the user explicitly asks.** Finishing a task means the commit on
  its branch, not that an MR exists.
- **Assign `papanito` and request `papanito` as reviewer** at creation, for
  every MR. That part needs no confirmation.
- **Verify what you created.** Read the MR back and check all three: labels,
  assignee, reviewer. `glab mr view <iid>` prints them; the API is
  `projects/<enc>/merge_requests/<iid>`. Any of the three empty is a defect, not
  a nicety — an unlabelled, unassigned MR is never routed to anyone. Repair it
  with `glab mr update <iid> --label … --assignee … --reviewer …` and read again
  before handing over. "Assign at creation" in a skill does not survive a call
  that quietly omitted the field.
- **An MR created from an issue inherits that issue's labels** — all of them
  except the factory workflow labels (`factory`, `factory::*`), which describe
  the issue's phase, not the change. Its assignee is the issue's assignee
  (`papanito` by default), so the MR answers to the same person the issue does.
- **Never open a PR/MR on a release branch to "make the release visible"** — a
  release ends at the pushed tag, the published release and, only if asked, the
  MR.

## Labels

- **Read the project's own label set first**, then pick from it. Map the change
  onto it: `type::feature` / `type::bug` / `type::maintenance` as the primary
  label, plus the specific one where one fits (`feature::addition`,
  `feature::enhancement`, `bug::functional`, `maintenance::pipelines`, …).
- **Never invent a label.** If nothing fits, say so and ask whether one should
  be added.
- **Release MRs carry a release label.** An MR created by `/do-release-gitlab`
  carries `maintenance::release`, or `release` where that is the project's label
  (create `release` once if neither exists). Other MRs use their normal type
  label — never a release label just because the change is a commit. A release
  MR that closes issues also carries those issues' labels, minus `factory` and
  `factory::*`.

## Size

- **Under 200 lines**, ideally around 50, split when larger. One feature or bug
  fix per MR, and as few touched files as the change allows.

## The handover

- **Never merge — not even when asked.** The merge is the user's action, always.
  Never run `glab mr merge`, `gh pr merge`, the forge API or the web UI for it.
- **Never approve, enable auto-merge, or set merge-when-pipeline-succeeds.**
- **Never push to a protected or default branch to route around a merge.**
- **Release MRs are no exception.** A release ends at the pushed tag, the
  published release, and the MR only if explicitly requested. It never ends with
  a merge.

On a merge request, stop at the handover: report the URL with its pipeline and
review state, and say plainly that merging is the user's step. Assignment is not
permission to close, reopen, relabel, approve, auto-merge or merge anything.

## Related

Issues, CI and releases are in `skills/gitlab-management/SKILL.md`; the commits
that feed an MR are in `skills/commit-management/SKILL.md`.
