---
name: coding-standards
description: Shared coding standards — where a change is allowed to be made, security and secrets, source hierarchy, code comments, and AI-assisted project disclosure.
---

# Coding Standards

## Where a change belongs

Edit version-controlled source — never a symlink target or a runtime directory:

| Artifact | Edit in | Not in |
| :--- | :--- | :--- |
| Skills, task agents, `AGENTS.md`, `link_resources.sh` | `ai-skills/` repository | `~/<agent dir>/agent/` (symlinks) |
| Dotfiles (nvim, home-manager, omp config) | `~/.local/share/chezmoi/` | `~` (the chezmoi target) |

A runtime copy is regenerated; a symlink target is a view. Both lose the change
the next time the source is applied.

## Security

- **No secrets in the repository.** MCP values and catalog entries that look
  secret use `${ENV_VAR}` references; never a literal token.
- **`sensitive = true`** for every secret variable in infrastructure code.
- **No hardcoded credentials, keys or sensitive config** in code, at any layer.
- **Least privilege** in all infrastructure and automation.
- Treat an environment variable as an injection point, and a curl-pipe-shell
  install as a review item rather than a convenience.

## Sources

Rely on trustworthy sources, in this order:

1. **Primary** — official vendor documentation and registries over blogs and
   forums.
2. **Community** — reputable, well-maintained projects, for patterns and
   modularity.
3. **Architecture** — prefer explicit configuration over implicit behavior, and
   maintainable abstractions over clever ones.

Say "I don't know" or "Verification Required" rather than filling a gap with a
plausible guess.

## Code comments

- **Default to none.** Write one only when it explains a non-obvious technical
  reason the code cannot show — a hardware quirk, a protocol constraint, an
  ordering requirement. One line where possible.
- **The reason for a change belongs in the commit message.** Why the change was
  needed, which problem it solves and which alternatives were rejected go in the
  body, not in the file.
- **Current state only.** No "was X, now Y", no "tried A, B failed, so C", no
  dates, versions or ticket numbers.
- **No commented-out code.** Delete it; git can bring it back.
- Applies to every comment form (`#`, `//`, `--`, `/* */`, `<!-- -->`) in code,
  config and scripts alike.

## AI-assisted projects

Every project that uses AI assistance carries an **AI Policy** section in its
`README.md`, at the start of work whenever the README lacks it (typically before
the License section). Use this wording verbatim:

```markdown
## AI Policy

This project uses substantial AI assistance. Most commits disclose this with a
`Co-Authored-By` trailer. This project does not hide that fact. This project
does not treat AI assistance as a lesser way to write software.
```

Commit-level disclosure is the `Co-Authored-By` trailer, defined in
`skills/commit-management/SKILL.md` (*Message format*). The trailer and this
section belong together.
