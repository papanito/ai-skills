---
description: Cut a release — bump the version according to SemVer, tag the repository, write a commit-derived CHANGELOG plus separate end-customer release notes, publish the Release, and — only when explicitly asked — open an MR/PR. Never merge it.
---

## User Input

```text
$ARGUMENTS
```

You **MUST** consider the user input before proceeding (if not empty). `$ARGUMENTS` may contain:

- A bump level: `major`, `minor`, or `patch` (e.g. `/do-release-gitlab minor`)
- An explicit target version (e.g. `/do-release-gitlab 2.4.0` — must start with a digit)
- Optional free-text notes to include in the release notes

If empty, auto-detect the bump level from the commits since the last tag (step 3).

## Skill Scope Guard

This command is **self-contained**. While executing it, do NOT invoke,
load, or follow ANY skill — including `antigravity-maintainer-batch-release`
(which targets `sickn33/agentic-awesome-skills`, an unrelated repository).
Every requirement for this flow is defined in this file and in the
repository's `AGENTS.md`. All steps operate only on the current checkout
and its origin remote.

## Goal

Produce a complete, traceable release with THREE distinct artifacts:

1. **CHANGELOG.md** — developer-facing, generated AUTOMATICALLY BY THE
   PIPELINE (git-cliff job on tag pipelines) from conventional commits.
   The `/do-release-gitlab` flow does NOT edit it manually.
2. **Release notes** — end-customer-facing prose: what is new or better for
   the USER, written in plain language, no commit types or internals.
3. The version bump carried by an annotated tag + an OPEN MR/PR — **the MR is
   always part of a release** (owner directive 2026-11-11) — with the release
   notes published on the tag itself (GitLab/GitHub Release).

## Workflow

1. **Preflight**
   - Verify the working tree is clean (`git status --porcelain`); abort with
     the offending paths listed if not.
   - **Branch gate (user directive 2026-08-28): NEVER work on `main` unless
     explicitly instructed to do so.** If the current branch is `main` (or
     the default branch), STOP and ask the user which branch to use — do not
     cut the release on `main` without explicit instruction. If no release
     branch exists, ask what to do (e.g. create `papanito/release-v<next>`)
     before proceeding.
   - Determine the default branch and remote host from
     `git remote show origin` (GitLab → use `glab`; GitHub → use `gh`;
     abort with a clear message when neither CLI is authenticated).
   - Find the latest tag: `git describe --tags --abbrev=0` (fall back to the
     initial commit when no tag exists).

2. **Collect history**
   - List every commit since the latest tag:
     `git log --no-merges --format='%h %s' <last-tag>..HEAD`
   - Parse Conventional Commit types from subjects (`feat`, `fix`, `perf`,
     `refactor`, `docs`, `ci`, `chore`). Breaking changes are commits whose
     body contains `BREAKING CHANGE:` or whose subject has a `!` before the
     colon.

3. **Decide the next version** (SemVer, MAJOR.MINOR.PATCH)
   - If `$ARGUMENTS` names an explicit version, validate it with a strict
     regex and use it.
   - Otherwise pick the level:
     - breaking change present OR `feat` removed public behavior → `MAJOR`
     - any `feat` commit → `MINOR`
     - otherwise (only fixes/chore/docs) → `PATCH`
   - Compute `next = last-tag version + level`. State the decision and the
     reasoning in one line before continuing.
   - If nothing releasable changed since the last tag (no commits), report
     that and stop.

4. **Bump the version**
   - Update `package.json` (`version` field) via
     `npm version <next> --no-git-tag-version --no-commit-hooks` so every
     manifest stays consistent. If additional files carry the version
     (search `grep -rn "<old-version>" --include='*.{json,toml,yml}'`
     excluding node_modules/dist), update them too and list what changed.
   - When the project has no `package.json`, ask where the canonical version
     lives instead of guessing.

