---
description: Create a well-formed GitLab issue — interview for the missing facts, use the project's own labels, confirm, then create.
agent: build
---

Load and follow the `create-issue` skill for this request:

```text
$ARGUMENTS
```

Interview the user until the issue is unambiguous, check for duplicates, show
the draft and labels for confirmation, then create it with `glab` (or `gh` when
the project is on GitHub). Always assign it to `papanito`; never close or
milestone an issue.
