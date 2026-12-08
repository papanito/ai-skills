---
name: design-system-package
description: Work on the shared @wyssmann/design-system package — spec in the consuming app's .specify/, implementation and tests in the package repo, dependency bump only through the lockfile CI job.
---

# Shared Design-System Package

`@wyssmann/design-system` is a released package consumed by the frontend apps.
Behaviour is implemented and tested in the package, never in the app that asked
for it.

## Where the work lives

| Artifact | Lives in |
| :--- | :--- |
| Spec, plan, tasks | the consuming app's `.specify/` (e.g. `eventgenie`) |
| Implementation and its tests | `~/Projects/wyssmann.com/design-system` |
| Consumption | the app's `package.json` range |

That repository's own `AGENTS.md` governs the implementation, and its tests own
the behaviour. A spec in the app is the request — never evidence that the
behaviour works.

## Release and consumption

1. Implement, test and release in `~/Projects/wyssmann.com/design-system` —
   tag-driven CHANGELOG, published to the GitLab group npm registry.
2. In the app, change the range in `package.json` as a plain text edit. That
   needs no registry credential, so it is safe on a workstation.
3. **Resolve the lockfile in CI only.** The repository's manual `lockfile` job
   runs `npm install` with the group `NPM_TOKEN`; download its
   `package-lock.json` artifact and commit it.
4. Commit the range change and the downloaded lockfile together.

## Never

- Run a registry install or resolve a lockfile on a workstation — no
  `npm install`, `npm update` or `npm ci` against the group registry.
- Vendor the package source into the app, or patch `node_modules`.
- Commit a `file:` dependency or a local path pointing at the package checkout.
- Trust a cite in an issue or spec that predates an element's move into the
  package. Check the current package source first.
