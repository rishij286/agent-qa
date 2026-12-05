import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  runWorkflow,
  type FeedbackMode,
  type WorkflowResult,
} from "@agentqa/core";
import { DockerSandbox } from "@agentqa/sandbox-docker";
import { MockRepairProvider, OpenAIRepairProvider } from "@agentqa/repair";

const execFileAsync = promisify(execFile);

export type EvalConfigName =
  | "initial"
  | "single_shot"
  | "budget_matched"
  | "agentqa";

interface TaskMeta {
  id: string;
  title: string;
  task: string;
  expectPass?: boolean;
}

function settingsFor(
  name: EvalConfigName,
): { budget: number; feedbackMode: FeedbackMode } {
  switch (name) {
    case "initial":
      return { budget: 0, feedbackMode: "none" };
    case "single_shot":
      return { budget: 1, feedbackMode: "task_only" };
    case "budget_matched":
      return { budget: 3, feedbackMode: "task_only" };
    case "agentqa":
      return { budget: 3, feedbackMode: "structured" };
  }
}

export interface EvalSummary {
  configs: Record<
    string,
    {
      tasks: number;
      verifyPassed: number;
      acceptPassed: number;
      terminations: Record<string, number>;
      totalInputTokens: number;
      totalOutputTokens: number;
      medianDurationMs: number | null;
    }
  >;
  results: Array<{
    taskId: string;
    config: string;
    terminationReason: string;
    verifyPassed: boolean;
    acceptPassed: boolean | null;
    durationMs: number;
    usage: { inputTokens: number; outputTokens: number };
    artifactsDir: string;
  }>;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? null;
}

async function scoreAcceptance(options: {
  repoPath: string;
  baseRef: string;
  patch: string;
  acceptConfigPath: string;
  image: string;
  artifactsDir: string;
}): Promise<boolean> {
  const result: WorkflowResult = await runWorkflow({
    repoPath: options.repoPath,
    baseRef: options.baseRef,
    patch: options.patch,
    configPath: options.acceptConfigPath,
    sandbox: new DockerSandbox(),
    image: options.image,
    budget: 0,
    feedbackMode: "none",
    artifactsDir: options.artifactsDir,
  });
  return result.terminationReason === "verification_passed";
}

export async function runEval(options: {
  tasksDir: string;
  repoPath: string;
  configPath: string;
  acceptConfigPath?: string;
  configNames: string[];
  providerName: "openai" | "mock";
  image: string;
  outDir: string;
}): Promise<EvalSummary> {
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
    cwd: options.repoPath,
  });
  const baseRef = stdout.trim();

  const entries = await readdir(options.tasksDir, { withFileTypes: true });
  const taskDirs = entries
    .filter((e) => e.isDirectory() && /^B\d+/.test(e.name))
    .map((e) => e.name)
    .sort();

  const summary: EvalSummary = { configs: {}, results: [] };
  await mkdir(options.outDir, { recursive: true });

  for (const configName of options.configNames as EvalConfigName[]) {
    const durations: number[] = [];
    const bucket = {
      tasks: 0,
      verifyPassed: 0,
      acceptPassed: 0,
      terminations: {} as Record<string, number>,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      medianDurationMs: null as number | null,
    };

    for (const taskId of taskDirs) {
      const taskPath = join(options.tasksDir, taskId);
      const meta = JSON.parse(
        await readFile(join(taskPath, "task.json"), "utf8"),
      ) as TaskMeta;
      const initialPatch = await readFile(
        join(taskPath, "initial.diff"),
        "utf8",
      );
      const { budget, feedbackMode } = settingsFor(configName);

      let provider: MockRepairProvider | OpenAIRepairProvider | undefined;
      if (budget > 0) {
        if (options.providerName === "mock") {
          const scripts = JSON.parse(
            await readFile(join(taskPath, "mock-repair.json"), "utf8").catch(
              () => "[]",
            ),
          ) as { patch: string }[];
          provider = new MockRepairProvider(scripts);
        } else {
          provider = new OpenAIRepairProvider();
        }
      }

      const artifactsDir = join(options.outDir, configName, taskId);
      await mkdir(artifactsDir, { recursive: true });

      const workflow = await runWorkflow({
        repoPath: options.repoPath,
        baseRef,
        patch: initialPatch,
        configPath: options.configPath,
        sandbox: new DockerSandbox(),
        image: options.image,
        budget,
        feedbackMode,
        provider,
        task: meta.task,
        artifactsDir,
      });

      const verifyPassed =
        workflow.terminationReason === "verification_passed";
      const finalPatch = workflow.finalPatch;
      await writeFile(join(artifactsDir, "final.patch"), finalPatch, "utf8");

      let acceptPassed: boolean | null = null;
      if (options.acceptConfigPath) {
        acceptPassed = await scoreAcceptance({
          repoPath: options.repoPath,
          baseRef,
          patch: finalPatch,
          acceptConfigPath: options.acceptConfigPath,
          image: options.image,
          artifactsDir: join(artifactsDir, "accept"),
        });
      }

      bucket.tasks += 1;
      if (verifyPassed) bucket.verifyPassed += 1;
      if (acceptPassed) bucket.acceptPassed += 1;
      bucket.terminations[workflow.terminationReason] =
        (bucket.terminations[workflow.terminationReason] ?? 0) + 1;
      bucket.totalInputTokens += workflow.usage.inputTokens;
      bucket.totalOutputTokens += workflow.usage.outputTokens;
      durations.push(workflow.durationMs);

      summary.results.push({
        taskId,
        config: configName,
        terminationReason: workflow.terminationReason,
        verifyPassed,
        acceptPassed,
        durationMs: workflow.durationMs,
        usage: workflow.usage,
        artifactsDir,
      });
    }

    bucket.medianDurationMs = median(durations);
    summary.configs[configName] = bucket;
  }

  return summary;
}
