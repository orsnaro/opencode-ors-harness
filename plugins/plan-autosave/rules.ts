type StringMap = Record<string, unknown>;

export interface AutosaveEventLike {
  agent?: unknown;
  system: StringMap[];
}

export const PLAN_AGENTS: readonly string[] = ["plan", "plan+", "plan++"];

export const AUTOSAVE_MARKER = "harness.plan-autosave:";

export const AUTOSAVE_TEXT =
  `${AUTOSAVE_MARKER} Autosave approved artifacts only on explicit approval ` +
  `of final content; if an approved artifact is not yet saved, first list ` +
  `~/.opencode/plan/ and reuse the existing <slug> file for its topic ` +
  `(slug: lowercase a-z0-9-hyphens) instead of creating a duplicate, save it ` +
  `now as YYYY-MM-DD-<slug>-design.md or YYYY-MM-DD-<slug>-plan.md, re-read ` +
  `it to verify, and state its path without asking a save/no-save question; ` +
  `redact or strip credential values before saving and ask instead if they ` +
  `cannot be separated; never save drafts, chat transcripts, or secrets, and ` +
  `never bypass an edit-permission denial — if a save is denied, report it ` +
  `once and do not retry this session.`;

function asRecord(value: unknown): StringMap | undefined {
  return typeof value === "object" && value !== null
    ? (value as StringMap)
    : undefined;
}

export function injectAutosaveReminder(event: AutosaveEventLike): boolean {
  if (
    typeof event.agent !== "string" || !PLAN_AGENTS.includes(event.agent)
  ) {
    return false;
  }
  if (!Array.isArray(event.system)) return false;
  const alreadyPresent = event.system.some((part) => {
    const text = asRecord(part)?.text;
    return typeof text === "string" && text.includes(AUTOSAVE_MARKER);
  });
  if (alreadyPresent) return false;
  event.system.push({ type: "text", text: AUTOSAVE_TEXT });
  return true;
}
