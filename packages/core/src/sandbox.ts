import type { VerifyCommand } from "./schemas.js";

export interface SpawnCommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
  truncated: boolean;
}

export interface SandboxRunOptions {
  runId: string;
  /** Host path to a prepared worktree already checked out at baseRef with patch applied (or prep inside). */
  workspaceHostPath: string;
  image: string;
  signal?: AbortSignal;
  outputLimitBytes?: number;
}

export interface SandboxSession {
  containerName: string;
  exec(
    command: VerifyCommand,
    signal?: AbortSignal,
  ): Promise<SpawnCommandResult>;
  destroy(): Promise<void>;
}

export interface SandboxRunner {
  createSession(options: SandboxRunOptions): Promise<SandboxSession>;
}
