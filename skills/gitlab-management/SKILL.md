---
name: gitlab-management
description: GitLab work beyond merge requests — issues and their assignment, comments that render, CI jobs and runner tags, releases and their pushes, and repository creation through Terraform only.
---

# GitLab Management

Covers the surface around a merge request: issues, pipelines, releases and the
repositories themselves. Merge requests live in
`skills/mr-management/SKILL.md`.

## Host first

Inspect the origin before acting — `git remote get-url origin` — and use `glab`
for GitLab and `gh` for GitHub. Never assume the host.

## Issues

- **Every issue you create is assigned to `papanito`** (`--assignee papanito`).
  That default needs no confirmation and overrides any rule that says an
  assignee may only be added when asked.
- **Labels come from the project's own vocabulary** (`glab label list`), never
  from another project and never invented.
- **Log time on GitLab issues** as the work happens:
  `glab issue note <id> --message "/spend 30m"`.
- One concern per issue. Two defects in one issue means one of them is never
  fixed.

## Writing a comment

- **Compose the body in a single-quoted heredoc and send it as one field.** That
  is the only shape that survives: the heredoc expands nothing, so backticks,
  `$` and quotes stay as written, and the field carries real newlines.

  ```bash
  body=$(cat <<'EOF'
  **Built on `factory/5`** — https://gitlab.com/…/merge_requests/8

  Pipeline `3192228721` (build, test) passed.

  **Checks**

  - `npm ci`
  - `npm test` — 115 tests

  **Assumptions**

  - the release is not cut here: the version stays 1.1.0
  EOF
  )

  glab issue note 5 --message "$body"
  ```

  Through the API it is `--data-urlencode "body=$body"`, never a quoted or
  `\n`-escaped body: GitLab stores what you send, so a JSON-encoded string
  arrives as a leading `"` and literal `\n`, and the issue shows one unreadable
  line instead of a formatted comment.
- **Read it back** before moving on — `glab api
  "projects/<enc>/issues/<id>/notes?per_page=1" | jq -r '.[0].body' | head -5`.
  A leading quote or a literal `\n` means delete the note and post it again.
- **Structure beats a paragraph.** Lead with one bold line saying what the
  comment is (the verdict, the hand-over, the build stopped), then one section
  per axis — checks, assumptions, what failed — a blank line between them, and
  **one item per list line**. A `;`-separated run-on forces the reader to read
  everything to find the one item that concerns them.
- **Bold section labels, not `##` headings**, so the comment does not compete
  with the issue title. Reach for `##` only in a long report whose sections would
  otherwise blur together.

## CI pipelines

- **Run Linux jobs on the homelab runner.** Every Linux job in `.gitlab-ci.yml`
  sets `tags: [homelab]`. Never leave a job untagged and never tag one
  `saas-linux-*` unless the user explicitly asks for a hosted runner: GitLab
  matches a job only to a runner carrying **every** tag, so an untagged job waits
  while the homelab machine idles.
- Windows and macOS jobs keep their hosted tag (`saas-windows-medium-amd64`,
  `saas-macos-medium-m1`); state that exception in a comment.
- Before relying on the tag, confirm the runner is assigned and online for the
  project: `glab api "projects/<owner>%2F<repo>/runners"`. Otherwise every job
  stays pending with "no runners online".
- **`script` entries must be plain strings.** A single quoted item such as
  `- echo "key: value"` parses as a mapping; quote the whole item
  (`- 'echo "key: value"'`). Validate after editing:

  ```bash
  python3 -c "import yaml; [print(n, [type(i).__name__ for i in (j.get('script') or []) if not isinstance(i, str)]) for n, j in yaml.safe_load(open('.gitlab-ci.yml')).items() if isinstance(j, dict)]"
  ```

  Expect no output.

## Releases

- **A release is not a push authorization.** `/do-release-gitlab` asks before
  pushing the release branch and the tag, and that answer covers that single
  push — see `skills/commit-management/SKILL.md` (*Pushing*).
- The release MR carries `maintenance::release`, or `release` where that is the
  project's label.
- When a release ships without optional elements of its issue, open a follow-up
  issue with the remaining work. The release MR lists that issue under
  `References` and still closes the original with `Closes`.

## Repositories

**Never create, rename or reconfigure a repository with `glab`.** Not
`glab repo create`, not the API, not the UI, and not as a verification step
either — confirm the result from Terraform. Repositories are managed with
Terraform in `wyssmann/infrastructure/tf-gitlab` (`tf-scm`), connected to
Terraform Cloud: there is no manual `plan` or `apply`. A change is a
`repos_*.tf` commit, pushed to a branch and applied on merge to `main`.

### Defaults

- **Topics / labels:** pick a small set of relevant topics (or project labels).
  Do not leave a new repo without discoverability metadata, and do not invent
  unrelated tags.
- **Primary repository:** GitLab is always primary; GitHub is the mirror.
- **GitHub mirrors:** a Wyssmann mirror lives under the GitHub `wyssmann`
  organization — `github = { org = "wyssmann" }`. Never set
  `primary_repo = true` unless the user explicitly makes GitHub primary.
- **No GitLab pull mirror:** for a GitLab-primary repo set
  `gitlab = { group_name = "…", pull_mirror = false }`. The `true` default is
  legacy; a new repo opts out so GitLab is never a mirror of GitHub.
- **Access:** ask for the ACL preset (`public-build`, `public-minimal`,
  `private-build`, …) before writing the entry.

### Workflow

When asked to create a repo, change its settings or add a branch rule:

1. **Edit the `repos_*.tf` file** that owns the repo, using the GitLab provider
   from the Registry. Hand off to `skill://terraform-platform-engineer` for HCL
   standards.
2. **Commit to the branch you are on** — no new branch or worktree unless the
   user asks (`skill://commit-management`).
3. **Push only when the user asks.** The change applies on merge to `main`, and
   one push covers that push alone.
4. **Never `terraform import` or `terraform apply` manually** unless explicitly
   asked. If a resource exists in GitLab but not in Terraform, surface the drift
   and ask before touching either side.

### Explicit request: worktree + MR

1. **Create a worktree** in `tf-scm`.
2. **Edit the `repos_*.tf` file** as above.
3. **Commit and push the branch** — the MR request covers that push, not a later
   one.
4. **Create the MR** with `glab mr create`, following `skill://mr-management`:
   `papanito` as assignee and reviewer, labels from the project's own set, and a
   title in the commit-message format.
5. **Then stop.** Report the MR URL; merging is the user's action.

### Creation interview (mandatory)

Before creating a repo, ask:

- **Personal or group?** Personal repos use the `papanito` prefix; group repos go
  under a named GitLab group.
- **ACL configuration?** Access levels differ per repo (public, internal,
  private, shared with named groups). Ask which preset to apply.
- **Mirror to GitHub?** If yes, add `github = { org = "wyssmann" }` and keep
  GitLab primary, so the mirror is created in the GitHub `wyssmann`
  organization.
