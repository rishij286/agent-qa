import { describe, expect, it } from "vitest";
import { validatePatchPolicy } from "./policy.js";
import { hashPatch, normalizePatch, parseUnifiedDiff } from "./patch.js";

const goodPatch = `diff --git a/src/services/orders.ts b/src/services/orders.ts
--- a/src/services/orders.ts
+++ b/src/services/orders.ts
@@ -1,3 +1,3 @@
-export const x = 1;
+export const x = 2;
`;

describe("patch hashing", () => {
  it("normalizes line endings", () => {
    expect(hashPatch("a\r\n")).toBe(hashPatch("a\n"));
    expect(normalizePatch("a")).toBe("a\n");
  });
});

describe("parseUnifiedDiff", () => {
  it("extracts paths", () => {
    const parsed = parseUnifiedDiff(goodPatch);
    expect(parsed.paths).toEqual(["src/services/orders.ts"]);
    expect(parsed.hasBinary).toBe(false);
  });
});

describe("validatePatchPolicy", () => {
  it("allows src ts changes", () => {
    const result = validatePatchPolicy(goodPatch);
    expect(result.ok).toBe(true);
    expect(result.paths).toEqual(["src/services/orders.ts"]);
  });

  it("rejects test files even under src", () => {
    const patch = `diff --git a/src/services/orders.test.ts b/src/services/orders.test.ts
--- a/src/services/orders.test.ts
+++ b/src/services/orders.test.ts
@@ -1,1 +1,1 @@
-a
+b
`;
    const result = validatePatchPolicy(patch);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.includes("allowlist"))).toBe(true);
  });

  it("rejects package.json", () => {
    const patch = `diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1,1 +1,1 @@
-{}
+{"x":1}
`;
    expect(validatePatchPolicy(patch).ok).toBe(false);
  });

  it("rejects oversized patches", () => {
    const big = `${goodPatch}${"+\n".repeat(300_000)}`;
    expect(validatePatchPolicy(big).ok).toBe(false);
  });
});
