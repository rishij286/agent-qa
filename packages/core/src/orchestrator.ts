import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  listChangedFiles,
  prepareWorktree,
  removeWorktree,
  resolveBaseRef,
} from "./git.js";
import { EventLog, nowIso } from "./events.js";
import { hashPatch } from "./patch.js";
import {
  defaultAllowedPaths,
  validatePatchPolicy,
  type PolicyLimits,
  DEFAULT_POLICY_LIMITS,
} from "./policy.js";
import type { RepairProvider } from "./repair-types.js";
import type { SandboxRunner } from "./sandbox.js";
import {
  classifyCommandFailures,
  statusFromCommands,
} from "./classify.js";
import type {
  TerminationReason,
  Usage,
  VerificationReport,
  VerifyPlan,
  WorkflowResult,
} from "./schemas.js";
import { loadVerifyPlan } from "./verify-plan.js";

export type FeedbackMode = "none" | "task_only" | "structured";

export interface OrchestratorOptions {
  repoPath: string;
  baseRef: string;
  patch: string;
  configPath: string;
  sandbox: SandboxRunner;
  image: string;
  task?: string;
  fileContext?: Record<string, string>;
  provider?: RepairProvider;
  /** Max repair calls after the initial verification (0 = verify only). */
  budget?: number;
  feedbackMode?: FeedbackMode;
  policyLimits?: PolicyLimits;
  artifactsDir?: string;
  deadlineMs?: number;
  signal?: AbortSignal;
  outputLimitBytes?: number;
  /** Hook after patch apply / before sandbox (e.g. copy node_modules). */
  prepareWorkspace?: (worktreePath: string) => Promise<void>;
}

function emptyUsage(): Usage {
  return { inputTokens: 0, outputTokens: 0 };
}

function addUsage(a: Usage, b?: Usage): Usage {
  if (!b) return a;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
  };
}

