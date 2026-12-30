/**
 * End-to-end evaluation of Alfredo's failure classification against local HTTP fixtures.
 *   npm run eval
 *   npm run eval -- --json
 */
import { createServer, type Server } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium, type Browser } from "playwright";
import { parseCatalog } from "../starter/src/config.js";
import { runScreen, type RunContext } from "../starter/src/runner.js";
import type { CheckResult, ScreenResult } from "../starter/src/types.js";

export const LABELS = ["passed", "flaky", "defect", "robot-error", "needs-review"] as const;
export type EvalLabel = (typeof LABELS)[number];

export interface RouteResponse {
  status?: number;
  html?: string;
  body?: string;
  contentType?: string;
  delayMs?: number;
}

export interface EvalCase {
  id: string;
  description: string;
  expected: EvalLabel;
  reason: string;
  fixture: {
    routes?: Record<string, RouteResponse>;
    sequence?: Record<string, RouteResponse[]>;
    unreachableHost?: boolean;
    browserFault?: "disconnected" | "closed-page" | "crashed-page";
  };
  screen: {
    path: string;
    waitFor: string;
    steps?: Array<{ action: string; selector: string; value?: string }>;
    expectUrl?: string;
    elements?: Array<{
      selector: string;
      description?: string;
      text?: string;
      value?: string;
      count?: number;
      minCount?: number;
      uniqueAttribute?: string;
      attributeNotEmpty?: string;
    }>;
    rawInvalidSteps?: Array<{ action: string; selector: string; value?: string }>;
  };
  settings?: {
    timeoutMs?: number;
    acceptStatus?: number[];
    ignoreConsoleErrors?: string[];
    ignoreRequests?: string[];
  };
}

export interface EvalDataset {
  description: string;
  cases: EvalCase[];
}

export interface EvalBaseline {
  description: string;
  maxHiddenDefects: number;
  passingCases: string[];
}

export interface CaseEvaluation {
  id: string;
  description: string;
  expected: EvalLabel;
  reason: string;
  actual: EvalLabel;
  legacy: EvalLabel;
  attempts: number;
  durationMs: number;
  failedChecks: Array<{ name: string; message?: string; failureKind?: CheckResult["failureKind"] }>;
}

export interface ClassifierMetrics {
  total: number;
  correct: number;
  accuracy: number;
  hiddenDefects: number;
  defectsTotal: number;
  defectsVisible: number;
  matrix: Record<EvalLabel, Record<EvalLabel, number>>;
  byCategory: Record<EvalLabel, { total: number; correct: number; accuracy: number }>;
  errors: Array<{
    id: string;
    description: string;
    expected: EvalLabel;
    got: EvalLabel;
    hiddenDefect: boolean;
    reason: string;
    failedChecks: Array<{ name: string; message?: string; failureKind?: CheckResult["failureKind"] }>;
  }>;
}

export interface RegressionReport {
  ok: boolean;
  regressedCases: Array<{ id: string; expected: EvalLabel; actual: EvalLabel }>;
  hiddenDefectCases: Array<{ id: string; expected: EvalLabel; actual: EvalLabel }>;
  improvedCases: string[];
}

const LEGACY_ROBOT_ERROR_PATTERN =
  /timeout|selector|strict mode|invalid selector|syntax|unexpected token|failed to parse|target closed|browser has been closed|not attached/i;

/**
 * Legacy classification rule preserved strictly for evaluation comparison (from commit fc7cb67):
 * classified any failure whose message matched a keyword list as "robot-error" and everything else as "defect".
 */
export function classifyFailureLegacy(checks: CheckResult[]): "defect" | "robot-error" {
  const failed = checks.filter((c) => c.status === "fail");
  return failed.some((c) => c.name === "robot" || LEGACY_ROBOT_ERROR_PATTERN.test(c.message ?? ""))
    ? "robot-error"
    : "defect";
}

export function legacyScreenStatus(result: ScreenResult): EvalLabel {
  if (result.status === "passed" || result.status === "flaky") return result.status;
  return classifyFailureLegacy(result.checks);
}

