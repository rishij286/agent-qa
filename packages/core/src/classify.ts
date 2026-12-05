import type { CommandResult, FailureClass, VerificationStatus } from "./schemas.js";

export function classifyCommandFailures(
  commands: CommandResult[],
): FailureClass[] {
  const classes = new Set<FailureClass>();
  for (const cmd of commands) {
    if (cmd.timedOut || cmd.cancelled) {
      classes.add("timeout");
      continue;
    }
    if (cmd.exitCode === 0 || cmd.exitCode === null) continue;
    const blob = `${cmd.name}\n${cmd.stdout}\n${cmd.stderr}`.toLowerCase();
    if (
      cmd.name.includes("typecheck") ||
      blob.includes("error ts") ||
      blob.includes("tsc")
    ) {
      classes.add("compile");
    } else {
      classes.add("test");
    }
  }
  return [...classes];
}

export function statusFromCommands(
  commands: CommandResult[],
  cancelled: boolean,
): VerificationStatus {
  if (cancelled) return "timed_out";
  if (commands.some((c) => c.timedOut)) return "timed_out";
  if (commands.every((c) => c.exitCode === 0)) return "passed";
  return "failed";
}
