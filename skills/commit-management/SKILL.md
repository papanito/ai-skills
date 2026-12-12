---
name: commit-management
description: Commits, branches and pushes — message format with a scope, the Co-Authored-By trailer, granularity and staging; never change the git identity, never push or branch unless asked.
---

# Commit Management

Governs everything that ends in `git commit` and everything that leaves the
machine. Two rules outrank any convenience argument here: the user's git
identity is untouchable, and a push happens only on an explicit request.

## Git identity and personal config

- **Never change the user's git identity.** No `user.name`/`user.email` writes,
  no `git config --global` at all, no identity substitution via
  `GIT_AUTHOR_*`/`GIT_COMMITTER_*`, `--reset-author` or `--author`. The identity
  in `~/.config/git/config` is the user's.
- **Managed dotfiles are chezmoi's to write.** `~/.config/git/config`, shell
  config and every other chezmoi target come from `chezmoi apply`. Editing a
  live target is drift; restoring one from source needs an explicit request.
- **`factory-bot <factory-bot@wyssmann.com>` stays in the factory container.**
  It belongs to `scripts/phase.sh` in `wyssmann/software-factory`. Never set it
  on a workstation or in a personal clone.
- **Fixing authorship is a history rewrite.** It needs an explicit request and
  the same one-time authorization as a push: rewrite only the commits at issue,
  keep author and committer dates, keep or re-create signatures.

## Branches

- **Create a branch or worktree only when the user asks.** Otherwise work on the
  branch you were given, even when it already carries unrelated commits. In
  doubt, ask — the decision is the user's.
- **Exception — shared repositories.** On `wyssmann/*` the protected `main`
  leaves a `papanito/<topic>` branch as the only writable path, so there it is
  required; the rule above does not forbid that case.
- **Requested branches carry a prefix**: `papanito/<topic>` or
  `feature/<topic>`. When consolidating several branches, keep the per-issue
  commits separate and remove the superseded branches.

## Pushing

- **Never push unless the user asks**, and each ask covers that push alone. An
  earlier push never authorizes the next one, nor does a workflow that usually
  pushes. Commit locally, report the branch tip and the unpushed commits, wait.
- **Every remote mutation is a push**: `--tags`, `--force-with-lease`,
  `--delete`, release refs, and the `glab`/`gh`/API equivalents.
- **Never amend or force-push** a commit that is already pushed unless the user
  explicitly asks for it.

### Where `main` is writable

| Repository | Direct push to `main` | Normal path |
| :--- | :--- | :--- |
| `papanito/*`, `playground/*` on gitlab.com and github.com | allowed | small fixes commit straight to `main`; large changes (feature, refactor, several commits, a release) use a `papanito/<topic>` branch and a merge request |
| `wyssmann/*` and its subgroups (`terraform`, `ansible`, `kubernetes`, `jenkins`, `documents`, `projects`, `infrastructure`) | blocked | always `papanito/<topic>` then a merge request; never a force push |
| `wyssmann/infrastructure/tf-gitlab` (local checkout `tf-scm`) | allowed | direct commits; it defines the protection rules for all the others |

Merges are fast-forward only: GitLab runs `merge_method = ff` and GitHub allows
rebase merges. Never enable merge commits or squash merging.

## Message format

Determine the format in this order:

1. **A commitlint config wins.** Look for `.commitlintrc*`, `commitlint.config.*`,
   a `commitlint` key in `package.json`, or a `commitlint` hook in
   `.pre-commit-config.yaml`, and follow its rules exactly (type enum, subject
   case, length limits).
2. **No commitlint config: follow the existing pattern.** Read `git log --oneline`
   and match its type, tense and casing.
3. **Fallback: Conventional Commits.** `type: subject`, capitalized imperative
   subject under 50 characters, types `feat`, `fix`, `chore`, `docs`, `refactor`,
   `test`, `style`, `perf`, `build`, `ci`.

