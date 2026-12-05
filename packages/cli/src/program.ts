import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Command } from "commander";
import {
  runWorkflow,
  type FeedbackMode,
  type WorkflowResult,
} from "@agentqa/core";
import { DockerSandbox, dockerAvailable } from "@agentqa/sandbox-docker";
import { MockRepairProvider, OpenAIRepairProvider } from "@agentqa/repair";
import { runEval } from "./eval.js";

function exitCodeFor(result: WorkflowResult): number {
  if (result.terminationReason === "verification_passed") return 0;
  if (
    result.terminationReason === "infra_error" ||
    result.terminationReason === "cancelled" ||
    result.terminationReason === "deadline_exceeded"
  ) {
    return 2;
  }
  return 1;
}

async function ensureDocker(): Promise<void> {
  if (!(await dockerAvailable())) {
    throw new Error(
      "Docker does not appear to be available. Start a Docker engine (Docker Desktop or `colima start`) and ensure `docker info` works.",
    );
  }
}

export function createProgram(): Command {
  const program = new Command();
  program
    .name("agentqa")
    .description(
      "Independent sandboxed verification and bounded repair for AI-generated patches",
    )
    .version("0.1.0");

  program
    .command("verify")
    .requiredOption("--repo <path>", "Path to the target git repository")
    .requiredOption("--base-ref <ref>", "Immutable base git revision")
    .requiredOption("--patch <file>", "Unified diff against base-ref")
    .requiredOption("--config <file>", "Trusted verify-plan YAML")
    .option(
      "--image <name>",
      "Docker image",
      process.env.AGENTQA_DOCKER_IMAGE ?? "agentqa-runtime:v0",
    )
    .option("--artifacts <dir>", "Artifacts output directory")
    .action(async (opts: {
      repo: string;
      baseRef: string;
      patch: string;
      config: string;
      image: string;
      artifacts?: string;
    }) => {
      await ensureDocker();
      const patch = await readFile(resolve(opts.patch), "utf8");
      const ac = new AbortController();
      const onSig = () => ac.abort(new Error("cancelled"));
      process.once("SIGINT", onSig);
      process.once("SIGTERM", onSig);

      const result = await runWorkflow({
        repoPath: resolve(opts.repo),
        baseRef: opts.baseRef,
        patch,
        configPath: resolve(opts.config),
        sandbox: new DockerSandbox(),
        image: opts.image,
        budget: 0,
        feedbackMode: "none",
        artifactsDir: opts.artifacts
          ? resolve(opts.artifacts)
          : undefined,
        signal: ac.signal,
      });

      console.log(JSON.stringify(result, null, 2));
      process.exitCode = exitCodeFor(result);
    });

  program
    .command("repair")
    .requiredOption("--repo <path>", "Path to the target git repository")
    .requiredOption("--base-ref <ref>", "Immutable base git revision")
    .requiredOption("--patch <file>", "Unified diff against base-ref")
    .requiredOption("--config <file>", "Trusted verify-plan YAML")
    .option("--provider <name>", "mock|openai", "mock")
    .option("--budget <n>", "Max repair attempts after initial verify", "3")
    .option("--task <text>", "Task description for the provider")
    .option(
      "--feedback <mode>",
      "none|task_only|structured",
      "structured",
    )
    .option(
      "--image <name>",
      "Docker image",
      process.env.AGENTQA_DOCKER_IMAGE ?? "agentqa-runtime:v0",
    )
    .option("--mock-script <file>", "JSON array of RepairResponse for mock provider")
    .option("--artifacts <dir>", "Artifacts output directory")
    .action(
      async (opts: {
        repo: string;
        baseRef: string;
        patch: string;
        config: string;
        provider: string;
        budget: string;
        task?: string;
        feedback: string;
        image: string;
        mockScript?: string;
        artifacts?: string;
      }) => {
        await ensureDocker();
        const patch = await readFile(resolve(opts.patch), "utf8");
        const budget = Number(opts.budget);
        const feedbackMode = opts.feedback as FeedbackMode;

        let provider;
        if (opts.provider === "openai") {
          provider = new OpenAIRepairProvider();
        } else if (opts.provider === "mock") {
          if (!opts.mockScript) {
            throw new Error("mock provider requires --mock-script <file>");
          }
          const scripts = JSON.parse(
            await readFile(resolve(opts.mockScript), "utf8"),
          ) as { patch: string; notes?: string }[];
          provider = new MockRepairProvider(scripts);
        } else {
          throw new Error(`unknown provider: ${opts.provider}`);
        }

        const ac = new AbortController();
        const onSig = () => ac.abort(new Error("cancelled"));
        process.once("SIGINT", onSig);
        process.once("SIGTERM", onSig);

        const result = await runWorkflow({
          repoPath: resolve(opts.repo),
          baseRef: opts.baseRef,
          patch,
          configPath: resolve(opts.config),
          sandbox: new DockerSandbox(),
          image: opts.image,
          budget,
          feedbackMode,
          provider,
          task: opts.task,
          artifactsDir: opts.artifacts
            ? resolve(opts.artifacts)
            : undefined,
          signal: ac.signal,
        });

        console.log(JSON.stringify(result, null, 2));
        process.exitCode = exitCodeFor(result);
      },
    );

  program
    .command("eval")
    .requiredOption("--tasks <dir>", "Directory of benchmark tasks")
    .requiredOption("--repo <path>", "Path to order-api fixture repo")
    .requiredOption("--config <file>", "Trusted verify-plan YAML")
    .option(
      "--accept-config <file>",
      "Held-out acceptance verify-plan YAML",
    )
    .option(
      "--configs <list>",
      "Comma list: initial,single_shot,budget_matched,agentqa",
      "initial,single_shot,budget_matched,agentqa",
    )
    .option("--provider <name>", "openai|mock", "openai")
    .option(
      "--image <name>",
      "Docker image",
      process.env.AGENTQA_DOCKER_IMAGE ?? "agentqa-runtime:v0",
    )
    .option("--out <dir>", "Output directory for eval artifacts", "artifacts/eval")
    .action(
      async (opts: {
        tasks: string;
        repo: string;
        config: string;
        acceptConfig?: string;
        configs: string;
        provider: string;
        image: string;
        out: string;
      }) => {
        await ensureDocker();
        const summary = await runEval({
          tasksDir: resolve(opts.tasks),
          repoPath: resolve(opts.repo),
          configPath: resolve(opts.config),
          acceptConfigPath: opts.acceptConfig
            ? resolve(opts.acceptConfig)
            : undefined,
          configNames: opts.configs.split(",").map((s) => s.trim()),
          providerName: opts.provider as "openai" | "mock",
          image: opts.image,
          outDir: resolve(opts.out),
        });
        await mkdir(resolve(opts.out), { recursive: true });
        await writeFile(
          join(resolve(opts.out), "summary.json"),
          `${JSON.stringify(summary, null, 2)}\n`,
        );
        console.log(JSON.stringify(summary, null, 2));
      },
    );

  return program;
}
