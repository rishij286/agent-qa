import { describe, expect, it } from "vitest";
import { dockerAvailable } from "./spawn.js";
import { DockerSandbox } from "./docker-sandbox.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Smoke tests only need a public image with basic userland (`cat`).
 * Product verify/eval still uses AGENTQA_DOCKER_IMAGE / agentqa-runtime:v0.
 */
const SMOKE_IMAGE =
  process.env.AGENTQA_SMOKE_DOCKER_IMAGE ?? "node:24-bookworm-slim";

const describeDocker = (await dockerAvailable()) ? describe : describe.skip;

describeDocker("DockerSandbox integration", () => {
  it("executes a command and cleans up", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "dksb-"));
    await writeFile(join(workspace, "hello.txt"), "hi\n");
    const sandbox = new DockerSandbox();
    const session = await sandbox.createSession({
      runId: `test-${Date.now()}`,
      workspaceHostPath: workspace,
      image: SMOKE_IMAGE,
    });
    try {
      const result = await session.exec({
        name: "cat",
        executable: "cat",
        args: ["hello.txt"],
        timeoutMs: 10_000,
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout.trim()).toBe("hi");
    } finally {
      await session.destroy();
    }
  });
});
