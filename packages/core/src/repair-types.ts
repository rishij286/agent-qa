import type { Usage, VerificationReport } from "./schemas.js";

export interface RepairRequest {
  task: string;
  baseRef: string;
  patch: string;
  /** Present for AgentQA config; omitted/empty for baselines that hide structured feedback. */
  report: VerificationReport | null;
  fileContext: Record<string, string>;
  allowedPaths: string[];
}

export interface RepairResponse {
  patch: string;
  notes?: string;
  usage?: Usage;
}

export interface RepairProvider {
  readonly name: string;
  repair(request: RepairRequest, signal?: AbortSignal): Promise<RepairResponse>;
}
