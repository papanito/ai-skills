---
description: Stop the factory on an issue — remove factory, and offer to cancel the running child pipeline.
agent: build
---

Load and follow the `factory-stop` skill for this request:

```text
$ARGUMENTS
```

Find the running child job first, confirm, then remove `factory` and leave the
phase label. State plainly that removing the label does not cancel a job that is
already running.
