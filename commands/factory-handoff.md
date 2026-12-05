---
description: Hand an issue to the software factory — verify the merged spec, add the factory label, wake the conductor.
agent: build
---

Load and follow the `factory-handoff` skill for this request:

```text
$ARGUMENTS
```

Verify in this order: the issue is open, its `Spec:` line points at a file that
exists on the default branch, and no phase label is running. Then add `factory`
and say whether the five-minute timer or an immediate wake will pick it up.
