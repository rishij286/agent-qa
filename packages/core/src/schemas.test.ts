import { describe, expect, it } from "vitest";
import { VerifyPlanSchema } from "./schemas.js";
import { loadVerifyPlan } from "./verify-plan.js";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("VerifyPlanSchema", () => {
  it("accepts argv-style plans", () => {
    const plan = VerifyPlanSchema.parse({
      version: 1,
      name: "demo",
      commands: [
        {
          name: "typecheck",
          executable: "pnpm",
          args: ["exec", "tsc", "--noEmit"],
          timeoutMs: 1000,
        },
      ],
    });
    expect(plan.commands).toHaveLength(1);
  });

  it("rejects shell-string shaped commands", () => {
    expect(() =>
      VerifyPlanSchema.parse({
        version: 1,
        name: "bad",
        commands: [{ name: "x", run: "npm test", timeoutMs: 1 }],
      }),
    ).toThrow();
  });
});

describe("loadVerifyPlan", () => {
  it("loads yaml from disk", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agentqa-plan-"));
    const path = join(dir, "plan.yml");
    await writeFile(
      path,
      `version: 1\nname: t\ncommands:\n  - name: a\n    executable: echo\n    args: ["hi"]\n    timeoutMs: 1000\n`,
    );
    const plan = await loadVerifyPlan(path);
    expect(plan.name).toBe("t");
  });
});