function emptyMatrix(): Record<EvalLabel, Record<EvalLabel, number>> {
  const matrix = {} as Record<EvalLabel, Record<EvalLabel, number>>;
  for (const expected of LABELS) {
    matrix[expected] = {
      passed: 0,
      flaky: 0,
      defect: 0,
      "robot-error": 0,
      "needs-review": 0,
    };
  }
  return matrix;
}

export function computeMetrics(
  evaluations: CaseEvaluation[],
  pick: (item: CaseEvaluation) => EvalLabel,
): ClassifierMetrics {
  const matrix = emptyMatrix();
  const byCategory = {} as ClassifierMetrics["byCategory"];
  for (const label of LABELS) {
    byCategory[label] = { total: 0, correct: 0, accuracy: 0 };
  }

  let correct = 0;
  let hiddenDefects = 0;
  let defectsTotal = 0;
  let defectsVisible = 0;
  const errors: ClassifierMetrics["errors"] = [];

  for (const item of evaluations) {
    const got = pick(item);
    matrix[item.expected][got] += 1;
    byCategory[item.expected].total += 1;
    if (item.expected === "defect") {
      defectsTotal += 1;
      if (got === "defect" || got === "needs-review") defectsVisible += 1;
      if (got === "robot-error") hiddenDefects += 1;
    }
    if (got === item.expected) {
      correct += 1;
      byCategory[item.expected].correct += 1;
    } else {
      errors.push({
        id: item.id,
        description: item.description,
        expected: item.expected,
        got,
        hiddenDefect: item.expected === "defect" && got === "robot-error",
        reason: item.reason,
        failedChecks: item.failedChecks,
      });
    }
  }

  for (const label of LABELS) {
    const cat = byCategory[label];
    cat.accuracy = cat.total ? Math.round((cat.correct / cat.total) * 1000) / 10 : 0;
  }

  const total = evaluations.length;
  return {
    total,
    correct,
    accuracy: total ? Math.round((correct / total) * 1000) / 10 : 0,
    hiddenDefects,
    defectsTotal,
    defectsVisible,
    matrix,
    byCategory,
    errors,
  };
}

export function checkRegressions(evaluations: CaseEvaluation[], baseline: EvalBaseline): RegressionReport {
  const byId = new Map(evaluations.map((e) => [e.id, e]));
  const baselineSet = new Set(baseline.passingCases);
  const regressedCases: RegressionReport["regressedCases"] = [];
  const hiddenDefectCases: RegressionReport["hiddenDefectCases"] = [];
  const improvedCases: string[] = [];

  for (const id of baseline.passingCases) {
    const item = byId.get(id);
    if (!item || item.actual !== item.expected) {
      regressedCases.push({
        id,
        expected: item?.expected ?? "passed",
        actual: item?.actual ?? "robot-error",
      });
    }
  }

  for (const item of evaluations) {
    if (item.expected === "defect" && item.actual === "robot-error") {
      hiddenDefectCases.push({ id: item.id, expected: item.expected, actual: item.actual });
    }
    if (!baselineSet.has(item.id) && item.actual === item.expected) {
      improvedCases.push(item.id);
    }
  }

  const ok = regressedCases.length === 0 && hiddenDefectCases.length <= baseline.maxHiddenDefects;
  return { ok, regressedCases, hiddenDefectCases, improvedCases };
}

