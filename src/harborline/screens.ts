/** Opens every catalog screen in the browser and holds it against the API and the release notes. */
import type { Browser, Page } from "playwright";
import { runScreen, type RunContext } from "../../starter/src/runner.js";
import { SettingsSchema, type Catalog, type CheckResult, type ScreenResult } from "../../starter/src/types.js";
import { Api, pool, type Row } from "./api.js";
import { resolvePath, type CatalogScreen } from "./catalog.js";
import { PASSWORD, userOf, type Env, type Profile } from "./config.js";
import { classifyCustomerLabelMismatch, customerLabel, type HarborlineVersion } from "./versions.js";

export interface Visit { screen: CatalogScreen; path: string; result: ScreenResult }

export interface Shown {
  heading: string;
  pager: string;
  rows: { label: string; text: string }[][];
  rowIds: string[];
  foot: string[];
  facts: [string, string][];
  labels: string[];
}

export async function readPage(page: Page): Promise<Shown> {
  // tsx wraps named functions in a __name() helper the page does not have.
  await page.evaluate("window.__name = (f) => f");
  return page.evaluate(() => {
    const text = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
    const all = (selector: string) => Array.from(document.querySelectorAll(`main ${selector}`));
    return {
      heading: text(all("h1")[0]),
      pager: text(all("nav.pager span")[0]),
      rows: all("div.scroll tbody tr").map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => ({ label: td.getAttribute("data-label") ?? "", text: text(td) }))),
      rowIds: all("div.scroll tbody tr").map((tr) => (tr.querySelector("a")?.getAttribute("href") ?? "").split("/").pop()!),
      foot: all("tfoot td, tfoot th").map(text),
      facts: all("dl.facts > div").map((d) => [text(d.querySelector("dt")), text(d.querySelector("dd"))] as [string, string]),
      labels: all("th, dt, label, legend, h2, h3").map(text),
    };
  });
}

/** "4,424.30" / "3%" as numbers; undefined for anything that is not just a number. */
export function numberIn(text: string): number | undefined {
  return /^-?[\d,]+(\.\d+)?%?$/.test(text) ? Number(text.replace(/[,%]/g, "")) : undefined;
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.005;

function numbersOf(row: Row): number[] {
  return Object.values(row).filter((v) => typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v))).map(Number);
}

/** What the page shows that the API of the same page does not say. */
export function compareWithApi(shown: Shown, body: any): { rule: string; expected: string; observed: string }[] {
  const issues: { rule: string; expected: string; observed: string }[] = [];
  const differ = (rule: string, expected: unknown, observed: unknown) => issues.push({ rule, expected: String(expected).slice(0, 200), observed: String(observed).slice(0, 200) });
  if (Array.isArray(body?.rows)) {
    const rows = body.rows as Row[];
    const pager = /^([\d,]+) records? · page (\d+) of (\d+)/.exec(shown.pager);
    if (pager && (Number(pager[1]!.replace(/,/g, "")) !== body.total || Number(pager[2]) !== body.page || Number(pager[3]) !== body.pages)) {
      differ("screen-vs-api: record count", `${body.total} records · page ${body.page} of ${body.pages}`, shown.pager);
    }
    if (rows.length && shown.rows.length !== rows.length) differ("screen-vs-api: row count", `${rows.length} rows`, `${shown.rows.length} rows`);
    else shown.rows.forEach((cells, index) => {
      const row = rows[index];
      if (!row) return;
      if (row.id !== undefined && shown.rowIds[index] && String(row.id) !== shown.rowIds[index] && rows.some((r) => String(r.id) === shown.rowIds[index])) differ("screen-vs-api: row order", row.id, shown.rowIds[index]);
      for (const cell of cells) {
        const value = numberIn(cell.text);
        if (value === undefined) continue;
        const known = numbersOf(row);
        if (!known.some((n) => close(n, value) || close(n * 100, value))) differ(`screen-vs-api: ${cell.label}`, `a value of ${JSON.stringify(row)}`, cell.text);
      }
    });
    const totals = body.totals ? numbersOf(body.totals) : [];
    for (const cell of shown.foot) {
      const value = numberIn(cell);
      if (value !== undefined && totals.length && !totals.some((n) => close(n, value))) differ("screen-vs-api: totals", JSON.stringify(body.totals), cell);
    }
  }
  if (body?.fields && !Array.isArray(body.fields)) {
    for (const [label, text] of shown.facts) {
      if (!(label in body.fields)) continue;
      const value = body.fields[label];
      const onScreen = numberIn(text);
      const same = onScreen !== undefined && value !== "" && !Number.isNaN(Number(value)) ? close(Number(value), onScreen) : text === String(value) || text === "—" || String(value).startsWith(text) || text.startsWith(String(value));
      if (!same) differ(`screen-vs-api: ${label}`, value, text);
    }
  }
  return issues;
}

