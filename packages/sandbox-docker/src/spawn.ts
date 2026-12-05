import { spawn, type ChildProcess } from "node:child_process";

export interface ManagedSpawnOptions {
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  signal?: AbortSignal;
  outputLimitBytes?: number;
}

export interface ManagedSpawnResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
  truncated: boolean;
}

function capAppend(
  current: string,
  chunk: Buffer,
  limit: number,
): { text: string; truncated: boolean; store: boolean } {
  if (current.length >= limit) {
    return { text: current, truncated: true, store: false };
  }
  const next = chunk.toString("utf8");
  if (current.length + next.length <= limit) {
    return { text: current + next, truncated: false, store: true };
  }
  const remain = limit - current.length;
  return {
    text: current + next.slice(0, remain),
    truncated: true,
    store: true,
  };
}

/**
 * Spawn a process, capturing stdout/stderr with size caps.
 * After the cap, continue draining streams so the child does not block on writes.
 */
export function managedSpawn(
  options: ManagedSpawnOptions,
): Promise<ManagedSpawnResult> {
  const limit = options.outputLimitBytes ?? 256_000;
  const started = Date.now();

  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    try {
      child = spawn(options.command, options.args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      reject(err);
      return;
    }

    if (!child.stdout || !child.stderr) {
      reject(new Error("spawn failed to create stdio pipes"));
      return;
    }

    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let cancelled = false;
    let settled = false;

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve({
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        timedOut,
        cancelled,
        truncated,
      });
    };

    const killChild = () => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    };

    const onAbort = () => {
      cancelled = true;
      killChild();
    };

    const timer =
      options.timeoutMs !== undefined
        ? setTimeout(() => {
            timedOut = true;
            killChild();
          }, options.timeoutMs)
        : undefined;

    if (options.signal) {
      if (options.signal.aborted) {
        onAbort();
      } else {
        options.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    child.stdout.on("data", (chunk: Buffer) => {
      const result = capAppend(stdout, chunk, limit);
      stdout = result.text;
      if (result.truncated) truncated = true;
      // always drained by reading the data event
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const result = capAppend(stderr, chunk, limit);
      stderr = result.text;
      if (result.truncated) truncated = true;
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      reject(err);
    });

    child.on("close", (code) => {
      finish(code);
    });
  });
}

export async function dockerAvailable(): Promise<boolean> {
  try {
    const result = await managedSpawn({
      command: "docker",
      args: ["info", "--format", "{{.ServerVersion}}"],
      timeoutMs: 10_000,
    });
    return result.exitCode === 0;
  } catch {
    return false;
  }
}
