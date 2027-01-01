import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "playwright";
import { StepSchema } from "./types.js";
import { fillTemplate, resolveUrl } from "./config.js";
import type {
  Auth,
  Catalog,
  CheckResult,
  ElementCheck,
  Environment,
  Screen,
  ScreenResult,
  Step,
} from "./types.js";

export interface RunContext {
  browser: Browser;
  catalog: Catalog;
  /** Directory where screenshots are written. */
  resultsDir: string;
  runId: string;
  /** Extra checks on the loaded page, for rules a catalog file cannot express. */
  inspect?: (page: Page, env: Environment, screen: Screen) => Promise<CheckResult[]>;
}

export function classifyFailure(checks: CheckResult[]): "defect" | "robot-error" | "needs-review" {
  const failed = checks.filter((c) => c.status === "fail");
  // Explicit evidence wins over incidental words in messages. Unknown exceptions need review.
  if (failed.some((c) => c.failureKind === "defect" || (!c.failureKind && (c.name.startsWith("element:") || c.name === "no console errors" || c.name === "no failed requests" || c.name.startsWith("url matches"))))) return "defect";
  if (failed.some((c) => c.failureKind !== "robot-error")) return "needs-review";
  return "robot-error";
}

/** Thrown to stop a screen early: later checks depend on the page having loaded. */
class StopScreen extends Error {}

const msg = (err: unknown): string => (err instanceof Error ? err.message.split("\n")[0]! : String(err)).slice(0, 400);

function matchesAny(patterns: string[], text: string): boolean {
  return patterns.some((p) => new RegExp(p).test(text));
}

export async function runStep(page: Page, step: Step, env: Environment, timeout: number): Promise<void> {
  const locator = page.locator(step.selector).first();
  const value = fillTemplate(step.value ?? "", env);
  switch (step.action) {
    case "click":
      return locator.click({ timeout });
    case "fill":
      return locator.fill(value, { timeout });
    case "select":
      await locator.selectOption(value, { timeout });
      return;
    case "press":
      return locator.press(value, { timeout });
    case "check":
      return locator.check({ timeout });
    case "expect": {
      const wanted = value ? page.locator(step.selector).filter({ hasText: value }) : page.locator(step.selector);
      try {
        await wanted.first().waitFor({ state: "visible", timeout });
      } catch {
        const got = await page.locator(step.selector).allInnerTexts().catch(() => []);
        throw new Error(`expected ${value ? `"${value}" in ` : ""}${step.selector}, got ${got.length ? `"${got.join(" | ").slice(0, 120)}"` : "nothing"}`);
      }
      return;
    }
    case "expectNone":
      try {
        await locator.waitFor({ state: "hidden", timeout });
      } catch {
        throw new Error(`expected no ${step.selector}, it is still there`);
      }
      return;
  }
}

