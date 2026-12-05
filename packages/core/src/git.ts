import { mkdtemp, mkdir, rm, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";

export interface GitResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runGit(
  args: string[],
  cwd: string,
  signal?: AbortSignal,
): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const onAbort = () => {
      child.kill("SIGKILL");
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      resolve({ exitCode: code ?? 1, stdout, stderr });
    });
  });
}

export async function resolveBaseRef(
  repoPath: string,
  baseRef: string,
): Promise<string> {
  const result = await runGit(["rev-parse", baseRef], repoPath);
  if (result.exitCode !== 0) {
    throw new Error(`invalid base-ref ${baseRef}: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/**
 * Create an isolated worktree directory checked out at baseRef, optionally apply patch.
 * Returns host path to the worktree (caller must cleanup).
 */
export async function prepareWorktree(options: {
  repoPath: string;
  baseRef: string;
  patch?: string;
  signal?: AbortSignal;
}): Promise<{ worktreePath: string; applyOk: boolean; applyStderr: string }> {
  const sha = await resolveBaseRef(options.repoPath, options.baseRef);
  // Prefer a worktree under the repo (or HOME) so Docker Desktop / Colima
  // volume mounts can see the files. System temp dirs are often unshared.
  const baseDir = process.env.AGENTQA_WORKTREE_ROOT
    ? process.env.AGENTQA_WORKTREE_ROOT
    : join(options.repoPath, ".agentqa-worktrees");
  await mkdir(baseDir, { recursive: true });
  const worktreePath = await mkdtemp(join(baseDir, "wt-"));

  const add = await runGit(
    ["worktree", "add", "--detach", worktreePath, sha],
    options.repoPath,
    options.signal,
  );
  if (add.exitCode !== 0) {
    await rm(worktreePath, { recursive: true, force: true }).catch(() => undefined);
    throw new Error(`git worktree add failed: ${add.stderr.trim()}`);
  }

  if (!options.patch || options.patch.trim().length === 0) {
    return { worktreePath, applyOk: true, applyStderr: "" };
  }

  const patchPath = join(worktreePath, ".agentqa-candidate.patch");
  await writeFile(patchPath, options.patch, "utf8");

  const check = await runGit(
    ["apply", "--check", patchPath],
    worktreePath,
    options.signal,
  );
  if (check.exitCode !== 0) {
    return {
      worktreePath,
      applyOk: false,
      applyStderr: check.stderr.trim() || check.stdout.trim(),
    };
  }

  const apply = await runGit(["apply", patchPath], worktreePath, options.signal);
  if (apply.exitCode !== 0) {
    return {
      worktreePath,
      applyOk: false,
      applyStderr: apply.stderr.trim() || apply.stdout.trim(),
    };
  }

  await unlink(patchPath).catch(() => undefined);

  return { worktreePath, applyOk: true, applyStderr: "" };
}

export async function removeWorktree(
  repoPath: string,
  worktreePath: string,
): Promise<void> {
  await runGit(["worktree", "remove", "--force", worktreePath], repoPath).catch(
    () => undefined,
  );
  await rm(worktreePath, { recursive: true, force: true }).catch(() => undefined);
}

export async function listChangedFiles(
  worktreePath: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const result = await runGit(
    ["diff", "--name-only", "HEAD"],
    worktreePath,
    signal,
  );
  if (result.exitCode !== 0) {
    throw new Error(`git diff failed: ${result.stderr}`);
  }
  return result.stdout
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}
