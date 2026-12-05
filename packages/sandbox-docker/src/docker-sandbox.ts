import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type {
  SandboxRunner,
  SandboxRunOptions,
  SandboxSession,
  SpawnCommandResult,
  VerifyCommand,
} from "@agentqa/core";
import { managedSpawn } from "./spawn.js";

const WORKDIR = "/workspace";

export interface DockerSandboxOptions {
  memory?: string;
  cpus?: string;
  pidsLimit?: number;
}

/**
 * Copy workspace files into the container without replacing Linux node_modules
 * baked into the image.
 */
async function copyWorkspaceIntoContainer(
  containerName: string,
  workspaceHostPath: string,
  signal?: AbortSignal,
): Promise<void> {
  const entries = await readdir(workspaceHostPath);
  for (const name of entries) {
    if (name === "node_modules" || name === ".git" || name === ".agentqa-worktrees") {
      continue;
    }
    const hostPath = join(workspaceHostPath, name);
    const result = await managedSpawn({
      command: "docker",
      args: ["cp", `${hostPath}`, `${containerName}:${WORKDIR}/`],
      signal,
      timeoutMs: 120_000,
    });
    if (result.exitCode !== 0) {
      throw new Error(
        `docker cp failed for ${name}: ${result.stderr || result.stdout}`,
      );
    }
  }
}

export class DockerSandbox implements SandboxRunner {
  constructor(private readonly defaults: DockerSandboxOptions = {}) {}

  async createSession(options: SandboxRunOptions): Promise<SandboxSession> {
    const containerName = `agentqa-${options.runId}`.replace(
      /[^a-zA-Z0-9_.-]/g,
      "-",
    );
    const memory = this.defaults.memory ?? "1g";
    const cpus = this.defaults.cpus ?? "1";
    const pidsLimit = String(this.defaults.pidsLimit ?? 256);

    const create = await managedSpawn({
      command: "docker",
      args: [
        "create",
        "--name",
        containerName,
        "--label",
        "agentqa=true",
        "--label",
        `agentqa.runId=${options.runId}`,
        "--network",
        "none",
        "--memory",
        memory,
        "--cpus",
        cpus,
        "--pids-limit",
        pidsLimit,
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=64m",
        "--workdir",
        WORKDIR,
        options.image,
        "sleep",
        "infinity",
      ],
      signal: options.signal,
      timeoutMs: 60_000,
    });

    if (create.exitCode !== 0) {
      await forceRemove(containerName);
      const err = create.stderr || create.stdout || "docker create failed";
      throw new Error(err);
    }

    try {
      await copyWorkspaceIntoContainer(
        containerName,
        options.workspaceHostPath,
        options.signal,
      );
    } catch (err) {
      await forceRemove(containerName);
      throw err;
    }

    const start = await managedSpawn({
      command: "docker",
      args: ["start", containerName],
      signal: options.signal,
      timeoutMs: 30_000,
    });
    if (start.exitCode !== 0) {
      await forceRemove(containerName);
      throw new Error(start.stderr || "docker start failed");
    }

    const outputLimitBytes = options.outputLimitBytes ?? 256_000;

    const session: SandboxSession = {
      containerName,
      async exec(
        command: VerifyCommand,
        signal?: AbortSignal,
      ): Promise<SpawnCommandResult> {
        const result = await managedSpawn({
          command: "docker",
          args: [
            "exec",
            "-e",
            "HOME=/tmp",
            "-e",
            "npm_config_cache=/tmp/npm-cache",
            "-e",
            "XDG_CACHE_HOME=/tmp/cache",
            containerName,
            command.executable,
            ...command.args,
          ],
          signal,
          timeoutMs: command.timeoutMs,
          outputLimitBytes,
        });
        return {
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          durationMs: result.durationMs,
          timedOut: result.timedOut,
          cancelled: result.cancelled,
          truncated: result.truncated,
        };
      },
      async destroy() {
        await forceRemove(containerName);
      },
    };

    return session;
  }
}

async function forceRemove(containerName: string): Promise<void> {
  await managedSpawn({
    command: "docker",
    args: ["rm", "-f", containerName],
    timeoutMs: 30_000,
  }).catch(() => undefined);
}

export { forceRemove };