function wrapBrowserForFault(browser: Browser, fault: "closed-page" | "crashed-page"): Browser {
  return new Proxy(browser, {
    get(target, prop, receiver) {
      if (prop === "newContext") {
        return async (...args: Parameters<Browser["newContext"]>) => {
          const context = await target.newContext(...args);
          const origNewPage = context.newPage.bind(context);
          context.newPage = async () => {
            const page = await origNewPage();
            if (fault === "closed-page") {
              await page.close();
              return page;
            }
            const origGoto = page.goto.bind(page);
            page.goto = async (...gotoArgs) => {
              const response = await origGoto(...gotoArgs);
              // chrome://kill ends the renderer. CDP Page.crash and chrome://crash sometimes
              // left a dead tab without Playwright ever emitting "crash".
              const crashed = page.waitForEvent("crash", { timeout: 10_000 });
              void origGoto("chrome://kill").catch(() => {});
              await crashed;
              return response;
            };
            return page;
          };
          return context;
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

async function allocateClosedLocalPort(): Promise<number> {
  const probe = createNetServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => probe.close((err) => (err ? reject(err) : resolve())));
  return port;
}

const TINY_PNG = Buffer.from("iVBORw0KGgo=", "base64");

export async function runEvaluation(dataset: EvalDataset): Promise<CaseEvaluation[]> {
  let activeCase: EvalCase | undefined;
  let hits = new Map<string, number>();

  const server: Server = createServer((req, res) => {
    const urlPath = (req.url ?? "/").split("?")[0]!;
    const current = activeCase;
    const seq = current?.fixture.sequence?.[urlPath];
    let route: RouteResponse | undefined;
    if (seq && seq.length > 0) {
      const count = hits.get(urlPath) ?? 0;
      hits.set(urlPath, count + 1);
      route = seq[Math.min(count, seq.length - 1)];
    } else {
      route = current?.fixture.routes?.[urlPath];
    }

    if (!route && urlPath.endsWith(".png")) {
      res.writeHead(200, { "content-type": "image/png" }).end(TINY_PNG);
      return;
    }
    if (!route) {
      res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      return;
    }

    const send = () => {
      if (res.writableEnded || res.destroyed) return;
      const contentType = route.contentType ?? "text/html; charset=utf-8";
      const body = route.body ?? route.html ?? "";
      res.writeHead(route.status ?? 200, { "content-type": contentType }).end(body);
    };

    if (route.delayMs && route.delayMs > 0) {
      const timer = setTimeout(send, route.delayMs);
      res.on("close", () => clearTimeout(timer));
    } else {
      send();
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const unreachableUrl = `http://127.0.0.1:${await allocateClosedLocalPort()}`;
  const outDir = await mkdtemp(path.join(tmpdir(), "alfredo-eval-"));

  // At most 2 browser instances are launched across the entire evaluation:
  // one live browser shared by normal and page-fault cases, and one pre-closed browser for the disconnected case.
  const browser = await chromium.launch();
  let closedBrowser: Browser | undefined;
  const needsDisconnected = dataset.cases.some((c) => c.fixture.browserFault === "disconnected");
  if (needsDisconnected) {
    closedBrowser = await chromium.launch();
    await closedBrowser.close();
  }

  const evaluations: CaseEvaluation[] = [];
  try {
    for (const testCase of dataset.cases) {
      activeCase = testCase;
      hits = new Map<string, number>();

      const catalog = parseCatalog({
        settings: {
          timeoutMs: testCase.settings?.timeoutMs ?? 1500,
          acceptStatus: testCase.settings?.acceptStatus ?? [],
          ignoreConsoleErrors: testCase.settings?.ignoreConsoleErrors ?? [],
          ignoreRequests: testCase.settings?.ignoreRequests ?? [],
        },
        environments: [
          {
            name: "eval",
            baseUrl: testCase.fixture.unreachableHost ? unreachableUrl : baseUrl,
          },
        ],
        screens: [
          {
            name: testCase.id,
            title: testCase.description,
            path: testCase.screen.path,
            waitFor: testCase.screen.waitFor,
            steps: testCase.screen.steps ?? [],
            expectUrl: testCase.screen.expectUrl,
            elements: testCase.screen.elements ?? [],
          },
        ],
      });

      const env = catalog.environments[0]!;
      const screen = catalog.screens[0]!;
      if (testCase.screen.rawInvalidSteps) {
        screen.steps = testCase.screen.rawInvalidSteps as never;
      }

      let caseBrowser: Browser = browser;
      if (testCase.fixture.browserFault === "disconnected") {
        caseBrowser = closedBrowser!;
      } else if (testCase.fixture.browserFault) {
        caseBrowser = wrapBrowserForFault(browser, testCase.fixture.browserFault);
      }

      const ctx: RunContext = {
        browser: caseBrowser,
        catalog,
        resultsDir: outDir,
        runId: "eval-run",
      };

      const result = await runScreen(ctx, env, screen, undefined);
      const actual = result.status as EvalLabel;
      const legacy = legacyScreenStatus(result);
      const failedChecks = result.checks
        .filter((c) => c.status === "fail")
        .map(({ name, message, failureKind }) => ({ name, message, failureKind }));

      evaluations.push({
        id: testCase.id,
        description: testCase.description,
        expected: testCase.expected,
        reason: testCase.reason,
        actual,
        legacy,
        attempts: result.attempts,
        durationMs: result.durationMs,
        failedChecks,
      });
    }
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(outDir, { recursive: true, force: true });
  }

  return evaluations;
}

function pad(text: string, width: number, right = false): string {
  return right ? text.padStart(width) : text.padEnd(width);
}

function formatMatrix(title: string, matrix: Record<EvalLabel, Record<EvalLabel, number>>): string {
  const colWidth = 13;
  const header = [
    pad("expected \\ got", 16),
    ...LABELS.map((l) => pad(l, colWidth, true)),
    pad("total", 8, true),
  ].join(" ");
  const divider = "-".repeat(header.length);
  const rows = LABELS.map((expected) => {
    const counts = LABELS.map((got) => matrix[expected][got]);
    const total = counts.reduce((sum, n) => sum + n, 0);
    return [
      pad(expected, 16),
      ...counts.map((n) => pad(String(n), colWidth, true)),
      pad(String(total), 8, true),
    ].join(" ");
  });
  return [title, header, divider, ...rows].join("\n");
}

function formatCategoryTable(current: ClassifierMetrics, legacy: ClassifierMetrics): string {
  const header = [
    pad("category", 16),
    pad("cases", 7, true),
    pad("current", 16, true),
    pad("legacy", 16, true),
  ].join(" ");
  const divider = "-".repeat(header.length);
  const rows = LABELS.map((label) => {
    const c = current.byCategory[label];
    const l = legacy.byCategory[label];
    return [
      pad(label, 16),
      pad(String(c.total), 7, true),
      pad(`${c.correct}/${c.total} (${c.accuracy.toFixed(1)}%)`, 16, true),
      pad(`${l.correct}/${l.total} (${l.accuracy.toFixed(1)}%)`, 16, true),
    ].join(" ");
  });
  return ["Accuracy by category", header, divider, ...rows].join("\n");
}

function formatFailedChecks(
  checks: Array<{ name: string; message?: string; failureKind?: CheckResult["failureKind"] }>,
): string {
  return checks
    .map((c) => `${c.name}: ${c.message ?? "failed"}${c.failureKind ? ` [${c.failureKind}]` : ""}`)
    .join(" | ");
}

function explainCurrentError(err: ClassifierMetrics["errors"][number]): string {
  const hasNetworkFail = err.failedChecks.some((c) => c.name === "no failed requests");
  const hasNavReview = err.failedChecks.some((c) => c.name === "page opens" && c.failureKind === "needs-review");
  if (err.expected === "needs-review" && err.got === "defect" && hasNavReview && hasNetworkFail) {
    return "The failed navigation also triggered the network listener ('no failed requests'), which classifyFailure treats as defect evidence.";
  }
  if (err.expected === "defect" && err.got === "needs-review") {
    return "The runner only saw a timeout/missing marker and kept it as needs-review rather than guessing between a product bug and a stale selector.";
  }
  if (err.expected === "robot-error" && err.got === "needs-review") {
    return "A missing element looks the same as a removed product control at runtime, so the classifier keeps it as needs-review instead of hiding it.";
  }
  return `Classifier returned ${err.got} from the recorded checks.`;
}

function explainLegacyError(err: ClassifierMetrics["errors"][number]): string {
  if (err.got === "robot-error") {
    const matched = err.failedChecks
      .map((c) => c.message?.match(LEGACY_ROBOT_ERROR_PATTERN)?.[0])
      .find((m): m is string => Boolean(m));
    return matched
      ? `Keyword regex matched "${matched}" in the failure message and classified it as robot-error.`
      : "Legacy rule classified this failure as robot-error.";
  }
  return "Legacy keyword regex had no match in the failure message (and no needs-review state), so it fell back to defect.";
}

export function formatReport(
  evaluations: CaseEvaluation[],
  current: ClassifierMetrics,
  legacy: ClassifierMetrics,
  regression?: RegressionReport,
): string {
  const lines: string[] = [];
  lines.push(`Alfredo failure classification evaluation (${evaluations.length} end-to-end cases)`);
  lines.push("=".repeat(78));
  lines.push(
    `Current classifier : ${current.correct}/${current.total} (${current.accuracy.toFixed(1)}%) | ` +
      `hidden defects (defect -> robot-error): ${current.hiddenDefects} | ` +
      `defects kept visible: ${current.defectsVisible}/${current.defectsTotal}`,
  );
  lines.push(
    `Legacy keyword rule: ${legacy.correct}/${legacy.total} (${legacy.accuracy.toFixed(1)}%) | ` +
      `hidden defects (defect -> robot-error): ${legacy.hiddenDefects} | ` +
      `defects kept visible: ${legacy.defectsVisible}/${legacy.defectsTotal}`,
  );
  lines.push("");
  lines.push(formatMatrix("Expected vs Actual (Current classifier)", current.matrix));
  lines.push("");
  lines.push(formatCategoryTable(current, legacy));
  lines.push("");
  lines.push(formatMatrix("Expected vs Actual (Legacy keyword rule)", legacy.matrix));
  lines.push("");
  lines.push(`Errors — Current classifier (${current.errors.length})`);
  lines.push("-".repeat(78));
  if (current.errors.length === 0) {
    lines.push("None.");
  } else {
    for (const err of current.errors) {
      const tag = err.hiddenDefect ? " [HIDDEN DEFECT]" : "";
      lines.push(`- ${err.id}: expected ${err.expected}, got ${err.got}${tag}`);
      lines.push(`  Why expected: ${err.reason}`);
      lines.push(`  Why got     : ${explainCurrentError(err)}`);
      if (err.failedChecks.length) lines.push(`  Observed    : ${formatFailedChecks(err.failedChecks)}`);
    }
  }
  lines.push("");
  lines.push(`Errors — Legacy keyword rule (${legacy.errors.length})`);
  lines.push("-".repeat(78));
  if (legacy.errors.length === 0) {
    lines.push("None.");
  } else {
    for (const err of legacy.errors) {
      const tag = err.hiddenDefect ? " [HIDDEN DEFECT]" : "";
      lines.push(`- ${err.id}: expected ${err.expected}, got ${err.got}${tag}`);
      lines.push(`  Why got     : ${explainLegacyError(err)}`);
      if (err.failedChecks.length) lines.push(`  Observed    : ${formatFailedChecks(err.failedChecks)}`);
    }
  }

  if (regression) {
    lines.push("");
    lines.push("CI regression gate");
    lines.push("-".repeat(78));
    if (regression.ok) {
      lines.push("PASS: no baseline-passing case regressed and hidden defects stayed at 0.");
    } else {
      lines.push("FAIL: classification regression gate failed.");
      for (const r of regression.regressedCases) {
        lines.push(`- Regression: ${r.id} (expected ${r.expected}, got ${r.actual})`);
      }
      for (const h of regression.hiddenDefectCases) {
        lines.push(`- Hidden defect: ${h.id} (expected ${h.expected}, got ${h.actual})`);
      }
    }
    if (regression.improvedCases.length > 0) {
      lines.push(`Note: newly passing case(s) not yet in baseline: ${regression.improvedCases.join(", ")}`);
    }
  }

  return lines.join("\n");
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const { values } = parseArgs({
    options: {
      cases: { type: "string", default: "eval/cases.json" },
      baseline: { type: "string", default: "eval/baseline.json" },
      json: { type: "boolean", default: false },
      "no-gate": { type: "boolean", default: false },
    },
  });

  const dataset = JSON.parse(await readFile(path.resolve(values.cases), "utf8")) as EvalDataset;
  const evaluations = await runEvaluation(dataset);
  const current = computeMetrics(evaluations, (e) => e.actual);
  const legacy = computeMetrics(evaluations, (e) => e.legacy);

  let regression: RegressionReport | undefined;
  if (!values["no-gate"]) {
    const baseline = JSON.parse(await readFile(path.resolve(values.baseline), "utf8")) as EvalBaseline;
    regression = checkRegressions(evaluations, baseline);
  }

  if (values.json) {
    console.log(JSON.stringify({ current, legacy, regression, evaluations }, null, 2));
  } else {
    console.log(formatReport(evaluations, current, legacy, regression));
  }

  if (regression && !regression.ok) {
    process.exitCode = 1;
  }
}
