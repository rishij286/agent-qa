# Evaluation Protocol (v0)

## Purpose

**Measure** whether structured verification feedback improves repair outcomes relative to budget-matched baselines. Do not assume improvement in advance.

Ten tasks support demonstration and discussion, not strong statistical claims about general coding-agent performance.

## System testing vs experimental evaluation

| | System testing | Experimental evaluation |
|--|----------------|-------------------------|
| Provider | `MockRepairProvider` | `OpenAIRepairProvider` (pinned model) |
| Outcomes | Known expected | Held-out acceptance tests |
| Purpose | Orchestration, timeouts, policy, cleanup | Success, cost, latency |
| Cadence | Every PR / local dev | Evaluation milestones |

## Configurations

Same starting patches, model, context-selection policy, and maximum token/time budgets across comparable configs:

| Configuration | Repair attempts | Feedback |
|---------------|-----------------|----------|
| `initial` | 0 | None |
| `single_shot` | 1 | Task + source |
| `budget_matched` | Up to 3 | Task + source; no structured `VerificationReport` |
| `agentqa` | Up to 3 | Structured `VerificationReport` |

## Scoring

Final patches are scored with **held-out acceptance tests** that the repair provider never sees.

Metrics (per config):

- pass@attempt / pass@budget
- false reject rate on correct tasks (B009, B010)
- median attempts, wall time, token usage / estimated cost
- infra / policy / repeated_patch termination counts

## Task corpus

One order-management Express app. Start with 3 tasks; expand toward 10 (B001–B010). Include correct implementations to measure false rejection.
