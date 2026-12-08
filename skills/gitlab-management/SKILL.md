---
name: gitlab-management
description: GitLab work beyond merge requests — issues and their assignment, CI jobs and runner tags, releases and their pushes, and repository creation through Terraform only.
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

- **Never create, rename or reconfigure a repository with `glab`, the API or the
  UI.** Repositories are managed with Terraform in
  `wyssmann/infrastructure/tf-gitlab`: a `repos_*.tf` change, pushed to a branch,
  applied by Terraform Cloud on merge. Confirm the result from the Cloud run,
  never by mutating something with the CLI.
- Repository defaults, the creation interview and the ACL presets are owned by
  `skill://gitlab-repo-management`. Load it before touching `repos_*.tf`.
