import type { RepairProvider, RepairRequest, RepairResponse } from "@agentqa/core";

export type MockScript = (request: RepairRequest, attemptHint: number) => RepairResponse;

/**
 * Deterministic provider for system tests.
 * Scripts are keyed by task id substring or a single default script queue.
 */
export class MockRepairProvider implements RepairProvider {
  readonly name = "mock";
  private callCount = 0;

  constructor(
    private readonly scripts: RepairResponse[] | MockScript,
  ) {}

  async repair(
    request: RepairRequest,
    signal?: AbortSignal,
  ): Promise<RepairResponse> {
    if (signal?.aborted) {
      throw new Error("aborted");
    }
    const index = this.callCount++;
    if (typeof this.scripts === "function") {
      return this.scripts(request, index);
    }
    const response = this.scripts[index] ?? this.scripts[this.scripts.length - 1];
    if (!response) {
      throw new Error("MockRepairProvider has no scripted responses");
    }
    return response;
  }

  reset(): void {
    this.callCount = 0;
  }
}
