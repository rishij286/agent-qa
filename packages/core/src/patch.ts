import { createHash } from "node:crypto";

export interface ParsedPatch {
  paths: string[];
  hasBinary: boolean;
  hasSymlink: boolean;
  raw: string;
}

const DIFF_GIT_RE = /^diff --git a\/(.+?) b\/(.+)$/;
const BINARY_RE = /^Binary files /;
const SYMLINK_MODE_RE = /^(?:old|new) mode 120000$/;

/** Normalize patch text for stable hashing. */
export function normalizePatch(patch: string): string {
  const normalized = patch.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}

export function hashPatch(patch: string): string {
  return createHash("sha256").update(normalizePatch(patch)).digest("hex");
}

export function parseUnifiedDiff(patch: string): ParsedPatch {
  const normalized = normalizePatch(patch);
  const paths = new Set<string>();
  let hasBinary = false;
  let hasSymlink = false;

  for (const line of normalized.split("\n")) {
    const gitMatch = DIFF_GIT_RE.exec(line);
    if (gitMatch) {
      const a = gitMatch[1];
      const b = gitMatch[2];
      if (a && a !== "/dev/null") paths.add(a);
      if (b && b !== "/dev/null") paths.add(b);
      continue;
    }
    if (BINARY_RE.test(line) || line.startsWith("GIT binary patch")) {
      hasBinary = true;
    }
    if (SYMLINK_MODE_RE.test(line)) {
      hasSymlink = true;
    }
  }

  return {
    paths: [...paths].sort(),
    hasBinary,
    hasSymlink,
    raw: normalized,
  };
}
