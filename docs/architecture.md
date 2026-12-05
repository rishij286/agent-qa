# Architecture (v0)

AgentQA is an independent verification layer for AI-generated patches.

## Packages

| Package | Responsibility |
|---------|----------------|
| `@agentqa/core` | Schemas (Zod), allowlist policy, git worktree prep, orchestrator |
| `@agentqa/sandbox-docker` | Docker CLI via `child_process.spawn`, stream caps, cleanup |
| `@agentqa/repair` | `RepairProvider` interface, Mock + OpenAI implementations |
| `@agentqa/cli` | Commander CLI: `verify`, `repair`, `eval` |
| `packages/fixtures/order-api` | Benchmark Express app (standalone npm project + nested git repo) |
| `packages/fixtures/tasks` | B001–B010 patches, prompts, mock repair scripts |

## Control flow

1. Validate patch against allowlist
2. Prepare disposable git worktree at immutable `baseRef`
3. `git apply --check` then apply full replacement patch
4. Copy host `node_modules` into worktree (offline sandbox)
5. Fresh Docker container per attempt; run argv verify plan
6. Emit `VerificationReport`; optionally call `RepairProvider`
7. Terminate on pass, budget, repeated patch hash, policy, infra, deadline, or cancel

## Design rules

- Core never imports OpenAI
- Verify-plan YAML is a trusted host path
- Held-out acceptance tests are used only by `agentqa eval`
- Productized GitHub Action is deferred; project CI exists for AgentQA itself

## Sandbox dependency strategy

The runtime image runs `npm ci` for `order-api` on Linux so optional native packages (e.g. Rollup) match the container. Each attempt `docker cp`s the patched workspace **except** `node_modules` into the container, preserving the image’s Linux modules.
