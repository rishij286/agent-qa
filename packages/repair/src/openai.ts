import {
  RepairResponseSchema,
  type RepairProvider,
  type RepairRequest,
  type RepairResponse,
} from "@agentqa/core";
import { z } from "zod";

const OpenAIChatResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
        }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
});

export interface OpenAIRepairProviderOptions {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

function buildPrompt(request: RepairRequest): string {
  const reportSection =
    request.report === null
      ? "Verification details are withheld. Return a corrected complete unified diff against baseRef."
      : `Structured verification report (JSON):\n${JSON.stringify(request.report, null, 2)}`;

  const files = Object.entries(request.fileContext)
    .map(([path, content]) => `--- ${path}\n${content}`)
    .join("\n\n");

  return [
    "You are repairing a defective patch for a TypeScript Express order-management API.",
    "Return ONLY a complete unified diff (git apply compatible) against the immutable base revision.",
    "You may only modify application sources under src/**/*.ts (no tests, lockfiles, or config).",
    "",
    `Task:\n${request.task}`,
    "",
    `baseRef: ${request.baseRef}`,
    `allowedPaths: ${request.allowedPaths.join(", ")}`,
    "",
    "Current patch:",
    request.patch,
    "",
    reportSection,
    "",
    files ? `File context:\n${files}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function extractDiff(content: string): string {
  const fenced = /```(?:diff)?\n([\s\S]*?)```/.exec(content);
  if (fenced?.[1]) return fenced[1].trimEnd() + "\n";
  if (content.includes("diff --git")) {
    const idx = content.indexOf("diff --git");
    return content.slice(idx).trimEnd() + "\n";
  }
  return content.trimEnd() + "\n";
}

export class OpenAIRepairProvider implements RepairProvider {
  readonly name = "openai";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string;

  constructor(options: OpenAIRepairProviderOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.OPENAI_API_KEY ?? "";
    this.model =
      options.model ??
      process.env.AGENTQA_REPAIR_MODEL ??
      "gpt-4.1-mini";
    this.baseUrl = options.baseUrl ?? "https://api.openai.com/v1";
  }

  async repair(
    request: RepairRequest,
    signal?: AbortSignal,
  ): Promise<RepairResponse> {
    if (!this.apiKey) {
      throw new Error("OPENAI_API_KEY is required for OpenAIRepairProvider");
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({
        model: this.model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              "You output unified diffs only. No markdown commentary outside a diff fence if needed.",
          },
          { role: "user", content: buildPrompt(request) },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`OpenAI API error ${response.status}: ${body}`);
    }

    const json: unknown = await response.json();
    const parsed = OpenAIChatResponseSchema.parse(json);
    const content = parsed.choices[0]?.message.content ?? "";
    const patch = extractDiff(content);

    const result = RepairResponseSchema.parse({
      patch,
      notes: "openai",
      usage: {
        inputTokens: parsed.usage?.prompt_tokens ?? 0,
        outputTokens: parsed.usage?.completion_tokens ?? 0,
      },
    });
    return result;
  }
}
