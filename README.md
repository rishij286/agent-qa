# AgentQA

Independent, sandboxed verification (and bounded repair) for AI-generated TypeScript/Express patches.

AgentQA does **not** claim that structured feedback always improves repairs — v0 **measures** that question on a fixed order-management benchmark.

## Why it exists

AI coding agents can produce patches that look plausible but fail types, tests, auth, or inventory invariants. AgentQA sits between the agent and the codebase: apply the patch in a fresh restricted Docker container, run a trusted verify plan, return structured evidence, and optionally loop a pluggable repair provider under strict budgets and an allowlist write policy.

## Quick start

```bash
pnpm install
pnpm build
pnpm test

# Fixture app: npm install + restore nested git history from bundle
pnpm bootstrap:fixture

# Runtime image (requires a Docker engine: Docker Desktop or Colima)
#   colima start   # if using Colima
pnpm build:runtime

# Verify a patch
pnpm agentqa verify \
  --repo ./packages/fixtures/order-api \
  --base-ref HEAD \
  --patch ./packages/fixtures/tasks/B001/initial.diff \
  --config ./packages/fixtures/order-api/verify-plan.yml

# Mock repair loop
pnpm agentqa repair \
  --repo ./packages/fixtures/order-api \
  --base-ref HEAD \
  --patch ./packages/fixtures/tasks/B001/initial.diff \
  --config ./packages/fixtures/order-api/verify-plan.yml \
  --provider mock \
  --mock-script ./packages/fixtures/tasks/B001/mock-repair.json \
  --budget 3
```

OpenAI repair / eval require `OPENAI_API_KEY` (see `.env.example`).

## Monorepo layout

See [docs/architecture.md](docs/architecture.md). Contracts: [threat model](docs/threat-model.md), [patch semantics](docs/patch-semantics.md), [verify plan](docs/verify-plan.md), [reports](docs/report-schema.md), [evaluation](docs/evaluation-protocol.md).

## Benchmark

One Express **order-api** fixture with tasks B001–B010 (compile error, validation, pagination, discount, await, auth, inventory, regression, plus two correct patches for false-reject measurement).

Eval configs: `initial`, `single_shot`, `budget_matched`, `agentqa` — scored with held-out acceptance tests.

```bash
pnpm agentqa eval \
  --tasks ./packages/fixtures/tasks \
  --repo ./packages/fixtures/order-api \
  --config ./packages/fixtures/order-api/verify-plan.yml \
  --accept-config ./packages/fixtures/order-api/accept-plan.yml \
  --configs initial,agentqa \
  --provider mock
```

## Security (v0)

Controlled repos + defective patches — not multi-tenant hostile workloads. Sandbox: no network, dropped caps, no-new-privileges, memory/CPU/PID limits, allowlist-only `src/**/*.ts` (tests excluded), fresh container every attempt.

## Example mock-eval snapshot

On the v0 fixture corpus with `MockRepairProvider` (system test, not model skill):

| Config | verifyPassed | acceptPassed |
|--------|--------------|--------------|
| initial | 2/10 | 4/10 |
| agentqa (mock revert) | 10/10 | 10/10 |

Use `--provider openai` at evaluation milestones to **measure** whether structured feedback improves real repairs vs `single_shot` / `budget_matched`.

## Non-goals (v0)

Productized PR GitHub Action, performance regression framework, multi-language support, full autonomous coding agent.

See [docs/limitations.md](docs/limitations.md).

## License

Personal / educational project.
