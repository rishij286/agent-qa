import { parseUnifiedDiff } from "./patch.js";

export interface PolicyLimits {
  maxPatchBytes: number;
  maxChangedFiles: number;
  /** Glob-like allowlist prefixes; default application sources under src/ excluding tests */
  allowedPathPrefix: string;
}

export const DEFAULT_POLICY_LIMITS: PolicyLimits = {
  maxPatchBytes: 200_000,
  maxChangedFiles: 20,
  allowedPathPrefix: "src/",
};

export interface PolicyResult {
  ok: boolean;
  violations: string[];
  paths: string[];
}

function isTestPath(path: string): boolean {
  return (
    /\.(test|spec)\.ts$/.test(path) ||
    path.includes("/__tests__/") ||
    path.endsWith(".d.ts")
  );
}

function isAllowedSourcePath(path: string): boolean {
  if (!path.startsWith("src/")) return false;
  if (!path.endsWith(".ts")) return false;
  if (isTestPath(path)) return false;
  return true;
}

/**
 * Strict allowlist: only application TypeScript under src/, excluding tests.
 */
export function validatePatchPolicy(
  patch: string,
  limits: PolicyLimits = DEFAULT_POLICY_LIMITS,
): PolicyResult {
  const violations: string[] = [];

  // Empty patch means "evaluate immutable base as-is" (valid for correct tasks / full revert).
  if (patch.trim().length === 0) {
    return { ok: true, violations: [], paths: [] };
  }

  const bytes = Buffer.byteLength(patch, "utf8");
  if (bytes > limits.maxPatchBytes) {
    violations.push(
      `patch exceeds max size (${bytes} > ${limits.maxPatchBytes} bytes)`,
    );
  }

  const parsed = parseUnifiedDiff(patch);
  if (parsed.hasBinary) {
    violations.push("binary patches are not allowed");
  }
  if (parsed.hasSymlink) {
    violations.push("symlink patches are not allowed");
  }
  if (parsed.paths.length === 0) {
    violations.push("could not parse any changed paths from patch");
  }
  if (parsed.paths.length > limits.maxChangedFiles) {
    violations.push(
      `too many changed files (${parsed.paths.length} > ${limits.maxChangedFiles})`,
    );
  }

  for (const path of parsed.paths) {
    if (path.includes("\0") || path.includes("..")) {
      violations.push(`unsafe path rejected: ${path}`);
      continue;
    }
    if (!isAllowedSourcePath(path)) {
      violations.push(`path not in allowlist: ${path}`);
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    paths: parsed.paths,
  };
}

export function defaultAllowedPaths(): string[] {
  return ["src/**/*.ts (excluding *.test.ts / *.spec.ts)"];
}
