/** Turns browser visits into the same outcome shape as the rule checks. */
import type { Outcome, Severity } from "./check.js";
import type { Visit } from "./screens.js";

/** Messages with ids and numbers removed, so one problem keeps one name. */
export const generic = (text: string): string => text.replace(/https?:\/\/[^\s)]+/g, "URL").replace(/[A-Z]{1,3}-\d+/g, "ID").replace(/\d+([.,]\d+)*/g, "N").slice(0, 120);

export function screenOutcomes(visits: Visit[]): Outcome[] {
  return visits.flatMap(({ screen, path, result }): Outcome[] => {
    const base = { type: "screen" as const, spec: "2", screen: screen.id, profile: screen.profile };
    const outcome = (id: string, title: string, severity: Severity, classification: Outcome["classification"], aspect: string, expected: string, observed: string): Outcome => ({
      check: { ...base, id, title, severity }, classification, count: 1, durationMs: result.durationMs,
      observations: classification === "passed" ? [] : [{ aspect, expected, observed, path }],
    });
    let failed = result.checks.filter((c) => c.status === "fail");
    // A page that did not open explains its own failed requests and console lines.
    if (failed.some((c) => c.name === "page opens")) failed = failed.filter((c) => c.name !== "no failed requests" && c.name !== "no console errors");
    if (!failed.length) {
      return [result.flaky
        ? outcome("screen.flaky", "Screen passes only when tried again", "medium", "unstable", screen.id, "the screen works on the first try", "it failed once and passed on retry")
        : outcome(`screen.opens:${screen.id}`, `${screen.id} opens and matches its API`, "medium", "passed", "", "", "")];
    }
    return failed.map((c) => {
      const message = c.message ?? "failed";
      const classification = c.failureKind ?? "defect";
      if (c.name === "page opens") return outcome("screen.page-opens", "A screen does not open", "high", classification, screen.id, "HTTP 200 and the screen content", message);
      if (c.name === "no console errors") return outcome("screen.console", "Error in the browser console", "medium", classification, generic(message), "no console errors", message);
      if (c.name === "no failed requests") return outcome("screen.requests", "A request fails while the screen loads", "medium", classification, generic(message), "every request succeeds", message);
      const [expected, observed] = message.startsWith("expected ") && message.includes("; got ") ? [message.slice(9, message.indexOf("; got ")), message.slice(message.indexOf("; got ") + 6)] : ["the screen follows the rule", message];
      return outcome(`screen.${c.name}`, c.name, c.name.startsWith("release notes") ? "low" : "medium", classification, "", expected, observed);
    });
  });
}
