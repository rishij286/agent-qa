import { z } from "zod";

export const VerificationStatusSchema = z.enum([
  "passed",
  "failed",
  "timed_out",
  "policy_violation",
  "infra_error",
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const TerminationReasonSchema = z.enum([
  "verification_passed",
  "budget_exhausted",
  "repeated_patch",
  "infra_error",
  "policy_violation",
  "deadline_exceeded",
  "cancelled",
]);
export type TerminationReason = z.infer<typeof TerminationReasonSchema>;

export const FailureClassSchema = z.enum([
  "compile",
  "test",
  "timeout",
  "policy",
  "infra",
  "apply",
]);
export type FailureClass = z.infer<typeof FailureClassSchema>;

export const VerifyCommandSchema = z.object({
  name: z.string().min(1),
  executable: z.string().min(1),
  args: z.array(z.string()),
  timeoutMs: z.number().int().positive(),
});
export type VerifyCommand = z.infer<typeof VerifyCommandSchema>;

export const VerifyPlanSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  commands: z.array(VerifyCommandSchema).min(1),
});
export type VerifyPlan = z.infer<typeof VerifyPlanSchema>;

export const CommandResultSchema = z.object({
  name: z.string(),
  executable: z.string(),
  args: z.array(z.string()),
  exitCode: z.number().nullable(),
  durationMs: z.number(),
  timedOut: z.boolean(),
  cancelled: z.boolean().default(false),
  stdout: z.string(),
  stderr: z.string(),
  truncated: z.boolean(),
});
export type CommandResult = z.infer<typeof CommandResultSchema>;

export const VerificationReportSchema = z.object({
  attempt: z.number().int().nonnegative(),
  baseRef: z.string().min(1),
  patchHash: z.string().min(1),
  /** Full replacement patch verified in this attempt. */
  patch: z.string(),
  status: VerificationStatusSchema,
  commands: z.array(CommandResultSchema),
  failureClasses: z.array(FailureClassSchema),
  policyViolations: z.array(z.string()),
  startedAt: z.string(),
  finishedAt: z.string(),
});
export type VerificationReport = z.infer<typeof VerificationReportSchema>;

export const UsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});
export type Usage = z.infer<typeof UsageSchema>;

export const WorkflowResultSchema = z.object({
  runId: z.string().min(1),
  repoPath: z.string(),
  baseRef: z.string(),
  configPath: z.string(),
  terminationReason: TerminationReasonSchema,
  attempts: z.array(VerificationReportSchema),
  /** Patch from the last attempt (for acceptance scoring). */
  finalPatch: z.string(),
  usage: UsageSchema,
  startedAt: z.string(),
  finishedAt: z.string(),
  durationMs: z.number(),
  eventsPath: z.string().optional(),
});
export type WorkflowResult = z.infer<typeof WorkflowResultSchema>;

export const RepairResponseSchema = z.object({
  patch: z.string(),
  notes: z.string().optional(),
  usage: UsageSchema.optional(),
});

export const EventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("run_started"),
    at: z.string(),
    runId: z.string(),
  }),
  z.object({
    type: z.literal("attempt_started"),
    at: z.string(),
    attempt: z.number(),
    patchHash: z.string(),
  }),
  z.object({
    type: z.literal("attempt_finished"),
    at: z.string(),
    attempt: z.number(),
    status: VerificationStatusSchema,
  }),
  z.object({
    type: z.literal("policy_rejection"),
    at: z.string(),
    violations: z.array(z.string()),
  }),
  z.object({
    type: z.literal("provider_usage"),
    at: z.string(),
    usage: UsageSchema,
  }),
  z.object({
    type: z.literal("termination"),
    at: z.string(),
    reason: TerminationReasonSchema,
  }),
]);
export type AgentQaEvent = z.infer<typeof EventSchema>;