5. **Release notes** (end-customer-facing) — a SEPARATE artifact, saved to
   `release-notes/v<next>.md`:
   - Audience: event organizers using the product. Plain language, benefit-
     oriented ("You can now drag guests directly between tables"), NOT
     "feat(planner): add drag pipeline".
   - Include ONLY what a customer can observe: new capabilities, visible
     improvements, fixed annoyances, breaking behavior they must adapt to.
     EXCLUDE chores, refactors, CI, dependency bumps, internal renames —
     unless they change something the customer notices.
   - Structure: one short intro line, then `### New`, `### Improved`,
     `### Fixed`, and (only if present) `### Please note` for breaking/
     behavioral changes. Bullets over prose; no commit hashes, no issue IDs,
     no jargon.
   - NEVER paste commit subjects verbatim; rewrite each entry from the
     user's perspective. User-supplied free-text notes lead the section.
   - If genuinely nothing changed for end customers, say so explicitly in
     one line instead of inventing content.
   - **Date frontmatter (required)**: the file MUST start with
     `---\ndate: <YYYY-MM-DD>\n---\n` where the date is the release creation
     date (today, matching the tag being created). The release notes page
     renders this date next to the version; without it the page falls back
     to the file's git/mtime date, which is wrong for backfilled files.

6. **Commit, tag and push — the command's one autonomous push**
   - **Rebase onto the default branch FIRST** (owner directive 2026-11-11):
     `git fetch origin` then `git rebase origin/<default>` (the branch detected
     in step 1). The branch that reaches the remote must be current with main,
     so the MR can merge cleanly. A conflict STOPS the release: report the
     conflicting paths and both sides, and never resolve by discarding either
     side silently. If the rebase moved an existing release commit, re-anchor it
     last and re-cut its tag (see *Re-cutting an unreleased version*).
   - **Verify locally AFTER the rebase and BEFORE anything is staged.** In this
     checkout, run the project's own gates — at least `npm run build` and
     `npm test` when those scripts exist. Both MUST pass. A failure stops the
     release here: do not commit, do not tag, and report the failing suite.
     Record the exact result (test counts, build) in the final report. Running
     them only in CI, or trusting a previous run from another checkout, does
     not satisfy this.
   - Stage only the touched version files and `release-notes/v<next>.md`.
   - Commit: `chore[release]: Release v<next>` (the capitalised subject is what
     commitlint's sentence-case rule accepts; `v<next>` alone is rejected).
     Do NOT reference an issue in this commit.
   - Tag: `git tag -a v<next> -m "Release v<next>"`.
   - **Push — this is THE exception to the no-push rule** (owner directive
     2026-11-11): invoking `/do-release-gitlab` authorizes exactly this push of
     the release branch and its tag. Push them together:
     `git push origin HEAD --follow-tags`. A branch whose history was rewritten
     (consolidated, re-cut) uses
     `git push --force-with-lease origin HEAD --follow-tags` — never a bare
     `--force`. No other flow and no later run inherits this permission.

7. **Publish the Release and open the MR/PR — always**
   - **Never merge — nor approve, nor enable auto-merge** (owner directive
     2026-11-11). This flow ends at the pushed tag, the published Release, and
     (when asked) the open MR/PR. Report the MR/PR URL and its pipeline state,
     then stop: merging is the user's action (see
     `skills/mr-management/SKILL.md`).
   - **The MR/PR is ALWAYS opened** (owner directive 2026-11-11): every release
     run creates it. "Finished" means committed, pushed, tagged, Release
     published, and the MR/PR open — never just pushed.
   - Source branch = current branch, target = the default branch detected in
     step 1.
   - **The MR/PR MUST close every issue this release implements** (owner
     directive 2026-10-28). Collect the issue ids from the commits since the
     last tag — `Closes #N` and `Refs #N` in their bodies — de-duplicate them,
     and keep only those still OPEN on the tracker: an already-closed issue is
     not re-closed and must not be listed. Append the set to the MR/PR
     description as its own block, one directive per issue, because that is the
     pattern GitLab and GitHub act on at merge:

     ```text
     ## Closes

     Closes #467
     Closes #504

     ## References

     Refs #526
     Refs #527
     ```

     Rules for the block:
       - Derive the ids from THIS release's commits, never from the tracker's
         open list: an unrelated open issue must not be closed by a release.
       - `Closes` means the release IMPLEMENTS the issue. An issue this work
         touches but cannot close yet — a follow-up, a partially addressed
         item, or a follow-up issue created during the work — MUST be listed as
         `Refs #N` in the same description. Both lists are mandatory when both
         exist; neither is ever dropped for brevity. An issue that is only
         unrelated context is neither closed nor referenced.
       - If no issue ids are found, state that in the response; never invent
         one.
       - The block belongs to the MR/PR description only. The release notes
         file and the published Release stay customer-facing prose — a
         `Closes` line there closes nothing and reads as noise.
       - **Closing happens AT MERGE by default, and only the owner merges**
          (owner directive 2026-11-11). A `Closes #N` line is the merge-time
          mechanism: it closes nothing during the run, so an unmerged release
          legitimately leaves its issues open. Say so in the report instead of
          treating it as a missing step.
       - **When the invocation explicitly asks to close them** (for example
          `/do-release-gitlab --close-issues`, or "close the issues" in free
          text), close exactly the still-open issues this release implements —
          the `Closes` set, after the tag exists. For each: add one note naming
          the version, the Release URL and the MR/PR URL, then
          `glab issue close <id>` / `gh issue close <id>`. Keep the `Closes #N`
          lines in the MR/PR description so the merge-time link stays. Never
          close a `Refs`-only issue, an unrelated issue, or one the release
          does not implement, and never change state when the request is
          absent.
   - Title: `Release v<next>`; description = the END-CUSTOMER release notes
     from step 5 followed by BOTH blocks above — the issues it closes and the
     issues it references (the changelog stays in the repo, not the MR body).
   - Compose the description into a temp file (notes + closing block) and pass
     that, so neither half is lost to shell quoting.
   - **Labels travel with the issues the MR carries.** Read the `Closes` set and collect each issue's labels, dropping `factory` and `factory::*` (they are the factory's workflow state, not the change's classification). Add the release label to that union and pass it as one comma-separated list.
   - GitLab (only when the MR was requested): `glab mr create --title "Release v<next>" --description "$(cat <composed file>)" --label "<release label>,<issue labels>" --assignee papanito --reviewer papanito`. A release MR always carries a release label: use `maintenance::release` where the project or its group defines it, otherwise `release`, and create `release` for the MR only when neither exists.
   - GitHub (only when the PR was requested): `gh pr create --title "Release v<next>" --body-file <composed file> --label "<release label>,<issue labels>" --assignee papanito --reviewer papanito`.
   - Publish the release ON the tag so customers find the notes there too:
     GitLab: `glab release create v<next> --notes-file release-notes/v<next>.md`
     GitHub: `gh release create v<next> --title "v<next>" --notes-file release-notes/v<next>.md`
   - Print the resulting MR/PR and Release URLs.

