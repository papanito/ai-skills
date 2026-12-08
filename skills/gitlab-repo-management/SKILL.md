---
name: gitlab-repo-management
description: Create and reconfigure GitLab repositories through the tf-scm Terraform project only — repository defaults, the ACL/mirror interview, and the worktree-plus-MR path.
---

# GitLab Repository Management

Repositories are managed with Terraform, not the GitLab UI or the CLI. The
project lives at `https://gitlab.com/wyssmann/tf-scm` and is connected to
Terraform Cloud: there is **no manual `terraform plan` or `terraform apply`**.
A change is a `repos_*.tf` commit, pushed to a branch and merged.

## Hard rule

**Never create, rename or reconfigure a repository with `glab`.** Not
`glab repo create`, not the GitLab API, not the UI, not any other imperative
path — including for verification. Confirm the result from the Terraform Cloud
run, never by mutating something with the CLI.

## Repository defaults

- **Topics / labels:** pick a small set of relevant topics (or project labels).
  Do not leave a new repo without discoverability metadata, and do not invent
  unrelated tags.
- **Primary repository:** GitLab is always primary; GitHub is the mirror.
- **GitHub mirrors:** a Wyssmann mirror lives under the GitHub `wyssmann`
  organization — `github = { org = "wyssmann" }`. Never set
  `primary_repo = true` unless the user explicitly makes GitHub primary.
- **No GitLab pull mirror:** for a GitLab-primary repo set
  `gitlab = { group_name = "…", pull_mirror = false }`. `pull_mirror` defaults
  to `true` only for legacy repositories; a new repo opts out so GitLab is
  never a mirror of GitHub.
- **Access:** ask for the ACL preset (`public-build`, `public-minimal`,
  `private-build`, …) before writing the entry.

## Workflow

When asked to create a repo, change its settings or add a branch rule:

1. **Edit the `repos_*.tf` file** in `tf-scm` that owns the repo, using the
   GitLab Terraform provider from the Registry. Hand off to
   `skill://terraform-platform-engineer` for HCL standards.
2. **Commit to the branch you are on.** Do not create a branch or worktree
   unless the user asks — see `skill://commit-management`.
3. **Push only when the user asks.** Terraform Cloud applies the change on
   merge to `main`, and one push authorizes that push alone.
4. **Never `terraform import` or `terraform apply` manually** unless explicitly
   asked. If a resource exists in GitLab but not in Terraform, surface the
   drift and ask before touching either side.

### Explicit request: worktree + MR

Only when the user explicitly asks for a worktree, MR or PR:

1. **Create a worktree** in `tf-scm`.
2. **Edit the `repos_*.tf` file** as above.
3. **Commit and push the branch** — the MR request covers that push, not a
   later one.
4. **Create the MR** with `glab mr create`, following
   `skill://mr-management`: `papanito` as assignee and reviewer, labels from
   the project's own set, and a title in the commit-message format.
5. **Then stop.** Report the MR URL. Merging is the user's action.

## Repository creation interview (mandatory)

Before creating a repo, ask:

- **Personal or group?** Personal repos use the `papanito` prefix; group repos
  go under a named GitLab group. Ask which.
- **ACL configuration?** Access levels differ per repo (public, internal,
  private, shared with named groups). Ask which preset to apply.
- **Mirror to GitHub?** If yes, add `github = { org = "wyssmann" }` and keep
  GitLab primary, so the mirror is created in the GitHub `wyssmann`
  organization.
