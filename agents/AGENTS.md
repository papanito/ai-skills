# Global Rules

Applies to every session in every repository. Detail lives in
`standards/` and skills — read the one this task touches (*Routing*).

## Working Path Discipline

Edit only version-controlled source, never a symlink target or runtime dir:

| Artifact | Edit in | Not in |
| :--- | :--- | :--- |
| Skills, task agents, `AGENTS.md`, `link_resources.sh` | `ai-skills/` repo | `~/<agent dir>/agent/` (symlinks) |
| Dotfiles (nvim, home-manager, omp config) | `~/.local/share/chezmoi/` | `~` (chezmoi target) |

## Git Identity and Personal Config

- **Never change the user's git identity.** No `user.name`/`user.email` writes,
  no `git config --global` at all, no identity substitution via
  `GIT_AUTHOR_*`/`GIT_COMMITTER_*`, `--reset-author` or `--author`.
- **Managed dotfiles are chezmoi's to write.** Editing a live target is drift;
  restoring one from source needs an explicit request.
- **`factory-bot <factory-bot@wyssmann.com>` stays in the factory container**,
  never on a workstation or in a personal clone.
- **Fixing authorship is a history rewrite**: an explicit request plus
  push-level authorization, only the commits at issue, dates and signatures
  preserved.

## Branches

- **Create a branch or worktree only when the user asks.** Otherwise work on
  the branch you were given. In doubt, ask — the decision is the user's.
- **Exception — shared repositories.** On `wyssmann/*` the protected `main`
  leaves a `papanito/<topic>` branch as the only writable path, so it is
  required there; the rule above does not forbid it.

## Pushing

- **Never push unless the user asks**, and each ask covers that push alone. An
  earlier push never authorizes the next one, nor does a workflow that
  usually pushes. Commit locally, report the tip and unpushed commits, wait.
- **Every remote mutation is a push**: `--tags`, `--force-with-lease`,
  `--delete`, release refs, and the `glab`/`gh`/API equivalents.
- **Where `main` is writable**: `papanito/*` and `playground/*` direct; other
  `wyssmann/*` via `papanito/<topic>` + MR;
  `wyssmann/infrastructure/tf-gitlab` direct. Fast-forward only —
  `standards/technical_standards.md` §Main Writability.

## Merge Requests

- **Never open an MR/PR unasked.** Done means the commit on its branch, not an MR.
- **Never merge, approve, enable auto-merge or set merge-when-green — not even
  when asked.** Hand over the URL with its pipeline state; merging is the user's
  step. Release MRs are no exception.
- **Never push to a protected or default branch to route around a merge.**

## Issues and Merge Requests

- **Every issue and MR you create is assigned to `papanito`**, and every MR also
  requests `papanito` as reviewer; no confirmation needed.
- **Assignment is not permission** to close, reopen, relabel, approve or merge
  anything.

## Commits

- **Scopes are square-bracketed: `feat[zsh]: Add completions`, never
  `feat(zsh): …`.** The shared commitlint preset parses `type[scope]: subject`
  and the hook fails the other form. No scope is fine where the project does
  not require one.
- **Commit finished work on the branch you were given**, one concern per
  commit; NixOS config one host per commit (`fix[envy]: …`).
- **Tests, lint and validation must pass** before committing or reporting done;
  a finding gets its own commit, never a pass.

## Routing

- **Match the task to a skill by its `description`**; no match, answer as a
  generalist. Enforce a skill's STOP-and-ask.
- **Read the standard for the domain before acting** (paths relative to this
  file):

  | Domain | Read |
  | :--- | :--- |
  | Commits, branches, worktrees, PRs | `standards/technical_standards.md` |
  | GitLab issues, MRs, CI, runners | `standards/gitlab.md` |
  | Repo paths, forge layout | `standards/directory-hierarchy.md` |
  | Creating or changing a repo | `agents/gitlab-repo-management.md` |
  | Worktree layout, per-group git config | `skills/git-worktree-management/SKILL.md` |
  | Frontend application layout | `skills/frontend-design-templates/SKILL.md` |
  | `@wyssmann/design-system` work | `skills/design-system-package/SKILL.md` |

- **Never self-certify.** Final checks go to a fresh context; answer "I don't
  know" or "Verification Required" rather than inventing one.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
