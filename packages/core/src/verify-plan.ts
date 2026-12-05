import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { VerifyPlanSchema, type VerifyPlan } from "./schemas.js";

export async function loadVerifyPlan(configPath: string): Promise<VerifyPlan> {
  const raw = await readFile(configPath, "utf8");
  const parsed: unknown = parseYaml(raw);
  return VerifyPlanSchema.parse(parsed);
}
