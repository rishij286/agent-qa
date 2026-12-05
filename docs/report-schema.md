# Report Schema (v0)

AgentQA separates **per-attempt verification** from **workflow termination**.

## VerificationStatus

```ts
type VerificationStatus =
  | "passed"
  | "failed"
  | "timed_out"
  | "policy_violation"
  | "infra_error";
```

## TerminationReason

```ts
type TerminationReason =
  | "verification_passed"
  | "budget_exhausted"
  | "repeated_patch"
  | "infra_error"
  | "policy_violation"
  | "deadline_exceeded"
  | "cancelled";
```

## VerificationReport (per attempt)

- `attempt` — zero-based attempt index
- `baseRef` — immutable git SHA
- `patchHash` — canonical SHA-256 of the normalized patch
- `status` — `VerificationStatus`
- `commands[]` — `{ name, executable, args, exitCode, durationMs, timedOut, stdout, stderr, truncated }`
- `failureClasses[]` — e.g. `compile`, `test`, `timeout`, `policy`, `infra`
- `policyViolations[]` — human-readable policy failures
- `startedAt` / `finishedAt`

Logs are size-capped; streams continue to be drained after the cap.

## WorkflowResult (per run)

- `runId`
- `terminationReason`
- `attempts[]` — ordered `VerificationReport`s
- `usage` — aggregated provider token usage
- `timings` — wall clock for the whole workflow
- `eventsPath` — optional JSONL event log path

## Persistence

- One JSON file per run (`WorkflowResult`)
- Append-only JSONL events: attempt started/finished, policy rejection, provider usage, termination
