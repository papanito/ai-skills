---
name: create-issue
description: "Turn a rough report or idea into a well-formed GitLab issue: interview until the facts and labels are unambiguous, check for duplicates, and create it with glab."
---

# Create an Issue

A tracker entry is a durable artifact: it will be read by someone who has none
of this conversation. The job is to turn a rough report into an issue that is
**specific, reproducible or decidable, and labelled in the project's own
vocabulary** — interviewing the reporter for whatever is missing **before**
anything is created.

## WHEN TO USE

- "Create an issue", "file this", "open a ticket", "add it to the backlog".
- A defect or idea surfaced in conversation and needs to become durable work.
- Work is about to start and should be tracked before it does.

## WHEN NOT TO USE

- The question is still **what is wrong / why** — investigate first (the finding
  becomes the issue body, not a guess).
- The item is a spec, plan or design — those have their own artifacts.
- The same issue exists — comment or link instead of duplicating.
- It is a review note on an MR/PR.

## HARD RULES

1. **Never create before the understanding is confirmed.** This is an
   interview, not a form: ask until the issue is unambiguous, then confirm the
   draft.
2. **One concern per issue.** Two defects in one issue means one of them is
   never fixed.
3. **Labels come from the project's own vocabulary** (`glab label list`). Never
   invent one, never guess a scope suffix, and never copy a label from another
   project.
4. **No guessed cause in the title.** A title names the defect or the desired
   outcome and the surface — "Changing the date on a phone shows a conflict",
   not "The date handler has a stale revision".
5. **Check for duplicates first**, open and closed; link rather than duplicate.
6. **Assign the user, and change nothing else.** Every new issue is created
   with `papanito` as assignee (`--assignee papanito`); that default needs no
   confirmation. Never close, milestone or move an issue unless explicitly
   asked. Creating it — assigned — is the whole action.
7. **No secrets or customer data.** If the item carries personal, security or
   legal detail, ask and mark it confidential.

## PRE-FLIGHT

1. **Resolve the project.** Prefer the current checkout: `git remote -v`, then
   `glab repo view -R <group/project>`. Use `-R` whenever you are not in the
   project root.
2. **Read the label list** (`glab label list`) and note the families actually
   in use — type, surface, severity, compliance.
3. **Check the templates** under `.gitlab/issue_templates/`; if one fits, use it
   (`glab issue create --template <name>`). Otherwise use the shape below.
4. **Search for a duplicate** before drafting:
   `glab issue list --search "<2-4 distinctive words>" --all` (add
   `--confidential` if relevant). Quote any close match to the user and ask
   whether to update it instead.
5. **Name the kind of item**: defect, enhancement, chore/maintenance, legal or
   security. The kind decides the label family and the body shape.

## THE INTERVIEW

