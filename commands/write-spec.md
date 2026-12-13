---
description: Write the factory spec for an issue, commit it and open a merge request for review — problem, solution, user stories, numbered acceptance criteria.
agent: build
---

Load and follow the `write-spec` skill for this request:

```text
$ARGUMENTS
```

Read the issue, write `features/<issue>-<slug>/spec.md` with the section set the factory expects, and include numbered, testable acceptance criteria. Commit the spec once on a `feature/<slug>` branch, push it and open a merge request for review. Do not publish to the tracker, label the issue, or merge.

The merge request is created with the issue's labels (minus `factory` and `factory::*`), `papanito` as assignee and `papanito` as reviewer, and you read it back before reporting the URL — see `skills/mr-management/SKILL.md` (*Opening one*). An MR with an empty label list, no assignee or no reviewer is not handed over.
