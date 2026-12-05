# Patch Semantics (v0)

## Immutable base

Every verification or repair attempt is evaluated against the same immutable git revision (`--base-ref`). The working tree inside each sandbox is created from that revision only.

## Complete replacement patches

A patch is a **unified diff against `baseRef`**, not an incremental diff on top of a previous repair attempt.

- Attempt 0: initial candidate patch `P0` applied to `baseRef`
- Attempt k: repair provider returns `Pk`, also a full diff against `baseRef`
- Never: apply `P0` then `delta(P0→P1)` in the same container lineage

## Fresh container per attempt

Each attempt:

1. Creates a new labeled container
2. Checks out / copies `baseRef` into the workspace
3. Validates and applies the attempt’s full patch
4. Runs the verify plan
5. Destroys the container

No files, processes, or DB state leak between attempts.

## Validation pipeline

1. Parse changed paths from the unified diff
2. Enforce allowlist (`src/**/*.ts`, excluding colocated tests)
3. Enforce size limits (bytes, file count)
4. Reject symlinks and binary patches
5. `git apply --check` against a clean `baseRef` tree
6. Apply for real inside the sandbox
7. Re-list changed files and re-validate (defense in depth)

## Canonical patch hash

Patches are normalized (LF endings, trailing newline) then hashed (SHA-256) for:

- Repeated-patch termination (including cycles back to an earlier attempt)
- Reproducible run records

## Allowlist

**Allowed:** `src/**/*.ts` application sources (excluding `*.test.ts`, `*.spec.ts`).

**Rejected:** tests, manifests, lockfiles, verify-plan config, Docker/CI files, symlinks, binaries, anything outside the allowlist.
