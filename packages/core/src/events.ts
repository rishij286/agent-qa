import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { AgentQaEvent } from "./schemas.js";

export class EventLog {
  constructor(private readonly path: string) {}

  async append(event: AgentQaEvent): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(event)}\n`, "utf8");
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
