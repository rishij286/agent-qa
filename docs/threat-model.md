# Threat Model (v0)

## Scope

AgentQA v0 verifies and optionally repairs **candidate patches** against a **controlled repository** (the order-api fixture or similarly trusted apps). Patches are assumed to be **potentially defective AI-generated code**, not arbitrary hostile malware on a shared multi-tenant production service.

Out of scope for v0 hardening: untrusted third-party repositories with malicious `postinstall` scripts already in the base tree, kernel escapes, and hostile Docker daemon compromise.

## Assets

- Host filesystem and credentials (must not be reachable from the sandbox)
- Integrity of verification oracles (tests must not be editable by the candidate patch)
- Correctness of accept/reject decisions and evaluation metrics
- API keys used by the OpenAI repair provider (host-only)

## Trust boundaries

| Component | Trust |
|-----------|--------|
| Host CLI / orchestrator | Trusted |
| Verify-plan YAML (`--config`) | Trusted (host path, outside patch) |
| Base git revision | Trusted |
| Candidate patch | **Untrusted** |
| Code running inside Docker sandbox | **Untrusted** |
| Repair provider output (patch text) | **Untrusted** until policy + `git apply --check` |
| Held-out acceptance tests | Trusted; never fed to the repair provider |

## Threats and mitigations

| Threat | Mitigation |
|--------|------------|
| Patch edits tests / CI / lockfiles to fake green | Strict allowlist: only `src/**/*.ts`, excluding `*.test.ts` / `*.spec.ts` |
| Patch escapes workspace via path tricks | `git apply` path safety + independent changed-path re-validation |
| Untrusted code reaches network | `--network none` |
| Privilege escalation inside container | non-root, `--cap-drop ALL`, `--security-opt=no-new-privileges`, no `--privileged` |
| Resource exhaustion | memory/CPU/PID limits, per-command and workflow deadlines |
| Orphan containers after timeout/cancel | Unique container names; always `docker rm -f` in `finally`; AbortSignal |
| Host env / secrets leak into sandbox | No host env passthrough by default |
| Provider returns incremental/corrupt patch | Full replacement diff vs immutable `baseRef`; Zod validation; `git apply --check` |
| Eval overfitting to feedback tests | Held-out acceptance suite used only for scoring |

## Residual risk

Docker Engine isolation (Desktop or Colima on macOS) is strong enough for local/dev evaluation of defective patches. It is **not** a guarantee against a sophisticated container breakout. Do not expose AgentQA as a public multi-tenant service without a harder isolation boundary (e.g. microVMs) and a revised threat model.