/** Logs in once per environment and returns the storage state so screens do not log in again. */
export async function loginOnce(
  browser: Browser,
  catalog: Catalog,
  env: Environment,
): Promise<Awaited<ReturnType<BrowserContext["storageState"]>>> {
  const auth = catalog.auth as Auth;
  const { timeoutMs, viewport } = catalog.settings;
  const context = await browser.newContext({ viewport });
  try {
    const page = await context.newPage();
    await page.goto(resolveUrl(env, auth.path), { timeout: timeoutMs, waitUntil: "domcontentloaded" });
    for (const step of auth.steps) await runStep(page, step, env, timeoutMs);
    await page.locator(auth.waitFor).first().waitFor({ state: "visible", timeout: timeoutMs });
    return await context.storageState();
  } catch (err) {
    throw new Error(`Login failed in environment "${env.name}": ${msg(err)}`);
  } finally {
    await context.close();
  }
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

const locks = new Map<string, Promise<unknown>>();

/** Runs `work` after every earlier holder of the same lock name has finished. */
export function withLock<T>(name: string | undefined, work: () => Promise<T>): Promise<T> {
  if (!name) return work();
  const next = (locks.get(name) ?? Promise.resolve()).then(work);
  locks.set(name, next.catch(() => {}));
  return next;
}

/**
 * Removes the record a flow created. Does nothing when there is no record with this mark.
 * shortcut: a record that takes more than 3 s to be listed is taken as absent, and a killed process skips cleanup.
 */
async function cleanUp(page: Page, url: string, env: Environment, screen: Screen, mark: string, timeout: number): Promise<CheckResult | undefined> {
  const steps = screen.cleanup!;
  const first = steps.findIndex((s) => s.action === "click");
  const record = page.locator(steps[first]!.selector).first();
  const open = async () => {
    await page.goto(url, { timeout, waitUntil: "domcontentloaded" });
    await page.locator(screen.waitFor).first().waitFor({ state: "visible", timeout });
    for (const step of steps.slice(0, first)) await runStep(page, step, env, timeout);
  };
  const listed = () => record.waitFor({ state: "visible", timeout: Math.min(timeout, 3000) }).then(() => true, () => false);
  try {
    await open();
    if (!(await listed())) return;
    for (const step of steps.slice(first)) await runStep(page, step, env, timeout);
    await open();
    if (await listed()) throw new Error("the record is still listed");
  } catch (err) {
    return { name: "cleanup: test record removed", status: "fail", message: `delete "${mark}" by hand: ${msg(err)}`, failureKind: "needs-review" };
  }
}

async function checkElement(page: Page, check: ElementCheck, timeout: number, failureKind: () => "robot-error" | "needs-review"): Promise<CheckResult> {
  const name = `element: ${check.description ?? check.selector}`;
  const locator = page.locator(check.selector);
  try {
    // Waits until at least the first match is visible: avoids racing the render.
    if ((check.minCount ?? 1) > 0 && check.count !== 0) {
      await locator.first().waitFor({ state: "visible", timeout });
    }
    const count = await locator.count();
    if (check.count !== undefined && count !== check.count) {
      return { name, status: "fail", message: `expected ${check.count} element(s), found ${count}` };
    }
    const min = check.minCount ?? (check.count === undefined ? 1 : 0);
    if (count < min) return { name, status: "fail", message: `expected at least ${min} element(s), found ${count}` };

    if (check.text !== undefined) {
      const text = ((await locator.first().textContent({ timeout })) ?? "").trim();
      if (!text.includes(check.text)) {
        return { name, status: "fail", message: `expected text "${check.text}", found "${text.slice(0, 120)}"` };
      }
    }
    if (check.value !== undefined) {
      const value = await locator.first().inputValue({ timeout });
      if (value !== check.value) {
        return { name, status: "fail", message: `expected value "${check.value}", found "${value}"` };
      }
    }
    if (check.uniqueAttribute) {
      const values = await locator.evaluateAll(
        (nodes, attr) => nodes.map((n) => n.getAttribute(attr) ?? ""),
        check.uniqueAttribute,
      );
      const dupes = values.filter((v, i) => values.indexOf(v) !== i);
      if (dupes.length) {
        return {
          name,
          status: "fail",
          message: `"${check.uniqueAttribute}" is not unique: ${new Set(dupes).size} value(s) repeated across ${values.length} elements (e.g. ${[...new Set(dupes)][0]})`,
        };
      }
    }
    if (check.attributeNotEmpty) {
      const values = await locator.evaluateAll(
        (nodes, attr) => nodes.map((n) => n.getAttribute(attr) ?? ""),
        check.attributeNotEmpty,
      );
      const empty = values.filter((v) => v.trim() === "").length;
      if (empty) return { name, status: "fail", message: `${empty} element(s) have an empty "${check.attributeNotEmpty}"` };
    }
    return { name, status: "pass" };
  } catch (err) {
    return { name, status: "fail", message: msg(err), failureKind: failureKind() };
  }
}

/** One attempt of one screen in one environment. Never throws: failures become results. */
async function attemptScreen(
  ctx: RunContext,
  env: Environment,
  screen: Screen,
  storageState: StorageState | undefined,
): Promise<Omit<ScreenResult, "attempts" | "flaky" | "screenshot"> & { page?: Page; cleanup?: () => Promise<CheckResult | undefined>; close: () => Promise<void> }> {
  const { settings } = ctx.catalog;
  const timeout = settings.timeoutMs;
  const url = resolveUrl(env, screen.path);
  const started = Date.now();
  // Each attempt gets its own mark, so a flow only ever finds the record it made itself.
  const mark = `alfredo-${started.toString(36)}-${randomBytes(3).toString("hex")}`;
  screen = JSON.parse(JSON.stringify(screen).replaceAll("{{mark}}", mark)) as Screen;

  let context: BrowserContext | undefined;
  let page: Page;
  try {
    context = await ctx.browser.newContext({
      viewport: settings.viewport,
      storageState: screen.login ? storageState : undefined,
    });
    page = await context.newPage();
  } catch (err) {
    const kind = ctx.browser.isConnected() ? "needs-review" : "robot-error";
    return {
      screen: screen.name, title: screen.title ?? screen.name, environment: env.name, url,
      status: "defect", durationMs: Date.now() - started,
      checks: [{ name: "browser setup", status: "fail", message: msg(err), failureKind: kind }],
      consoleErrors: [], failedRequests: [], close: async () => { await context?.close().catch(() => {}); },
    };
  }
  let crashed = false;
  page.on("crash", () => { crashed = true; });
  const executionFailure = (): "robot-error" | "needs-review" =>
    !ctx.browser.isConnected() || page.isClosed() || crashed ? "robot-error" : "needs-review";
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  const checks: CheckResult[] = [];
  let receivedDocumentResponse = false;

  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    // Browsers log "Failed to load resource" for every failed request; the network check reports those with the URL.
    if (/^Failed to load resource/i.test(text)) return;
    if (!matchesAny(settings.ignoreConsoleErrors, text)) consoleErrors.push(text.slice(0, 300));
  });
  page.on("pageerror", (e) => {
    if (!matchesAny(settings.ignoreConsoleErrors, e.message)) consoleErrors.push(`Uncaught: ${e.message.slice(0, 300)}`);
  });
  page.on("requestfailed", (r) => {
    const reason = r.failure()?.errorText ?? "failed";
    // Navigations that are replaced by another navigation are cancelled on purpose.
    if (reason === "net::ERR_ABORTED") return;
    if (!matchesAny(settings.ignoreRequests, r.url())) failedRequests.push(`${r.method()} ${r.url()} (${reason})`);
  });
  page.on("response", (r) => {
    const request = r.request();
    const status = r.status();
    if (request.isNavigationRequest()) {
      // A redirect can lead to an unreachable host without ever opening a document.
      const redirects = [301, 302, 303, 307, 308].includes(status) && r.headers().location;
      if (!redirects && r.frame() === page.mainFrame()) receivedDocumentResponse = true;
      if (settings.acceptStatus.includes(status)) return;
    }
    if (status >= 400 && !matchesAny(settings.ignoreRequests, r.url())) {
      failedRequests.push(`${request.method()} ${r.url()} (HTTP ${status})`);
    }
  });

  const close = async () => { await context.close().catch(() => {}); };
  try {
    // Validate configuration and selectors on a blank page, independently of the target page.
    for (const step of screen.steps) {
      if (!StepSchema.safeParse(step).success) {
        checks.push({ name: "step configuration", status: "fail", message: "Invalid step configuration", failureKind: "robot-error" });
        throw new StopScreen();
      }
    }
    for (const selector of [screen.waitFor, ...[...screen.steps, ...(screen.cleanup ?? [])].map((step) => step.selector), ...screen.elements.map((element) => element.selector)]) {
      try {
        await page.locator(selector).count();
      } catch (err) {
        checks.push({ name: "selector configuration", status: "fail", message: msg(err), failureKind: "robot-error" });
        throw new StopScreen();
      }
    }

    // 1. Navigate, then verify the loaded marker before accepting an error status.
    const response = await page.goto(url, { timeout, waitUntil: "domcontentloaded" }).catch((err: unknown) => {
      checks.push({ name: "page opens", status: "fail", message: msg(err), failureKind: executionFailure() });
      throw new StopScreen();
    });
    const status = response?.status() ?? 0;
    if ((status >= 400 && !settings.acceptStatus.includes(status)) || status === 0) {
      checks.push({ name: "page opens", status: "fail", message: `HTTP ${status}`, failureKind: status === 0 ? "needs-review" : "defect" });
      throw new StopScreen();
    }
    const pageCheck: CheckResult = status >= 400
      ? { name: "page opens", status: "skipped", message: `HTTP ${status} accepted by configuration; loaded marker not verified` }
      : { name: "page opens", status: "pass", message: `HTTP ${status}` };
    checks.push(pageCheck);

    // 2. The "loaded" marker is visible.
    try {
      await page.locator(screen.waitFor).first().waitFor({ state: "visible", timeout });
      checks.push({ name: `loaded: ${screen.waitFor}`, status: "pass" });
      if (status >= 400) {
        pageCheck.status = "pass";
        pageCheck.message = `HTTP ${status} accepted by configuration; loaded marker verified`;
        delete pageCheck.failureKind;
      }
    } catch (err) {
      if (status >= 400 && executionFailure() === "needs-review") {
        pageCheck.status = "fail";
        pageCheck.failureKind = "needs-review";
      }
      checks.push({ name: `loaded: ${screen.waitFor}`, status: "fail", message: msg(err), failureKind: executionFailure() });
      throw new StopScreen();
    }

    // 3. Steps, then URL expectation.
    for (const step of screen.steps) {
      const label = `step: ${step.action} ${step.selector}`;
      try {
        await runStep(page, step, env, timeout);
        checks.push({ name: label, status: "pass" });
      } catch (err) {
        const kind = executionFailure();
        // A step that expects something is a check: when it fails, the product is wrong.
        checks.push({ name: label, status: "fail", message: msg(err), failureKind: step.action.startsWith("expect") && kind !== "robot-error" ? "defect" : kind });
        throw new StopScreen();
      }
    }
    if (screen.expectUrl) {
      const re = new RegExp(screen.expectUrl);
      try {
        await page.waitForURL(re, { timeout });
        checks.push({ name: `url matches ${screen.expectUrl}`, status: "pass" });
      } catch (err) {
        const kind = executionFailure();
        checks.push(kind === "robot-error"
          ? { name: `url matches ${screen.expectUrl}`, status: "fail", message: msg(err), failureKind: kind }
          : { name: `url matches ${screen.expectUrl}`, status: "fail", message: `current URL is ${page.url()}` });
      }
    }

    // 4. Key elements.
    for (const el of screen.elements) checks.push(await checkElement(page, el, timeout, executionFailure));
    if (ctx.inspect) checks.push(...(await ctx.inspect(page, env, screen)));
  } catch (err) {
    if (!(err instanceof StopScreen)) checks.push({ name: "robot", status: "fail", message: msg(err), failureKind: executionFailure() });
  }

  // 5. Console and network hygiene, evaluated after everything else had time to happen.
  if (receivedDocumentResponse) {
    checks.push(
      consoleErrors.length
        ? { name: "no console errors", status: "fail", message: `${consoleErrors.length} error(s), first: ${consoleErrors[0]}` }
        : { name: "no console errors", status: "pass" },
      failedRequests.length
        ? { name: "no failed requests", status: "fail", message: `${failedRequests.length} request(s), first: ${failedRequests[0]}` }
        : { name: "no failed requests", status: "pass" },
    );
  } else {
    // Keep the captured diagnostics, but let the navigation check explain the failed attempt.
    checks.push(
      { name: "no console errors", status: "skipped", message: "No document response" },
      { name: "no failed requests", status: "skipped", message: "No document response" },
    );
  }

  return {
    screen: screen.name,
    title: screen.title ?? screen.name,
    environment: env.name,
    url,
    status: checks.some((c) => c.status === "fail") ? "defect" : "passed",
    durationMs: Date.now() - started,
    checks,
    consoleErrors,
    failedRequests,
    page,
    cleanup: screen.cleanup && (() => cleanUp(page, url, env, screen, mark, timeout)),
    close,
  };
}