/** Wording the release notes change, by screen: what the script expects for a given version. */
export function expectedWording(screen: string, version: HarborlineVersion): { present: string[]; absent: string[] } {
  const present: string[] = [];
  const absent: string[] = [];
  const want = (since: boolean, label: string) => (since ? present : absent).push(label);
  if (screen === "customer-list" || screen === "customer-record") {
    const view = screen === "customer-list" ? "list" : "record";
    for (const label of ["credit", "representative"] as const) {
      const now = customerLabel(version, view, label);
      present.push(now);
      for (const other of ["4.2", "4.3", "4.4"] as const) if (customerLabel(other, view, label) !== now) absent.push(customerLabel(other, view, label));
    }
  }
  if (screen === "order-list") want(version !== "4.2", "Requested");
  if (screen === "customer-new" || screen === "customer-edit") want(version !== "4.2", "Billing");
  if (screen === "product-list") want(version === "4.4", "weight");
  return { present, absent: [...new Set(absent)] };
}

/** A wording mismatch is a defect of nobody until someone says whether the script or the system is old. */
export function wordingChecks(screen: string, version: HarborlineVersion, labels: string[]): CheckResult[] {
  const { present, absent } = expectedWording(screen, version);
  const has = (word: string) => labels.some((label) => label === word || (word === "weight" && /weight/i.test(label)) || (word === "Requested" && label.startsWith("Requested")));
  const view = screen === "customer-record" ? "record" : "list";
  const kind = (word: string): "robot-error" | "needs-review" => screen.startsWith("customer-") && /Credit|Sales rep|Account/.test(word)
    ? classifyCustomerLabelMismatch(version, view, /Credit/.test(word) ? "credit" : "representative", word)
    : "needs-review";
  return [
    ...present.filter((word) => !has(word)).map((word) => ({ name: `release notes: "${word}" is shown`, status: "fail" as const, failureKind: kind(word), message: `version ${version} should show "${word}"; the page does not` })),
    ...absent.filter(has).map((word) => ({ name: `release notes: "${word}" is not shown`, status: "fail" as const, failureKind: "needs-review" as const, message: `"${word}" belongs to another version than ${version}` })),
  ];
}

export interface VisitOptions { browser: Browser; env: Env; screens: CatalogScreen[]; concurrency: number; resultsDir: string; runId: string }

export async function visitScreens({ browser, env, screens, concurrency, resultsDir, runId }: VisitOptions): Promise<Visit[]> {
  const sessions = new Map<Profile, { api: Api; state: Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>> }>();
  for (const profile of new Set(screens.map((s) => s.profile))) {
    const context = await browser.newContext();
    const login = await context.request.post(`${env.baseUrl}/api/login`, { data: { username: userOf(profile), password: PASSWORD } });
    if (!login.ok()) throw new Error(`login of ${userOf(profile)} failed: HTTP ${login.status()}`);
    sessions.set(profile, { api: await Api.login(env, userOf(profile)), state: await context.storageState() });
    await context.close();
  }
  const version = (await sessions.values().next().value!.api.get<{ version: HarborlineVersion }>("/api/version")).version;
  const catalog = { settings: SettingsSchema.parse({ viewport: { width: 1280, height: 900 } }) } as Catalog;

  return pool(screens, concurrency, async (screen): Promise<Visit> => {
    const { api, state } = sessions.get(screen.profile)!;
    const path = await resolvePath(api, screen.path);
    if (path === undefined) {
      const check: CheckResult = { name: "record available", status: "fail", failureKind: "needs-review", message: `no record to open ${screen.path}` };
      return { screen, path: screen.path, result: { screen: screen.id, title: screen.id, environment: env.name, url: env.baseUrl + screen.path, status: "needs-review", durationMs: 0, attempts: 1, flaky: false, checks: [check], consoleErrors: [], failedRequests: [] } };
    }
    const ctx: RunContext = {
      browser, catalog, resultsDir, runId,
      inspect: async (page) => {
        const shown = await readPage(page);
        const body = (await api.send("GET", `/api${path}`)).body;
        const found: CheckResult[] = compareWithApi(shown, body).map((i) => ({ name: i.rule, status: "fail", failureKind: "defect", message: `expected ${i.expected}; got ${i.observed}` }));
        found.push(...wordingChecks(screen.id, version, shown.labels));
        return found;
      },
    };
    const result = await runScreen(ctx, { name: env.name, baseUrl: env.baseUrl }, {
      name: screen.id, title: screen.id, module: screen.module, path, waitFor: "main h1", login: true, steps: [], elements: [],
    }, state);
    return { screen, path, result };
  });
}
