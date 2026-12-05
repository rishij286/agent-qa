import { describe, expect, it } from "vitest";
import { managedSpawn } from "./spawn.js";

describe("managedSpawn", () => {
  it("captures exit code and output", async () => {
    const result = await managedSpawn({
      command: "node",
      args: ["-e", "process.stdout.write('hi'); process.exit(7)"],
      timeoutMs: 5_000,
    });
    expect(result.exitCode).toBe(7);
    expect(result.stdout).toBe("hi");
    expect(result.timedOut).toBe(false);
  });

  it("times out and kills the process", async () => {
    const result = await managedSpawn({
      command: "node",
      args: ["-e", "setTimeout(() => {}, 60_000)"],
      timeoutMs: 200,
    });
    expect(result.timedOut).toBe(true);
  });

  it("drains stdout after capture limit", async () => {
    const result = await managedSpawn({
      command: "node",
      args: [
        "-e",
        "process.stdout.write('a'.repeat(10_000)); process.exit(0)",
      ],
      timeoutMs: 5_000,
      outputLimitBytes: 100,
    });
    expect(result.exitCode).toBe(0);
    expect(result.truncated).toBe(true);
    expect(result.stdout.length).toBe(100);
  });

  it("honors AbortSignal", async () => {
    const ac = new AbortController();
    const pending = managedSpawn({
      command: "node",
      args: ["-e", "setTimeout(() => {}, 60_000)"],
      signal: ac.signal,
      timeoutMs: 30_000,
    });
    setTimeout(() => ac.abort(), 100);
    const result = await pending;
    expect(result.cancelled).toBe(true);
  });
});