/** Runs a screen with retries and takes a full-page screenshot when the final attempt failed. */
export async function runScreen(
  ctx: RunContext,
  env: Environment,
  screen: Screen,
  storageState: StorageState | undefined,
): Promise<ScreenResult> {
  const maxAttempts = 2;
  let attempt = 0;
  let failedBefore = false;
  const leftovers: CheckResult[] = [];
  for (;;) {
    attempt++;
    const r = await attemptScreen(ctx, env, screen, storageState);
    const { page, cleanup, close, ...result } = r;
    const tidy = async () => {
      const left = await cleanup?.();
      if (left) leftovers.push(left);
    };
    if ((result.status === "defect" || result.status === "robot-error" || result.status === "fail") && attempt < maxAttempts) {
      failedBefore = true;
      await tidy();
      await close();
      continue;
    }
    let screenshot: string | undefined;
    if ((result.status === "defect" || result.status === "robot-error" || result.status === "fail") && page) {
      const rel = path.posix.join("screenshots", ctx.runId, `${env.name}__${screen.name}.png`);
      try {
        await mkdir(path.dirname(path.join(ctx.resultsDir, rel)), { recursive: true });
        await page.screenshot({ path: path.join(ctx.resultsDir, rel), fullPage: true, timeout: 10_000 });
        screenshot = rel;
      } catch {
        /* a screenshot problem must never hide the real failure */
      }
    }
    await tidy();
    await close();
    let status = result.status === "passed" && failedBefore ? "flaky" : result.status === "defect" ? classifyFailure(result.checks) : result.status;
    // A record left behind must not hide behind a pass.
    if (leftovers.length && (status === "passed" || status === "flaky")) status = "needs-review";
    return { ...result, checks: [...result.checks, ...leftovers], status, attempts: attempt, flaky: status === "flaky", screenshot };
  }
}