**Scopes are square-bracketed.** Write `feat[zsh]: Add completions`, never
`feat(zsh): …`. The shared preset (`papanito/git-hooks`) parses the header as
`type[scope]: subject`, so the parenthesised form fails the `commit-msg` hook.
Do not drop the hook to make a message pass; fix the message. A missing scope is
fine where the project does not require one.

### Style, always applied

- Separate subject and body with a blank line.
- Subject ≤ 50 characters, capitalized, imperative mood ("Add hooks", not
  "Added hooks"), no trailing period.
- Wrap the body at 72 characters and explain *why*, not *how*. The diff shows
  what changed.
- **`Co-Authored-By` trailer, mandatory for AI-assisted commits**: on the final
  footer line, before `Relates to`, as `Co-Authored-By: <Harness> and <Model>`.
  - Name the harness driving the session (`opencode` for OpenCode, `oh-my-pi`
    for omp), never a default.
  - Name the model that produced the commit, using the display name from the
    harness's model catalogue. If the catalogue has no row for the id, derive
    the name from the id and confirm a differing spelling with the user.
  - If the model in use is unclear or could have changed mid-session, ask —
    do not invent one, do not reuse the previous trailer unexamined.
  - **Never** attribute to Anthropic/Claude, never write "Generated by AI" or
    "Written with `<harness>`" in the subject or body.

```text
feat[seat-planner]: Add guest edit modal

Guests can now be edited after creation. The modal pre-populates
name, attendance, family, notes, and photo fields.

Co-Authored-By: oh-my-pi and Ollama Cloud DeepSeek V4.1 Flash
Relates to #42
```

## Issue-driven work

Reference the issue in every related commit: `Relates to #<id>` on the final body
line, after the `Co-Authored-By` trailer. Follow the host workflow — see
`skills/gitlab-management/SKILL.md` for GitLab issues.

## Commit after every iteration

- **A work iteration ends with a commit.** The moment a change is verified, or
  a state is handed over, commit it — before reporting progress or completion.
  Uncommitted work at the end of a turn is unfinished work.
- **Do not batch iterations.** Each iteration lands its own commit instead of a
  catch-up commit at the end of the session, so every diff stays reviewable and
  independently revertable.
- **Commit what was verified, not what was attempted.** A change that fails its
  checks stays out of the commit; report it instead of committing it.

## Granularity and staging

- **One logical change per commit.** Fix one thing, test, commit, repeat. This is
  what makes `git revert` and cherry-picks practical.
- **NixOS config: one host per commit.** A change touching several
  `hosts/<name>/` entries gets one commit per host (`fix[envy]: …`,
  `fix[envy17]: …`), never a combined subject.
- **Stage only task-related files**, with `git add` on the named paths rather
  than a bulk add, and run `git status` to confirm what is staged.
- **Group related commits before a PR** into fewer self-contained commits, each
  independently back-portable.
- **Tests, lint and validation must pass** before committing or reporting done.
  A finding that predates the work still gets fixed — in its own commit — never
  waved through.

## Version bumps and release notes

- **Bump the version for each finished feature**, following semantic versioning:
  `MAJOR` breaking, `MINOR` feature, `PATCH` fix. Detect the mechanism from the
  repository (`package.json`, `pyproject.toml`, `Cargo.toml`, `VERSION`, tags)
  and ask when unsure.
- **Finished means the work is committed and pushed on its branch**, not that an
  MR exists. The bump belongs to that work, so the branch is complete whether or
  not anyone opens an MR.
- **Update `RELEASENOTES.md`** whenever a version bumps, creating it at the repo
  root if needed. Write for the end user: what they can expect and how the change
  affects them. It is not a changelog of internal commits. Screenshots and
  diagrams are welcome where they help.

## Worktrees

The bare-clone layout, `wt` configuration and worktree commands live in
`skills/git-worktree-management/SKILL.md`. Commit here, but create a worktree
there.
