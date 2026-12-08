# Global Rules

Applies to every session in every repository. The rules themselves live in
skills; this file only routes to them.

## Routing

- **Match the task to a skill by its `description`.** A skill's description is
  advertised on every request and is binding before its body is loaded. With no
  match, answer as a generalist.
- **Enforce a skill's STOP-and-ask.** If it tells you to stop and ask, that
  decision is the user's.
- **Follow the hand-offs a skill names** instead of reading everything.
- **Route verification to a fresh context.** Report what you ran and what it
  printed; do not self-certify a result.

| Task | Skill |
| :--- | :--- |
| Commit, branch, push or worktree decision | `commit-management` |
| Merge request: open, label, hand over | `mr-management` |
| Issue, pipeline, runner, release, repository | `gitlab-management` |
| Markdown and documentation files | `markdown-docs` |
| Where a change belongs, security, comments, AI disclosure | `coding-standards` |
| Repository layout and worktree configuration | `git-worktree-management` |
| Frontend application layout | `frontend-design-templates` |
| `@wyssmann/design-system` work | `design-system-package` |

Repository creation and settings are driven from
`agents/gitlab-repo-management.md`, which `gitlab-management` delegates to.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
