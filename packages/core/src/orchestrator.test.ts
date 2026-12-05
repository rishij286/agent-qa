import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { runWorkflow } from "./orchestrator.js";
import type { SandboxRunner, SandboxSession } from "./sandbox.js";
import type { VerifyCommand } from "./schemas.js";

const execFileAsync = promisify(execFile);

class FakeSandbox implements SandboxRunner {
  constructor(private readonly code: number) {}
  async createSession(): Promise<SandboxSession> {
    const code = this.code;
    return {
      containerName: "fake",
      async exec(_command: VerifyCommand) {
        return {
          exitCode: code,
          stdout: code === 0 ? "ok" : "fail",
          stderr: "",
          durationMs: 1,
          timedOut: false,
          cancelled: false,
          truncated: false,
        };
      },
      async destroy() {},
    };
  }
}

async function makeRepo(): Promise<{ repo: string; sha: string }> {
  const repo = await mkdtemp(join(tmpdir(), "agentqa-repo-"));
  await execFileAsync("git", ["init"], { cwd: repo });
  await execFileAsync("git", ["config", "user.email", "t@t"], { cwd: repo });
  await execFileAsync("git", ["config", "user.name", "t"], { cwd: repo });
  await mkdir(join(repo, "src"), { recursive: true });
  await writeFile(join(repo, "src", "main.ts"), "export const x = 1;\n");
  await execFileAsync("git", ["add", "."], { cwd: repo });
  await execFileAsync("git", ["commit", "-m", "init"], { cwd: repo });
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
    cwd: repo,
  });
  return { repo, sha: stdout.trim() };
}

describe("runWorkflow", () => {
  it("passes on empty patch when sandbox commands succeed", async () => {
    const { repo, sha } = await makeRepo();
    const configPath = join(repo, "plan.yml");
    await writeFile(
      configPath,
      `version: 1\nname: t\ncommands:\n  - name: ok\n    executable: "echo"\n    args: ["ok"]\n    timeoutMs: 1000\n`,
    );
    const result = await runWorkflow({
      repoPath: repo,
      baseRef: sha,
      patch: "",
      configPath,
      sandbox: new FakeSandbox(0),
      image: "fake",
      budget: 0,
      artifactsDir: await mkdtemp(join(tmpdir(), "art-")),
    });
    expect(result.terminationReason).toBe("verification_passed");
    expect(result.finalPatch).toBe("");
  });

  it("rejects non-allowlisted paths", async () => {
    const { repo, sha } = await makeRepo();
    const configPath = join(repo, "plan.yml");
    await writeFile(
      configPath,
      `version: 1\nname: t\ncommands:\n  - name: ok\n    executable: "echo"\n    args: ["ok"]\n    timeoutMs: 1000\n`,
    );
    const patch = `diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1 +1 @@
-{}\n+{"x":1}
`;
    const result = await runWorkflow({
      repoPath: repo,
      baseRef: sha,
      patch,
      configPath,
      sandbox: new FakeSandbox(0),
      image: "fake",
      budget: 0,
      artifactsDir: await mkdtemp(join(tmpdir(), "art-")),
    });
    expect(result.terminationReason).toBe("policy_violation");
  });

  it("stops on repeated patch hash during repair", async () => {
    const { repo, sha } = await makeRepo();
    const configPath = join(repo, "plan.yml");
    await writeFile(
      configPath,
      `version: 1\nname: t\ncommands:\n  - name: ok\n    executable: "echo"\n    args: ["ok"]\n    timeoutMs: 1000\n`,
    );
    const badPatch = `diff --git a/src/main.ts b/src/main.ts
--- a/src/main.ts
+++ b/src/main.ts
@@ -1 +1 @@
-export const x = 1;
+export const x = 2;
`;
    const result = await runWorkflow({
      repoPath: repo,
      baseRef: sha,
      patch: badPatch,
      configPath,
      sandbox: new FakeSandbox(1),
      image: "fake",
      budget: 3,
      feedbackMode: "structured",
      provider: {
        name: "mock",
        async repair() {
          return { patch: badPatch };
        },
      },
      artifactsDir: await mkdtemp(join(tmpdir(), "art-")),
    });
    expect(result.terminationReason).toBe("repeated_patch");
  });
});
