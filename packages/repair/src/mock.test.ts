import { describe, expect, it } from "vitest";
import { MockRepairProvider } from "./mock.js";
import type { RepairRequest } from "@agentqa/core";

const baseRequest: RepairRequest = {
  task: "fix",
  baseRef: "abc",
  patch: "diff --git a/src/a.ts b/src/a.ts\n",
  report: null,
  fileContext: {},
  allowedPaths: ["src/**/*.ts"],
};

describe("MockRepairProvider", () => {
  it("returns scripted patches in order", async () => {
    const provider = new MockRepairProvider([
      { patch: "p1\n" },
      { patch: "p2\n" },
    ]);
    expect((await provider.repair(baseRequest)).patch).toBe("p1\n");
    expect((await provider.repair(baseRequest)).patch).toBe("p2\n");
  });
});
