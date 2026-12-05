---
name: factory-handoff
description: "Hand a GitLab issue to the software factory: verify the spec is merged to the default branch, add the factory label, and wake the conductor (or let the timer pick it up)."
---

# Hand off to the software factory

The hand-off is the one moment the human starts the factory. Two facts must
both be true before anything runs: the spec is on the default branch, and the
issue carries the `factory` label. Everything after that is the factory's.

## WHEN TO USE

- "Hand off #42", "send this to the factory", "label it for the factory".
- A spec is merged and the issue body carries a `Spec:` line.

## WHEN NOT TO USE

- The spec is not on the default branch yet — merge it first; triage reads
  `main`, never a branch.
- The issue is a discussion or a question with nothing to build.
- The issue already carries `factory::triage`, `factory::build` or
  `factory::acceptance` — the factory is working; wait for the verdict.

## HARD RULES

1. **Never set a `factory::*` label.** The factory owns the phase labels; the
   human sets exactly one, `factory`.
2. **The `Spec:` line is the spec.** Read the path from the issue body, never
   infer it from the title.
3. **Verify before labelling.** The file must be readable from the default
   branch; a spec that only exists on a branch is invisible to triage.
4. **One action per request.** Do not push, merge, approve, edit the spec, or
   comment beyond what the hand-off needs.
5. **`factory::failed` does not restart by itself.** The conductor skips that
   label; the restart is removing it while leaving `factory`. Ask first, and
   say that triage will re-run against the default branch.
6. **Removing `factory` stops the issue.** Never remove it unless asked.

## STEPS

1. **Resolve the issue.** From the argument (`#42`, `42`, a URL) or the current
   branch. A missing number is a question, not a guess.
2. **Read it.**
   ```sh
   glab api "projects/$PROJECT_ENC/issues/$IID" \
     | jq -r '.state, (.labels | join(" ")), .description'
   ```
3. **Find the spec.** The line `Spec: features/<issue>-<slug>/spec.md`. Stop and
   report what is missing if there is no such line.
4. **Check the default branch.**
   ```sh
   glab api "projects/$PROJECT_ENC/repository/files/$SPEC_ENC/raw?ref=main" >/dev/null
   ```
   A 404 means the spec is not merged; stop and say so.
5. **Check the phase.** The issue must be open and carry no
   `factory::triage|build|acceptance`. `factory::failed` needs the restart
   question from rule 5 before anything else happens.
6. **Label it.**
   ```sh
   glab issue update "$IID" -R "$PROJECT" --label factory
   ```
7. **Wake.** Normally nothing more: the timer on envy17 picks the label up
   within five minutes. To wake now, run
   `ssh nixos@10.0.0.12 'sudo systemctl start factory-wake.service'` — it needs
   the keyguard approval and passwordless sudo. Never paste or ask for a token.
8. **Report.** The issue URL, the spec path, and what happens next: triage
   answers in minutes, then build, then acceptance; the verdict lands on the
   merge request and the merge stays with the human.

## ANTI-PATTERNS

- Labelling before the spec is merged — triage rejects or asks, and a run is
  wasted.
- Guessing the spec path from the title, or accepting a spec that lives only on
  the branch.
- Adding `factory::build` to "skip triage" — that bypasses the scenarios.
- Removing `factory` "to pause" without saying that it stops the run.
- Blocking on the SSH wake path; the timer is the normal route.
