---
name: investigate-issue
description: "Investigate a bug report or staging failure without changing code: reproduce it, isolate the cause with evidence, and record the findings in the issue tracker."
---

# Investigate an Issue

A report is a **claim about a running system**. The job is to make that claim
true or false and to name the mechanism with evidence — never to fix it. This
protocol is read-only by construction: it produces a written finding and an
issue, not a diff.

## WHEN TO USE

- A defect report ("cannot change X on mobile", "staging shows the wrong Y").
- "Have a look", "check locally", "reproduce", "why does Z happen".
- Triage of an existing issue before anyone commits to a cause.
- A fix attempt that failed and nobody knows why.

## WHEN NOT TO USE

- The request already includes "fix it" — investigate first, then implement as a
  separate, explicit step.
- Code review, security review, performance analysis, or feature design; they
  have their own protocols.
- The report is really a feature request or a design question.

## HARD RULES

1. **No code changes.** No source edits, no dependency bumps, no config
   "quick fixes". If a fix looks obvious, write it into the finding as a
   suggested direction — do not apply it.
2. **Never touch tests to make a symptom disappear.** E2E suites and their
   harness are a gate; changing them changes what is allowed to ship. If a
   test asserts the broken behaviour, say so and name the assertion.
3. **Never close, reopen, relabel, or reassign an existing issue** unless
   explicitly told. A merge closes what the merge closes; an investigator does
   not. A *new* issue or MR it creates still follows the default: assigned to
   `papanito`, and reviewer `papanito` on an MR.
4. **Evidence over inference.** "Probably", "could be", and "should work" are
   not findings. Every claim in the report is backed by a request/response, a
   stored value read back, a log line, or a code path with file:line.
5. **The reporter names a symptom, not a cause.** The entity they point at may
   not be the entity in the code. Check the premise explicitly and say so when
   it is different ("the header date and the details date are the same field").
6. **"Not reproduced" is a valid result**, provided it states what was tried,
   at which build, viewport and data state, and what would change the verdict.
7. **Do not guess the stack.** Read the repository's own `AGENTS.md`, runbook,
   `E2E.md`, package scripts and deploy docs. Use its documented dev stack and
   fixtures; never invent a test harness the repo does not have.

## PRE-FLIGHT

Before running anything:

1. **Restate the report as a falsifiable claim.** "On a phone, changing the
   event's date is not persisted" — not "the date picker is broken".
2. **Name the surface and modality.** Screen, route, role/permission, viewport,
   input (touch/keyboard/native picker), and the build actually under test
   (commit, tag, or deployed version).
3. **Locate the repo profile.** Where the app starts, how it seeds data, how to
   authenticate locally, what the e2e gate covers, and which tracker it uses.
4. **Search the tracker first.** An existing issue gets an update, not a
   duplicate. Quote the issue number in the finding.
5. **Define "working".** The same path with a case that is known good (another
   event, another viewport, another role) is the control.

## PROCEDURE

### 1. Read the path before you run it

Trace the report from the surface to storage and back, and write the hypothesis
as a chain: **input → handler → request → server guard → storage → render**.
Each link is something that can be checked. This is where "two writes for one
gesture", "a stale revision", or "the value is derived and never stored" become
visible — none of them is visible from the UI alone.

### 2. Reproduce in the product, at the reported surface

- Start the repo's own stack; use the real database and the real server.
- Drive a real browser at the reported viewport. Touch emulation and a mobile
  user agent are cheap; say when the difference is only emulated.
- A native OS picker cannot be driven by automation. Drive the same DOM event
  the picker fires (`input`/`change` then `blur`) and **state that limitation** —
  do not claim you exercised the native control.
- Do not "reproduce" against a mocked transport; a mock proves the mock.

### 3. Instrument the boundary

Capture, at minimum:

- every request the interaction produces: method, URL, payload, status,
  response body, in order;
- the stored state before and after, read back through the API or the database —
  not from the UI;
- console errors and the browser's own state (element under the pointer,
  computed size, `readonly`/`disabled`, input type).

The order of requests and the revision/etag each carries is often the defect.
One user gesture that produces two writes is a warning sign on its own.

### 4. Isolate, link by link

For each link: does it receive what the previous link sent? Prove the negative
too — a candidate cause that was checked and cleared is part of the finding
("layout: the control is hit-testable, 292×42 px"; "server: a single request
with both fields is accepted"). A viewport difference is a **clue**, not a cause;
chase what differs at that viewport (modality, breakpoint, picker, timing).

### 5. Check the reporter's premise

Say plainly whether the thing the reporter is looking at is the same thing the
code changes: the same stored field, the same request, the same revision. A
report can be right about the symptom and wrong about the entity.

### 6. Classify the outcome

- **Confirmed, mechanism known** — the finding names the link that breaks.
- **Confirmed, cause unknown** — list what was excluded and what to inspect next.
- **Not reproduced** — say what would change the verdict.
- **Working as designed / misunderstanding** — quote the rule that makes it so.

### 7. Write the finding

Use the template below. Keep the symptom in the reporter's words, then the
mechanism in the code's words.

### 8. Record it in the tracker

- Default: **update the existing issue** (description or a comment). Create a new
  issue only when none matches; one concern per issue, assigned to `papanito`.
- Title names the defect and the surface, not the guessed cause.
- Labels come from the tracker's own vocabulary (read the label list first).
- Include the reproduction, the evidence, the non-causes checked, and the open
  decision (if any).
- Never mark it closed, and never add "Closes/Fixes #N" to a commit that does not
  actually close it — "Refs #N" is the honest link.

### 9. Report back

One paragraph: the claim, the verdict, the mechanism in one sentence, the issue
link, and the list of what was **not** changed. Offer the fix as a next step;
do not start it.

## EVIDENCE STANDARD

A finding is only as good as its weakest claim:

- exact payload → status → response, copied, not paraphrased;
- the stored value read back after the action, and the revision it carries;
- the viewport, emulation and browser engine used;
- timestamps or build identity when the state may have moved;
- each excluded cause with the check that excluded it;
- file:line for the code path, not a directory or a guess.

## FINDING TEMPLATE

```markdown
## Symptom
<the report, in the reporter's words, plus the surface/modality/build>

## Reproduction
1. <numbered steps a second person can follow>
2. ...

## Evidence
<requests/statuses/payloads, stored state before/after, console output>

## Root cause
<the link that breaks, with file:line and why the other links are sound>

## Not the cause (checked)
- <candidate> — <check> — <result>

## Blast radius
<who/where else hits the same path; data already affected>

## Why it escaped
<which test or gate would have caught it, and why it did not>

## Decision needed
<only if the fix is a design/product choice; name the authority>

## Suggested direction (not implemented)
<the smallest correct change, if it is already clear>
```

## ANTI-PATTERNS

- Reading the code and declaring a cause without running the product.
- Reproducing with mocks, then reporting a mock's behavior.
- "Fixing" while investigating, then reporting a finding shaped by the fix.
- Treating a viewport as a cause instead of a clue.
- A duplicate issue, or a new issue when an existing one covers it.
- Claiming a non-cause without the check that cleared it.
- Closing an issue, or a commit that closes it before it is merged.
- Editing a test to match the observed behaviour.

## STOP AND ASK

Stop and ask the user when:

- the investigation needs production data, credentials, or a live customer
  record you are not authorised to touch;
- two different defects fit the report and the wrong one wastes the effort;
- the cause is a design or product rule (the repository's authority decides, not
  the investigator);
- a "fix" would change what a release gate allows to ship.
