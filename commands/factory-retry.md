---
description: Restart a parked factory issue — remove factory::failed, keep factory, confirm first.
agent: build
---

Load and follow the `factory-retry` skill for this request:

```text
$ARGUMENTS
```

Read the last bot comment first. If the failure was environmental (token,
identity verification, runner), say so instead of retrying. Confirm, then
remove only `factory::failed`.