## Guardrails

- NEVER work on `main` unless explicitly instructed to do so (user directive
  2026-08-28). If no branch exists for the task, ask the user what to do
  before proceeding. This applies to the release flow too: the release
  commit and tag must live on a non-default branch (e.g.
  `papanito/release-v<next>`) unless the user explicitly says otherwise.
- **A tag may be re-cut ONLY while its release is unreleased on the default
  branch** (owner directive 2026-10-28). The precondition is both: the release
  MR/PR is still unmerged, and the tag exists only on the release branch — never
  on the default branch, never on a merged release. Once merged, tags are
  immutable. The re-cut procedure is in *Re-cutting an unreleased version*.
- NEVER bypass commit hooks (`--no-verify`) except `npm version`'s internal
  tag/commit, which is disabled above.
- **The project's build and test suite MUST be run LOCALLY in this checkout
  before the release commit and tag, and MUST pass.** This is a precondition,
  not a best-effort check: a failing suite stops the release, and a tree whose
  tests were not run locally is never tagged. CI is an additional gate, not a
  substitute.
- All commands MUST run against the actual repo state; never fabricate
  versions, dates, or changelog entries.
- **Merge never happens here** (owner directive 2026-11-11). No `glab mr merge`,
  no `gh pr merge`, no auto-merge, no approval — even when the user asks. The
  release is complete with the tag, the Release, and the open MR/PR; the merge
  is the user's action.
- **Never close or change issues autonomously** (owner directive 2026-11-11).
  The MR/PR's `Closes #N` lines apply at the owner's merge; the run itself only
  references them. Closing an issue is never the agent's act.
- **A release branch is ALWAYS rebased onto the latest default branch before
  it is pushed** (owner directive 2026-11-11): the pushed branch must be current
  with `main` so the MR merges cleanly, and the gates run AFTER the rebase. A
  rebase conflict stops the release and is reported — never resolved silently.
