/** Section 2 for every list and report: pages, sorting, filters, search, date ranges and foot totals. */
import type { Row } from "../api.js";
import { CATALOG } from "../catalog.js";
import { cents, money, sum, type Check, type Observation } from "../check.js";
import type { Snapshot } from "../data.js";
import { checkPagination } from "../lists.js";
import { pagesFor } from "../rules.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const identity = (row: Row): string => String(row.id ?? JSON.stringify(row));
const blank = (v: unknown) => v === null || v === undefined || v === "" || v === "—";

/** True when some ordinary way of comparing numbers, dates or text puts the whole column in order. */
export function isOrdered(values: unknown[], direction: 1 | -1): boolean {
  const present = values.filter((v) => !blank(v));
  const inOrder = (compare: (a: any, b: any) => number) => present.every((v, i) => i === 0 || compare(present[i - 1], v) * direction <= 0);
  if (present.every((v) => typeof v === "number")) return inOrder((a, b) => a - b);
  const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [
    (a: unknown, b: unknown) => String(a).localeCompare(String(b)),
    (a: unknown, b: unknown) => byCode(String(a).toLowerCase(), String(b).toLowerCase()),
    (a: unknown, b: unknown) => byCode(String(a), String(b)),
  ].some(inOrder);
}

/** Names what differs between the records that should be listed and the ones that are. */
function difference(expected: Row[], got: Row[], path: string, aspect: string): Observation[] {
  const want = new Set(expected.map(identity));
  const have = new Set(got.map(identity));
  const missing = [...want].filter((id) => !have.has(id));
  const extra = [...have].filter((id) => !want.has(id));
  if (!missing.length && !extra.length) return [];
  const sample = (ids: string[]) => ids.length ? ` (e.g. ${ids[0]!.slice(0, 60)})` : "";
  return [{ expected: `${want.size} records`, observed: `${have.size} records; ${missing.length} missing${sample(missing)}, ${extra.length} unexpected${sample(extra)}`, path, aspect }];
}

function totalsIssues(pages: { rows: Row[]; totals?: Row }[], path: string): Observation[] {
  const rows = pages.flatMap((p) => p.rows);
  const first = pages[0]!.totals ?? {};
  const issues: Observation[] = [];
  if (pages.some((p) => JSON.stringify(p.totals ?? {}) !== JSON.stringify(first))) issues.push({ expected: "the same totals on every page", observed: "totals change between pages", path, aspect: "totals cover all matching records" });
  for (const [key, shown] of Object.entries(first)) {
    if (typeof shown !== "number" || /average|avg|pct|percent|price|cost|rate/i.test(key) || !rows.some((r) => typeof r[key] === "number")) continue;
    const real = sum(rows, (r) => cents(r[key] ?? 0));
    if (real !== cents(shown)) issues.push({ expected: `total of ${key} = ${money(real)}`, observed: `total of ${key} = ${money(cents(shown))}`, path, aspect: "totals cover all matching records" });
  }
  return issues;
}

interface Form { selects: { name: string; values: string[] }[]; inputs: Set<string>; sorts: string[] }

export function readForm(html: string): Form {
  const form = /<form class="filters"[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
  const selects = [...form.matchAll(/<select name="([^"]+)">([\s\S]*?)<\/select>/g)].map((s) => ({
    name: s[1]!,
    values: [...s[2]!.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((o) => /value="([^"]*)"/.exec(o[1]!)?.[1] ?? o[2]!).filter(Boolean),
  }));
  const inputs = new Set([...form.matchAll(/<input name="([^"]+)"/g)].map((m) => m[1]!));
  const sorts = [...new Set([...html.matchAll(/[?&;]sort=-?([A-Za-z0-9_]+)/g)].map((m) => m[1]!))];
  return { selects, inputs, sorts };
}

