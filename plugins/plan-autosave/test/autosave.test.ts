import {
  AUTOSAVE_MARKER,
  type AutosaveEventLike,
  injectAutosaveReminder,
} from "../rules.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function eventWith(
  agent: unknown,
  system: Record<string, unknown>[] = [],
): AutosaveEventLike {
  return { agent, system };
}

Deno.test("injects the autosave reminder for every plan primary", () => {
  assert(
    AUTOSAVE_MARKER === "harness.plan-autosave:",
    "marker should use harness namespace",
  );
  for (const agent of ["plan", "plan+", "plan++"]) {
    const event = eventWith(agent);
    assert(
      injectAutosaveReminder(event) === true,
      `${agent} must receive the reminder`,
    );
    assert(event.system.length === 1, `${agent}: exactly one part pushed`);
    const text = (event.system[0] as { text: string }).text;
    assert(
      text.startsWith("harness.plan-autosave:"),
      `${agent}: hook-only marker`,
    );
    assert(text.includes(AUTOSAVE_MARKER), `${agent}: marker present`);
    assert(
      text.includes("~/.opencode/plan/"),
      `${agent}: allowed save directory named`,
    );
    assert(
      text.includes("without asking"),
      `${agent}: no extra save question`,
    );
    for (
      const clause of [
        "explicit approval",
        "reuse",
        "redact",
        "credential",
        "drafts",
        "secrets",
        "never bypass",
        "do not retry",
      ]
    ) {
      assert(text.includes(clause), `${agent}: safety clause "${clause}"`);
    }
  }
});

Deno.test("skips non-plan agents and missing agent values", () => {
  for (const agent of ["build", "general", undefined, ""]) {
    const event = eventWith(agent);
    assert(
      injectAutosaveReminder(event) === false,
      `${String(agent)} must not receive the reminder`,
    );
    assert(event.system.length === 0, `${String(agent)}: nothing pushed`);
  }
});

Deno.test("dedupe keys on the hook marker, not the agent md heading", () => {
  const mdHeading = eventWith("plan", [{
    type: "text",
    text:
      "Autosave approved artifacts (standing user instruction for every session): when the user approves...",
  }]);
  assert(
    injectAutosaveReminder(mdHeading) === true,
    "agent md heading must not suppress the hook",
  );
  assert(mdHeading.system.length === 2, "hook part pushed after md heading");

  const alreadyHooked = eventWith("plan", [
    { type: "text", text: "harness.plan-autosave: already injected" },
  ]);
  assert(
    injectAutosaveReminder(alreadyHooked) === false,
    "hook marker must dedupe",
  );
});

Deno.test("second call on the same event does not push twice", () => {
  const event = eventWith("plan+");
  assert(injectAutosaveReminder(event) === true, "first call injects");
  assert(
    injectAutosaveReminder(event) === false,
    "second call dedupes on its own pushed part",
  );
  assert(event.system.length === 1, "exactly one part after two calls");
});

Deno.test("tolerates malformed system values without throwing", () => {
  const missing = { agent: "plan" } as unknown as AutosaveEventLike;
  assert(
    injectAutosaveReminder(missing) === false,
    "missing system array must be a no-op",
  );
  const withNullPart = {
    agent: "plan++",
    system: [null],
  } as unknown as AutosaveEventLike;
  assert(
    injectAutosaveReminder(withNullPart) === true,
    "null system part must not block injection",
  );
});

Deno.test("plugin entry uses the harness namespace", async () => {
  const index = await Deno.readTextFile(
    new URL("../index.ts", import.meta.url),
  );
  assert(
    index.includes('id: "harness.plan-autosave"'),
    "plugin id should use harness namespace",
  );
  assert(
    index.includes("[harness.plan-autosave]"),
    "log prefix should use harness namespace",
  );
  assert(!/\/home\//.test(index), "no absolute home path");
});