- **The release command is the ONLY autonomous push AND MR creation** (owner
  directive 2026-11-11). A `/do-release-gitlab` invocation authorizes its single
  push of the release branch and tag — and the force-with-lease and remote tag
  replacement a re-cut needs — and the creation of its MR/PR, but nothing else:
  no other flow, no other branch, and no later invocation inherits the
  permission. Every push and every MR/PR outside this command still needs the
  user's fresh request for that single action.
- **A release MR/PR always closes the issues it implements** (owner directive
  2026-10-28). The ids come from the commits since the last tag, not from the
  tracker's open list; an already-closed or merely-referenced issue is never
  listed as `Closes`. Step 7 defines the block.

## Re-cutting an unreleased version

**Trigger — the user pushes more changes to the related branch** (owner
directive 2026-11-11): when the release branch receives more commits after the
release commit, the release MUST be re-cut — the same version, the release
commit moved to the new head, the notes updated with what the new commits make
visible to customers, and the tag, the Release and the MR body refreshed. The
same applies when the mandatory rebase onto the default branch moves the
release commit: the tag is re-cut onto the new head. The command's push
authorization covers this re-cut's force-with-lease and its remote tag
replacement. This is what makes the release branch safe to keep working on
after a cut: the next run never leaves a stale tag behind.

Permitted only under the precondition above (MR unmerged; tag not on the default
branch). A release whose tag already sits on `main` is never touched.

1. **Re-run the local gate.** Build and tests must pass in this checkout before
   anything is re-tagged. A re-cut is still a release.
2. **Rebuild the history you want to tag.** If the fix that prompted the re-cut
   landed after the release commit, re-order so the release commit is last (e.g.
   `git reset --mixed <feature-tip>`, commit the fix, update the notes, then
   commit `chore[release]: Release v<next>`). Force-push the release branch with
   `git push --force-with-lease origin HEAD` — never a bare `--force`. This push
   belongs to the command's own authorization, not to a later run.
3. **Withdraw the draft release and the tag.** The Release object goes first so
   no page is left pointing at a tag that no longer exists:
   `glab release delete v<next> --yes` (GitHub: `gh release delete v<next> --yes`),
   then `git push origin --delete v<next>` and `git tag -d v<next>` — the remote
   deletion needs its own explicit go-ahead.
   If the project protects `v*` tags, git answers "Protected tags cannot be
   updated" — delete through the API instead
   (`glab api -X DELETE "projects/<id>/repository/tags/v<next>"`), push the
   re-created tag, and leave the protection in place. Never disable a tag
   protection rule to get a re-cut through.
4. **Re-create the annotated tag on the new head** and push it with the branch:
   `git tag -a v<next> -m "Release v<next>"` ·
   `git push origin HEAD --follow-tags`.
5. **Re-publish the release and refresh the MR body** from the (possibly updated)
   `release-notes/v<next>.md`, so the tag page, the release and the MR all state
   the same notes. Update the MR description with `glab mr update <iid>
   --description "$(cat <notes without frontmatter>)"`.
6. **Report the re-cut**, naming what changed since the withdrawn tag.

## Done When

- [ ] The branch was rebased onto the latest default branch before its push
      (conflicts stop the release and are reported)
- [ ] Build and tests were run LOCALLY in this checkout, AFTER the rebase, and
      passed before the tag (the result is reported)
- [ ] Version bumped everywhere it appears and committed
- [ ] No manual CHANGELOG edits were made — the pipeline's git-cliff job
      regenerates it on the tag
- [ ] Annotated tag `v<next>` created, and the branch + tag pushed by the command
      (its one autonomous push)
- [ ] End-customer release notes exist at `release-notes/v<next>.md`,
      written in customer language (no commit subjects pasted verbatim)
- [ ] MR/PR ALWAYS opened with those release notes as description **and a
      `Closes #N` line for every implemented issue that is still open** (they
      apply at the owner's merge — the run closes nothing), URL reported —
      never merged, approved, and no issue state changed by the run
- [ ] A Release published on the tag carrying the same notes
- [ ] Issues left open for the merge, or — only when the invocation asked for
      it — every implemented still-open issue closed with a release/MR note
      (nothing else changed state)
