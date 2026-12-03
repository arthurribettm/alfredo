import type { RunSummary, ScreenResult } from "./types.js";

export function summarize(results: ScreenResult[]): RunSummary {
  const passed = results.filter((r) => r.status === "pass").length;
  const checks = results.flatMap((r) => r.checks);
  const checksPassed = checks.filter((c) => c.status === "pass").length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    flaky: results.filter((r) => r.flaky).length,
    checks: checks.length,
    checksPassed,
    passRate: results.length ? Math.round((passed / results.length) * 1000) / 10 : 0,
  };
}