Ask **one question at a time**, each with a recommended answer, and stop the
moment the issue is clear. Do not ask what the conversation already answers.
Restate your understanding every few answers ("so: X, on Y, expected Z, actual
W — right?").

Ask, in this order, skipping what is known:

1. **The one sentence.** "What should the title say?" — propose one and ask for
   corrections.
2. **Defect or change?** A defect states expected vs actual; a change states
   what should be true afterwards and why it matters.
3. **Where?** Screen/route, role or permission, viewport/input (touch, keyboard,
   native picker), and the build under test (staging, production, local).
4. **How would someone else reproduce it — or decide it is done?** Steps for a
   defect; acceptance conditions for a change.
5. **Who is affected, and how badly?** Blocks a release / degrades the work /
   cosmetic. This decides severity, not the reporter's wording.
6. **Workaround and scope (defect).** How can the job still be done? Where else
   does it reproduce — other environment, configuration or version — and what
   was checked and is clean? If it reproduces nowhere, only a preventive action
   can be validated later.
7. **Environment details (defect).** Version, OS/architecture, dataset (empty or
   a customer copy), timezone, locale; plugins or drivers; device models with
   firmware where hardware is attached.
8. **Type and area.** Which label family fits; for a feature, which area
   (`feature::orders`, `feature::payment`, …).
9. **Relations.** Existing issues, MRs, ADRs or specs this depends on.
10. **Decision needed?** If the fix is a product/design call, name the authority
    and record the question in the issue instead of deciding it here.
11. **Confidential?** Customer data, security, legal or an unreleased incident.

**Stop when all are true:** the claim is falsifiable or the outcome decidable; a
second person could reproduce or accept it; the kind and labels are decided;
the workaround and the scope are recorded; it is one concern.

If the answers do not converge, or contradict each other, say so and offer two
or three candidate statements to choose from rather than guessing.

## DRAFT, CONFIRM, CREATE

1. Draft the **title** (aim for ≤ 72 characters, no guessed cause) and the
   **body** in the shape below (or the project's template).
2. Present the draft with **the chosen labels and why each** ("bug::functional —
   the save is refused; bug::mobile — reproduced at phone width").
3. Ask for confirmation. Create only after "yes" — unless the user already said
   "just create it", in which case create and report the URL.
4. Create it:

   ```sh
   glab issue create -R <group/project> \
     -t "<title>" -d "$(cat /tmp/issue.md)" \
     -l "bug::functional,bug::mobile" \
     --assignee papanito --yes
   ```

   Add `--confidential`, `--linked-issues` or `--milestone` only when asked or
   clearly justified.
5. **Report the URL, the labels and the assignee.** Do not close or move it
   afterwards.

**GitHub variant** (`gh`): same interview and shape;
`gh issue create --title "<title>" --body-file <file> --label "bug" --assignee papanito`,
with labels read from `gh label list`.

## ISSUE SHAPE (when no template exists)

```markdown
## What happens
<the actual behaviour, and what was expected instead; the error text is copied
 here, so it stays searchable>

## Where
<surface/route, role, viewport/input, build or version>

## Steps to reproduce (defect)
1. <step>
2. <step>

## Scope (defect)
- Also reproduces: <environment, configuration or version>
- Not affected: <what was checked and is clean>
- Worst consequence: <what this makes possible if it is not fixed>

## Workaround
<how the job can still be done, or "none known">

## Environment (defect)
<version, OS/architecture, dataset, timezone, locale; plugins or drivers;
 devices with firmware where hardware is attached>

## Outcome / acceptance (change)
- <what is true when this is done>

## Impact
<who is affected, and how badly>

## Notes
<related issues/MRs/ADRs; the decision needed, if any; suggested direction —
 explicitly not a commitment>
```

## DEFECT DOSSIER

A defect report is read later, by someone without this conversation, and often
by someone without the reporter's environment. Keep it usable:

- **The error text goes in the body.** A screenshot supplements it; it never
  replaces it, because an image cannot be searched.
- **Reduce to the shortest reproduction** a developer can run without the
  reporter's environment, dataset or the test case that found it.
- **One example is not a report.** Say where else the defect occurs, where it
  was checked and does not, what could not be checked, and whether older
  versions were affected.
- **Attachments are additions** — logs, the data that reproduces it, a short
  video when words are not enough. Name them as unique references and explain
  them in the body.
- **Not reproduced is a finding.** Write what was tried and say that only a
  preventive action can be validated, not the fix.
- **The summary outlives the tracker.** It may end up in release notes or a
  regulatory submission: describe the defect without implying a critical
  failure that is not there. Prefer the team's glossary term ("performance
  issue") over a loaded one ("delay") when nothing was delayed.

## LABELS

- Read `glab label list` first; pick from it and state the reason for each.
- Families usually present: `bug::*` (functional, mobile, ux, performance,
  transient), `feature::*` / `feature:*` (area), `maintenance::*` (refactor,
  pipelines, dependency), `ux::*`, `type::*` (gdpr, legal), `legal::*`,
  `security::*`, and release-only labels (`maintenance::release`, `release`).
- Use a **release label only for release work**. A normal issue gets its type
  label, not a release label.
- If nothing in the vocabulary fits, say so and ask whether a label should be
  added — do not invent one.

## ANTI-PATTERNS

- Creating the issue while the title still contains "something" or "broken".
- Asking the reporter to write the body, or dumping a ten-question form.
- Guessing the cause and freezing that guess into the title.
- Copying labels from another repository because they "look right".
- Opening a duplicate of an issue that the duplicate search just found.
- Filing two defects as one issue, or one defect split across three.
- A screenshot as the only record of the error message.
- Reproduction steps that need the reporter's environment, dataset or test case.
- Reporting a single failure without checking where else it holds.
- A summary that reads as a critical failure when the behaviour is merely slow.
- Attaching logs or customer data without saying what they contain.
- Adding a milestone or due date nobody asked for, or creating an issue that is
  not assigned to `papanito`.
- Closing, relabelling or "resolving" an issue in the same breath as creating it.

## STOP AND ASK

Stop and ask when:

- the report is ambiguous enough that two different issues fit;
- it needs a customer record, credential or confidential detail you were not
  given;
- the fix is a design/product decision (record the question; do not decide it);
- the closest issue is closed and the defect may have returned — ask whether to
  reopen that one or file a regression that links it.
