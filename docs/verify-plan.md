# Verify Plan (v0)

The verify plan is a **trusted** YAML file passed via `--config`. It is never read from the candidate patch tree.

## Schema

```yaml
version: 1
name: order-api
commands:
  - name: typecheck
    executable: ./node_modules/.bin/tsc
    args: ["--noEmit"]
    timeoutMs: 60000
  - name: test
    executable: ./node_modules/.bin/vitest
    args: ["run", "--config", "vitest.verify.config.ts"]
    timeoutMs: 120000
```

## Rules

- `executable` + `args` only — **no shell strings**
- Dependency installation is **not** part of verification; Linux `node_modules` are baked into the runtime image via `npm ci`, and patched sources are copied in per attempt
- Each command has an explicit `timeoutMs`
- Commands run sequentially inside the sandbox workdir
- Non-zero exit ⇒ verification `failed` (unless timed out / cancelled / infra)

## Oracle split

| Suite | Config | Visible to repair provider? | Used for |
|-------|--------|-----------------------------|----------|
| Verify | `vitest.verify.config.ts` | Indirectly via structured report | Repair feedback loop |
| Acceptance | `vitest.accept.config.ts` | **No** | Eval scoring only |

Held-out acceptance tests measure whether a final patch is actually correct without letting the repair loop train on those assertions.
