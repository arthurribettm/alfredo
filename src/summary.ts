import type { RunResult, RunSummary, ScreenResult } from "./types.js";

export function summarize(results: ScreenResult[]): RunSummary {
  const passed = results.filter((r) => r.status === "passed" || r.status === "flaky" || r.status === "pass").length;
  const checks = results.flatMap((r) => r.checks);
  const checksPassed = checks.filter((c) => c.status === "pass").length;
  return {
    total: results.length,
    passed,
    failed: results.filter((r) => r.status === "defect" || r.status === "robot-error" || r.status === "needs-review" || r.status === "fail").length,
    flaky: results.filter((r) => r.status === "flaky" || r.flaky).length,
    defect: results.filter((r) => r.status === "defect").length,
    robotError: results.filter((r) => r.status === "robot-error").length,
    needsReview: results.filter((r) => r.status === "needs-review").length,
    notRun: results.filter((r) => r.status === "not-run").length,
    checks: checks.length,
    checksPassed,
    passRate: results.length > results.filter((r) => r.status === "not-run").length
      ? Math.round((passed / (results.length - results.filter((r) => r.status === "not-run").length)) * 1000) / 10 : 0,
  };
}

export function formatSummary(run: { summary: RunSummary }): string {
  const s = run.summary;
  return `${s.passed}/${s.total} passed (${s.passRate}%), ${s.flaky} flaky, ${s.defect} defect(s), ${s.robotError} robot error(s), ${s.needsReview ?? 0} need review, ${s.notRun} not run`;
}

export async function sendSummary(run: RunResult): Promise<void> {
  const payload = {
    id: run.id,
    project: run.project,
    startedAt: run.startedAt,
    summary: run.summary,
    results: run.results.map(({ screen, title, environment, status, attempts }) => ({ screen, title, environment, status, attempts })),
  };
  const url = process.env.ALFREDO_WEBHOOK_URL;
  if (!url) {
    console.log(`\nChat summary dry run:\n${JSON.stringify(payload, null, 2)}`);
    return;
  }
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
}
