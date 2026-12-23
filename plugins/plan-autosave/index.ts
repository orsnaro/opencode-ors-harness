import { Plugin } from "@opencode/plugin";
import { type AutosaveEventLike, injectAutosaveReminder } from "./rules.ts";

function warn(message: string, error?: unknown): void {
  console.error(`[harness.plan-autosave] ${message}`, error ?? "");
}

export default Plugin.define({
  id: "harness.plan-autosave",
  async setup(ctx) {
    try {
      await ctx.session.hook("context", (event) => {
        try {
          injectAutosaveReminder(event as AutosaveEventLike);
        } catch (error) {
          warn("context hook failed", error);
        }
      });
    } catch (error) {
      warn("context hook registration failed", error);
    }
  },
});
