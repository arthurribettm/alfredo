/** Section 2 "no failures, no noticeably slow screens": the same visit repeated in one session. */
import { CATALOG, resolvePath } from "../catalog.js";
import type { Check, Observation } from "../check.js";
import type { Snapshot } from "../data.js";
import { readForm } from "./lists.js";

const VISITS = 6;
/** Noticeably slow: five times the usual screen, and never less than a second. */
export const slowLimit = (usualMs: number): number => Math.max(5 * usualMs, 1000);
export const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export async function healthChecks({ api }: Snapshot): Promise<Check[]> {
  const screens: { id: string; path: string }[] = [];
  const times: number[] = [];
  for (const screen of CATALOG) {
    const path = await resolvePath(api, screen.path);
    if (path === undefined) continue;
    screens.push({ id: screen.id, path });
    times.push((await api.send("GET", `/api${path}`)).ms);
  }
  const usual = median(times);

  return screens.map(({ id, path }) => ({
    id: "health.response", type: "health", spec: "2", title: "Every visit of a screen answers, the same way and without a noticeable wait",
    severity: "medium", screen: id, profile: "admin",
    run: async () => {
      const issues: Observation[] = [];
      // A list is as slow as its filtered views: one value of each filter is tried too.
      const form = readForm(String((await api.send("GET", path)).body));
      const views = [path, ...form.selects.filter((s) => s.values.length).map((s) => `${path}${path.includes("?") ? "&" : "?"}${s.name}=${encodeURIComponent(s.values[0]!)}`)];
      for (const view of views) {
        const replies = [];
        for (let i = 0; i < (view === path ? VISITS : 1); i++) replies.push(await api.send("GET", `/api${view}`));
        const failed = replies.filter((r) => r.status >= 500);
        const answers = new Set(replies.map((r) => `${r.status} ${JSON.stringify(r.body)}`));
        const shape = view.replace(/[A-Z]{1,3}-\d+/g, "ID");
        if (failed.length) issues.push({ expected: "every visit succeeds", observed: `${failed.length} of ${replies.length} visits answered HTTP ${failed[0]!.status}`, path: view, aspect: `fails ${shape}` });
        else if (answers.size > 1) issues.push({ expected: "the same answer on every visit", observed: `${answers.size} different answers in ${replies.length} visits`, path: view, aspect: `changes ${shape}` });
        const ms = median(replies.map((r) => r.ms));
        if (ms > slowLimit(usual)) issues.push({ expected: `answers within ${Math.round(slowLimit(usual))} ms (usual screen: ${Math.round(usual)} ms)`, observed: `${Math.round(ms)} ms`, path: view, aspect: `slow ${shape}` });
      }
      return issues;
    },
  }));
}