export async function runWorkflow(
  options: OrchestratorOptions,
): Promise<WorkflowResult> {
  const runId = randomUUID();
  const startedAt = nowIso();
  const startedMs = Date.now();
  const budget = options.budget ?? 0;
  const feedbackMode = options.feedbackMode ?? (budget > 0 ? "structured" : "none");
  const artifactsDir = options.artifactsDir ?? join(process.cwd(), "artifacts", runId);
  await mkdir(artifactsDir, { recursive: true });
  const eventsPath = join(artifactsDir, "events.jsonl");
  const events = new EventLog(eventsPath);
  await events.append({ type: "run_started", at: startedAt, runId });

  const baseRef = await resolveBaseRef(options.repoPath, options.baseRef);
  const plan: VerifyPlan = await loadVerifyPlan(options.configPath);

  const deadlineMs = options.deadlineMs ?? 15 * 60_000;
  const deadlineAt = startedMs + deadlineMs;
  const parentSignal = options.signal;
  const ac = new AbortController();
  const onParentAbort = () => ac.abort(parentSignal?.reason ?? new Error("cancelled"));
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  const deadlineTimer = setTimeout(
    () => ac.abort(new Error("deadline_exceeded")),
    Math.max(0, deadlineAt - Date.now()),
  );

  let usage = emptyUsage();
  const attempts: VerificationReport[] = [];
  const seenHashes = new Set<string>();
  let currentPatch = options.patch;
  let terminationReason: TerminationReason = "budget_exhausted";

  const finish = async (reason: TerminationReason): Promise<WorkflowResult> => {
    clearTimeout(deadlineTimer);
    parentSignal?.removeEventListener("abort", onParentAbort);
    const finishedAt = nowIso();
    await events.append({ type: "termination", at: finishedAt, reason });
    const result: WorkflowResult = {
      runId,
      repoPath: options.repoPath,
      baseRef,
      configPath: options.configPath,
      terminationReason: reason,
      attempts,
      finalPatch: attempts[attempts.length - 1]?.patch ?? currentPatch,
      usage,
      startedAt,
      finishedAt,
      durationMs: Date.now() - startedMs,
      eventsPath,
    };
    await writeFile(
      join(artifactsDir, "workflow.json"),
      `${JSON.stringify(result, null, 2)}\n`,
      "utf8",
    );
    return result;
  };

  try {
    // attempt 0..budget  (budget repair attempts after failures; total verifies = budget+1 max)
    for (let attempt = 0; attempt <= budget; attempt++) {
      if (ac.signal.aborted) {
        const reason =
          ac.signal.reason instanceof Error &&
          ac.signal.reason.message === "deadline_exceeded"
            ? "deadline_exceeded"
            : "cancelled";
        return finish(reason);
      }

      const patchHash = hashPatch(currentPatch);
      if (seenHashes.has(patchHash)) {
        await events.append({
          type: "policy_rejection",
          at: nowIso(),
          violations: [`repeated patch hash ${patchHash}`],
        });
        return finish("repeated_patch");
      }
      seenHashes.add(patchHash);

      await events.append({
        type: "attempt_started",
        at: nowIso(),
        attempt,
        patchHash,
      });

      const policy = validatePatchPolicy(
        currentPatch,
        options.policyLimits ?? DEFAULT_POLICY_LIMITS,
      );
      if (!policy.ok) {
        const report: VerificationReport = {
          attempt,
          baseRef,
          patchHash,
          patch: currentPatch,
          status: "policy_violation",
          commands: [],
          failureClasses: ["policy"],
          policyViolations: policy.violations,
          startedAt: nowIso(),
          finishedAt: nowIso(),
        };
        attempts.push(report);
        await events.append({
          type: "policy_rejection",
          at: nowIso(),
          violations: policy.violations,
        });
        await events.append({
          type: "attempt_finished",
          at: nowIso(),
          attempt,
          status: "policy_violation",
        });
        return finish("policy_violation");
      }

      let worktreePath: string | undefined;
      try {
        const prepared = await prepareWorktree({
          repoPath: options.repoPath,
          baseRef,
          patch: currentPatch,
          signal: ac.signal,
        });
        worktreePath = prepared.worktreePath;

        if (!prepared.applyOk) {
          const report: VerificationReport = {
            attempt,
            baseRef,
            patchHash,
            patch: currentPatch,
            status: "failed",
            commands: [],
            failureClasses: ["apply"],
            policyViolations: [`git apply failed: ${prepared.applyStderr}`],
            startedAt: nowIso(),
            finishedAt: nowIso(),
          };
          attempts.push(report);
          await events.append({
            type: "attempt_finished",
            at: nowIso(),
            attempt,
            status: "failed",
          });
          // treat apply failure like verification failure for repair loop
        } else {
          // Re-validate changed files after apply
          const changed = await listChangedFiles(worktreePath, ac.signal);
          const postViolations: string[] = [];
          for (const path of changed) {
            if (
              !path.startsWith("src/") ||
              !path.endsWith(".ts") ||
              /\.(test|spec)\.ts$/.test(path)
            ) {
              // ignore deleted-only noise? still enforce allowlist for any remaining change
              if (path.length > 0) {
                // untracked patch file we wrote
                if (path === ".agentqa-candidate.patch") continue;
                postViolations.push(`post-apply path not allowlisted: ${path}`);
              }
            }
          }
          // Also ensure every policy path appears or is accounted — keep strict on unexpected paths
          if (postViolations.length > 0) {
            const report: VerificationReport = {
              attempt,
              baseRef,
              patchHash,
              patch: currentPatch,
              status: "policy_violation",
              commands: [],
              failureClasses: ["policy"],
              policyViolations: postViolations,
              startedAt: nowIso(),
              finishedAt: nowIso(),
            };
            attempts.push(report);
            await events.append({
              type: "policy_rejection",
              at: nowIso(),
              violations: postViolations,
            });
            await events.append({
              type: "attempt_finished",
              at: nowIso(),
              attempt,
              status: "policy_violation",
            });
            return finish("policy_violation");
          }

          if (options.prepareWorkspace) {
            await options.prepareWorkspace(worktreePath);
          }

          const session = await options.sandbox.createSession({
            runId: `${runId}-${attempt}`,
            workspaceHostPath: worktreePath,
            image: options.image,
            signal: ac.signal,
            outputLimitBytes: options.outputLimitBytes,
          });

          const cmdResults = [];
          try {
            for (const command of plan.commands) {
              if (ac.signal.aborted) break;
              const result = await session.exec(command, ac.signal);
              cmdResults.push({
                name: command.name,
                executable: command.executable,
                args: command.args,
                exitCode: result.exitCode,
                durationMs: result.durationMs,
                timedOut: result.timedOut,
                cancelled: result.cancelled,
                stdout: result.stdout,
                stderr: result.stderr,
                truncated: result.truncated,
              });
              if (result.timedOut || result.cancelled || result.exitCode !== 0) {
                break;
              }
            }
          } finally {
            await session.destroy();
          }

          const status = statusFromCommands(cmdResults, ac.signal.aborted);
          const report: VerificationReport = {
            attempt,
            baseRef,
            patchHash,
            patch: currentPatch,
            status,
            commands: cmdResults,
            failureClasses:
              status === "passed" ? [] : classifyCommandFailures(cmdResults),
            policyViolations: [],
            startedAt: startedAt,
            finishedAt: nowIso(),
          };
          attempts.push(report);
          await events.append({
            type: "attempt_finished",
            at: nowIso(),
            attempt,
            status,
          });

          if (status === "passed") {
            return finish("verification_passed");
          }
          if (status === "timed_out" && ac.signal.aborted) {
            const reason =
              ac.signal.reason instanceof Error &&
              ac.signal.reason.message === "deadline_exceeded"
                ? "deadline_exceeded"
                : "cancelled";
            return finish(reason);
          }
          if (status === "infra_error") {
            return finish("infra_error");
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const report: VerificationReport = {
          attempt,
          baseRef,
          patchHash,
          patch: currentPatch,
          status: "infra_error",
          commands: [],
          failureClasses: ["infra"],
          policyViolations: [message],
          startedAt: nowIso(),
          finishedAt: nowIso(),
        };
        attempts.push(report);
        await events.append({
          type: "attempt_finished",
          at: nowIso(),
          attempt,
          status: "infra_error",
        });
        return finish("infra_error");
      } finally {
        if (worktreePath) {
          await removeWorktree(options.repoPath, worktreePath);
        }
      }

      // Repair if budget remains
      if (attempt >= budget || !options.provider || feedbackMode === "none") {
        terminationReason = "budget_exhausted";
        break;
      }

      const last = attempts[attempts.length - 1];
      if (!last) break;

      const requestReport =
        feedbackMode === "structured" ? last : null;

      try {
        const response = await options.provider.repair(
          {
            task: options.task ?? "Repair the failing patch.",
            baseRef,
            patch: currentPatch,
            report: requestReport,
            fileContext: options.fileContext ?? {},
            allowedPaths: defaultAllowedPaths(),
          },
          ac.signal,
        );
        usage = addUsage(usage, response.usage);
        if (response.usage) {
          await events.append({
            type: "provider_usage",
            at: nowIso(),
            usage: response.usage,
          });
        }
        currentPatch = response.patch;
      } catch (err) {
        if (ac.signal.aborted) {
          const reason =
            ac.signal.reason instanceof Error &&
            ac.signal.reason.message === "deadline_exceeded"
              ? "deadline_exceeded"
              : "cancelled";
          return finish(reason);
        }
        const message = err instanceof Error ? err.message : String(err);
        attempts.push({
          attempt: attempt + 1,
          baseRef,
          patchHash: hashPatch(currentPatch),
          patch: currentPatch,
          status: "infra_error",
          commands: [],
          failureClasses: ["infra"],
          policyViolations: [`provider error: ${message}`],
          startedAt: nowIso(),
          finishedAt: nowIso(),
        });
        return finish("infra_error");
      }
    }

    return finish(terminationReason);
  } catch (err) {
    if (ac.signal.aborted) {
      const reason =
        ac.signal.reason instanceof Error &&
        ac.signal.reason.message === "deadline_exceeded"
          ? "deadline_exceeded"
          : "cancelled";
      return finish(reason);
    }
    throw err;
  }
}