export async function listChecks({ api }: Snapshot): Promise<Check[]> {
  const checks: Check[] = [];
  for (const screen of CATALOG.filter((s) => !s.path.includes("{") && !s.path.includes("?"))) {
    const path = screen.path;
    const body = (await api.send("GET", `/api${path}`)).body;
    if (!Array.isArray(body?.rows) || typeof body.total !== "number") continue;
    const form = readForm(String((await api.send("GET", path)).body));
    const fetch = (query = "") => api.pages(query ? `${path}?${query}` : path);
    const all = () => api.all(path);
    const add = (rule: string, title: string, spec: string, run: () => Promise<Observation[]>) =>
      checks.push({ id: `list.${rule}`, type: "list", spec, title, severity: "medium", screen: screen.id, profile: "admin", run });

    add("pagination", "20 rows per page, every record once, page count is ceil(n/20)", "2 Lists", async () =>
      checkPagination(await fetch(), identity).map((i) => ({ expected: i.expected, observed: i.observed, path, aspect: i.rule })));

    add("totals", "Foot totals cover all matching records", "2 Lists", async () => totalsIssues(await fetch(), path));

    add("sort", "Columns sort numbers, dates and text in order", "2 Lists", async () => {
      const rows = await all();
      const issues: Observation[] = [];
      for (const key of form.sorts.filter((k) => rows.some((r) => k in r))) {
        for (const [prefix, direction] of [["", 1], ["-", -1]] as const) {
          const sorted = (await fetch(`sort=${prefix}${key}`)).flatMap((p) => p.rows);
          const link = `${path}?sort=${prefix}${key}`;
          if (!isOrdered(sorted.map((r) => r[key]), direction)) issues.push({ expected: `${key} ${direction > 0 ? "ascending" : "descending"} across all pages`, observed: `out of order: ${sorted.slice(0, 6).map((r) => r[key]).join(", ")}…`, path: link, aspect: "order" });
          issues.push(...difference(rows, sorted, link, "sorting changes which records are listed"));
        }
      }
      return issues;
    });

    if (form.selects.length) add("filter", "Each filter lists exactly the matching records, with their totals", "2 Lists", async () => {
      const rows = await all();
      const issues: Observation[] = [];
      for (const { name, values } of form.selects) {
        // A filter whose values never appear in the rows cannot be judged from the rows.
        if (!rows.some((r) => values.includes(String(r[name])))) continue;
        for (const value of values) {
          const query = `${name}=${encodeURIComponent(value)}`;
          // One request per value: the count, the first page and the foot totals say enough, even on a slow list.
          const expected = rows.filter((r) => String(r[name]) === value);
          const page = await api.get(`/api${path}?${query}`);
          const known = new Set(expected.map(identity));
          const stranger = (page.rows as Row[]).find((r) => !known.has(identity(r)));
          const link = `${path}?${query}`;
          if (page.total !== expected.length || stranger) issues.push({ expected: `${expected.length} records`, observed: `${page.total} records${stranger ? `, including ${identity(stranger).slice(0, 60)}` : ""}`, path: link, aspect: "filter" });
          else issues.push(...totalsIssues([{ rows: expected, totals: page.totals }], link));
          if (expected.length > 20 && page.total === expected.length) {
            const next = await api.get(`/api${link}&page=2`);
            if (page.pages !== pagesFor(expected.length) || next.page !== 2 || identity(next.rows[0] ?? {}) === identity(page.rows[0])) issues.push({ expected: `${pagesFor(expected.length)} pages of the filtered records`, observed: `pages ${page.pages}; asking for page 2 returns page ${next.page}`, path: link, aspect: "filtered list cannot reach its second page" });
          }
        }
      }
      return issues;
    });

    if (form.inputs.has("q")) add("search", "Text search ignores case and matches part of the value", "2 Lists", async () => {
      const rows = await all();
      const issues: Observation[] = [];
      const fields = ["id", "name", "customer", "supplier", "sku", "username"];
      for (const field of fields.filter((f) => typeof rows[0]?.[f] === "string" && rows[0][f].length > 3)) {
        const sample = rows.at(-1)!;
        const value = String(sample[field]);
        const find = async (typed: string) => (await fetch(`q=${encodeURIComponent(typed)}`)).flatMap((p) => p.rows);
        // The search box does not say every column it reads: a field that cannot be found as typed is not one.
        if (!(await find(value)).some((g) => identity(g) === identity(sample))) continue;
        for (const [variant, typed] of [["lower case", value.toLowerCase()], ["upper case", value.toUpperCase()], ["part of a value", value.slice(1)]] as const) {
          const expected = rows.filter((r) => String(r[field] ?? "").toLowerCase().includes(typed.toLowerCase()));
          const got = new Set((await find(typed)).map(identity));
          const missing = expected.filter((r) => !got.has(identity(r)));
          if (missing.length) issues.push({ expected: `"${typed}" finds ${identity(missing[0]!).slice(0, 60)} by ${field}`, observed: `${got.size} results, ${missing.length} matching record(s) missing`, path: `${path}?q=${encodeURIComponent(typed)}`, aspect: "search misses records" });
        }
      }
      return issues;
    });

    // Report periods change the sums, not which rows exist: the report rules recompute those.
    if (form.inputs.has("from") && screen.module !== "reports") add("date-range", "Date ranges include both ends", "2 Lists", async () => {
      const rows = await all();
      const key = rows.some((r) => ISO.test(String(r.date))) ? "date" : Object.keys(rows[0] ?? {}).find((k) => ISO.test(String(rows[0]![k])));
      if (!key) return [];
      const days = [...new Set(rows.map((r) => String(r[key])).filter((d) => ISO.test(d)))].sort();
      const day = days[Math.floor(days.length / 2)]!;
      const link = `${path}?from=${day}&to=${day}`;
      return difference(rows.filter((r) => r[key] === day), (await fetch(`from=${day}&to=${day}`)).flatMap((p) => p.rows), link, "one-day range");
    });
  }
  return checks;
}
