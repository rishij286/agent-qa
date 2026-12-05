# Limitations (v0)

- Ten benchmark tasks demonstrate the system; they are **not** a strong statistical sample of general coding-agent performance.
- Mock repair proves orchestration correctness, not model skill. Real effectiveness requires OpenAI (or another provider) evaluation milestones.
- The Docker image bakes Linux `node_modules` for the order-api fixture. Host `node_modules` are not bind-mounted (native optional deps differ across OS/CPU).
- Sandbox isolation is appropriate for controlled repos and defective patches, not multi-tenant hostile workloads.
- Budget-matched baseline vs AgentQA comparisons should pin model id, token limits, and context policy; raw terminal-log ablation is deferred.
- Nested fixture git history is restored via `packages/fixtures/order-api.bundle` + `pnpm bootstrap:fixture`.
