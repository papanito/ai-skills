---
name: markdown-docs
description: Markdown and documentation files — README naming, fenced code, tables and headings, the repo's lint config, and the markdownlint run that must pass before a docs commit.
---

# Markdown and Documentation

## Naming

- **Every repository has a `README.md`** at the root, describing purpose,
  structure and usage. No exceptions, and no `readme.md`/`Readme.md` variants.
- **Script level:** `<script_name>.README.md` (`sync_resources.README.md`).
- **Directory level:** `README.md` inside the directory it documents.
- Prose documents keep the repository's naming pattern rather than inventing a
  new one — check the neighbouring files first.

## Linting

The repository ships `.markdownlint-cli2.jsonc`, which enables the default rules
and disables `MD013` (line length) so wrapped prose in tables and frontmatter is
fine.

```bash
npx markdownlint-cli2 "**/*.md"          # whole repo
npx markdownlint-cli2 path/to/file.md    # what you touched
```

Run it over every file you changed before committing documentation. A finding in
a file your change touches gets fixed, and a finding that predates the work still
gets fixed — in its own commit, never waved through.

## The rules that actually bite

- **Tag every fence.** ```` ```bash ````, ```` ```text ````, ```` ```markdown ````
  — a bare fence fails `MD040`.
- **Blank lines around fences, tables and lists** (`MD031`, `MD032`). A fence
  pressed against a paragraph is the most common finding by far.
- **No inline HTML in prose** (`MD033`). A placeholder written as `<harness>` is
  parsed as an element; put it in backticks.
- **No bare URLs** (`MD034`). Wrap them in `<…>` or in a link.
- **One H1 per file**, headings increment by one level, no skipped levels
  (`MD001`, `MD003`, `MD025`).
- **Tables need a delimiter row** and consistent column counts (`MD056`).
- **No trailing whitespace** outside a deliberate hard break (`MD009`); the
  pre-commit hook fails on it anyway.

## Writing for a reader who was not there

Documentation states the current state. No history ("was X, now Y"), no changelog
in a guide, no date stamps — the commit log carries that. Lead with what the
thing does, then the layout, then usage.
