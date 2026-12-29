/** Every report of specification section 5, recomputed from the records it is supposed to summarise. */
import type { Row } from "../api.js";
import { cents, group, money, sum, type Check, type Observation } from "../check.js";
import { TODAY } from "../config.js";
import type { Snapshot } from "../data.js";
import { ageingBucket, daysBetween, lineTotalCents } from "../rules.js";
import { addDays, orderDiscount } from "./calcs.js";

/** A row as the rules predict it. Money is in cents and listed in `money`; `slack` absorbs where one rounds. */
export interface Expected { [column: string]: number | string }
export interface Prediction {
  /** Column, or columns joined by " / ", that name a row. */
  key: string | string[];
  rows: Map<string, Expected>;
  money?: string[];
  slack?: number;
  /** Columns the foot adds up. */
  totals?: string[];
  /** Set when rows are named after records that may share a name: the figure that tells them apart. */
  namesakes?: string;
}

export function compareReport(prediction: Prediction, shown: Row[], foot: Row | undefined, path: string): Observation[] {
  const { key, rows, slack = 0 } = prediction;
  const isMoney = (column: string) => prediction.money?.includes(column) ?? false;
  const same = (column: string, want: number | string, got: unknown) =>
    isMoney(column) ? Math.abs(Number(want) - cents(got)) <= slack : typeof want === "number" ? Math.abs(want - Number(got)) < 0.011 : want === String(got);
  const text = (column: string, value: number | string) => isMoney(column) ? money(Number(value)) : String(value);
  const issues: Observation[] = [];
  const listed = new Map(shown.map((row) => [[key].flat().map((column) => row[column]).join(" / "), row]));
  const missing = [...rows.keys()].filter((name) => !listed.has(name));
  const extra = [...listed.keys()].filter((name) => !rows.has(name));
  if (missing.length || extra.length) issues.push({ expected: `${rows.size} rows`, observed: `${listed.size} rows; missing ${missing.slice(0, 3).join(", ") || "none"}; unexpected ${extra.slice(0, 3).join(", ") || "none"}`, path, aspect: "rows" });
  for (const [name, expected] of rows) {
    const row = listed.get(name);
    if (!row) continue;
    for (const [column, want] of Object.entries(expected)) {
      if (!same(column, want, row[column])) issues.push({ expected: `${name}: ${column} = ${text(column, want)}`, observed: `${name}: ${column} = ${isMoney(column) ? money(cents(row[column])) : row[column]}`, path, aspect: `column ${column}` });
    }
  }
  for (const column of prediction.totals ?? []) {
    const want = sum([...rows.values()], (r) => Number(r[column]));
    const got = foot?.[column];
    const allowed = isMoney(column) ? slack * rows.size : 0;
    if (got === undefined || Math.abs(want - (isMoney(column) ? cents(got) : Number(got))) > allowed) issues.push({ expected: `total ${column} = ${text(column, want)}`, observed: `total ${column} = ${got === undefined ? "not shown" : isMoney(column) ? money(cents(got)) : got}`, path, aspect: `column ${column}` });
  }
  return issues;
}

/** Two records may share a name: number the namesakes by one of their figures, on both sides alike. */
export function numberNamesakes<T extends Record<string, unknown>>(rows: T[], by: string): T[] {
  const seen = new Map<string, number>();
  return [...rows].sort((a, b) => Number(a[by]) - Number(b[by])).map((row) => {
    const n = (seen.get(String(row.name)) ?? 0) + 1;
    seen.set(String(row.name), n);
    return n === 1 ? row : { ...row, name: `${row.name} (${n})` };
  });
}

/** Groups items and adds up the named quantities of each group. */
function tally<T>(items: T[], key: (item: T) => string, columns: (group: T[]) => Expected): Map<string, Expected> {
  return new Map([...group(items, key)].map(([name, members]) => [name, columns(members)]));
}
const percent = (part: number, whole: number) => whole === 0 ? 0 : Math.round((part / whole) * 10_000) / 100;

export function reportChecks(data: Snapshot): Check[] {
  const { api, lists, records } = data;
  const checks: Check[] = [];
  const add = (screen: string, report: string, title: string, predict: (shown: Row[]) => Prediction) => checks.push({
    id: `report.${report}`, type: "calc", spec: "5 What the reports count", title, severity: "medium", screen, profile: "admin",
    run: async () => {
      const pages = await api.pages(`/reports/${report}`);
      const shown = pages.flatMap((p) => p.rows);
      const prediction = predict(shown);
      return compareReport(prediction, prediction.namesakes ? numberNamesakes(shown, prediction.namesakes) : shown, pages[0]!.totals, `/reports/${report}`);
    },
  });

  const branchName: Record<string, string> = { "BR-1": "Eastport branch", "BR-2": "Midvale branch", "BR-3": "Crestfield branch" };
  const invoiceOfOrder = new Map(lists.invoices.map((i) => [i.orderId, i]));
  const customers = new Map(lists.customers.map((c) => [c.id, c]));
  const products = new Map(lists.products.map((p) => [p.sku, p]));
  const warehouseBranch = new Map(lists.warehouses.map((w) => [w.name, branchName[w.branch] ?? w.branch]));
  const fields = (order: Row) => records.orders.get(order.id)!.fields;
  const lines = (order: Row) => records.orders.get(order.id)!.tabs.lines!;
  const totalOf = (order: Row) => cents(fields(order)["Order total"]);
  const shipped = lists.orders.filter((o) => o.status === "Shipped" || o.status === "Delivered");

  const sales = (report: string, screen: string, title: string, key: (order: Row) => string) =>
    add(screen, report, title, () => ({
      key: "name", money: ["revenue"], totals: ["orders", "revenue"],
      rows: tally(shipped, key, (os) => ({ orders: os.length, revenue: sum(os, totalOf) })),
    }));
  sales("sales-by-month", "report-sales-by-month", "Sales by month: shipped orders by shipment date", (o) => String(invoiceOfOrder.get(o.id)?.date).slice(0, 7));
  sales("sales-by-customer", "report-sales-by-customer", "Sales by customer", (o) => o.customer);
  sales("sales-by-rep", "report-sales-by-rep", "Sales by representative", (o) => String(customers.get(o.customerId)?.rep));
  sales("sales-by-branch", "report-sales-by-branch", "Sales by branch", (o) => String(warehouseBranch.get(fields(o)["Ship from"])));

  const sold = () => shipped.flatMap((o) => lines(o).map((l) => ({
    sku: String(l.sku), units: Number(l.qty),
    net: lineTotalCents({ quantity: l.qty, priceCents: cents(l.price), discountBasisPoints: Math.round(Number(l.discountPct) * 100) }) * (10_000 - orderDiscount(fields(o))) / 10_000,
  })));
  // Rounding per line or per group are both defensible: half a cent per line shipped.
  add("report-sales-by-product", "sales-by-product", "Sales by product: net line revenue after the order discount", () => ({
    key: "sku", money: ["revenue"], slack: 100, totals: ["units", "revenue"],
    rows: tally(sold(), (s) => s.sku, (ls) => ({ units: sum(ls, (l) => l.units), revenue: Math.round(sum(ls, (l) => l.net)) })),
  }));
  add("report-margin", "margin", "Margin by category uses current unit cost", () => ({
    key: "name", money: ["revenue", "cost", "margin"], slack: 1000, totals: ["revenue", "cost", "margin"],
    rows: tally(sold(), (s) => String(products.get(s.sku)?.category), (ls) => {
      const revenue = Math.round(sum(ls, (l) => l.net));
      const cost = sum(ls, (l) => l.units * cents(records.products.get(products.get(l.sku)!.id)!.fields["Unit cost"]));
      return { revenue, cost, margin: revenue - cost };
    }),
  }));
  add("report-discounts", "discounts", "Discounts: shipped orders with an order discount", () => ({
    key: "name", money: ["discount"], slack: 100, totals: ["orders", "discount"],
    rows: tally(shipped.filter((o) => orderDiscount(fields(o)) > 0), (o) => String(customers.get(o.customerId)?.rep), (os) => ({
      orders: os.length,
      discount: sum(os, (o) => cents(fields(o)[Object.keys(fields(o)).find((k) => k.startsWith("Order discount"))!])),
      highest: Math.max(...os.map((o) => orderDiscount(fields(o)))) / 100,
    })),
  }));
  add("report-order-pipeline", "order-status", "Order pipeline: every order by status", () => ({
    key: "name", money: ["value"], totals: ["orders", "value"],
    rows: tally(lists.orders, (o) => o.status, (os) => ({ orders: os.length, value: sum(os, totalOf), oldest: os.map((o) => String(o.date)).sort()[0]! })),
  }));
  add("report-returns", "returns", "Returns by reason: returns that were not rejected", () => ({
    key: "name", money: ["credited"], totals: ["returns", "units", "credited"],
    rows: tally(lists.returns.filter((r) => r.status !== "Rejected"), (r) => r.reason, (rs) => ({
      returns: rs.length, units: sum(rs, (r) => Number(r.units)),
      credited: sum(lists["credit-notes"].filter((c) => rs.some((r) => r.id === c.returnId)), (c) => cents(c.amount)),
    })),
  }));

  const settled = group([...lists.payments, ...lists["credit-notes"]], (p) => p.invoiceId);
  const open = lists.invoices.map((i) => ({ ...i, open: Math.max(0, cents(i.total) - sum(settled.get(i.id) ?? [], (p) => cents(p.amount))) } as Row)).filter((i) => i.open > 0);

  add("report-receivables-ageing", "aging", "Receivables ageing buckets by days past due", () => ({
    key: "customerId", money: ["current", "d30", "d60", "d90", "over", "total"], totals: ["current", "d30", "d60", "d90", "over", "total"],
    rows: tally(open, (i) => i.customerId, (is) => {
      const bucket = (name: string) => sum(is.filter((i) => ageingBucket(i.dueDate, TODAY) === name), (i) => i.open);
      return { current: bucket("current"), d30: bucket("1-30"), d60: bucket("31-60"), d90: bucket("61-90"), over: bucket("over-90"), total: sum(is, (i) => i.open) };
    }),
  }));
  add("report-overdue", "overdue", "Overdue invoices: unpaid and past due", () => ({
    key: "id", money: ["balance"], totals: ["balance"],
    rows: tally(open.filter((i) => i.dueDate < TODAY), (i) => i.id, ([i]) => ({ days: daysBetween(i!.dueDate, TODAY), balance: i!.open })),
  }));
  add("report-credit-exposure", "credit-exposure", "Exposure is unpaid invoices plus confirmed orders", (shown) => {
    const owed = group(open, (i) => i.customerId);
    const confirmed = group(lists.orders.filter((o) => o.status === "Confirmed"), (o) => o.customerId);
    const listed = lists.customers.filter((c) => owed.has(c.id) || confirmed.has(c.id) || shown.some((row) => row.id === c.id));
    return {
      key: "id", money: ["receivables", "openOrders", "available"], totals: ["receivables", "openOrders"],
      rows: tally(listed, (c) => c.id, ([c]) => {
        const receivables = sum(owed.get(c!.id) ?? [], (i) => i.open);
        const openOrders = sum(confirmed.get(c!.id) ?? [], totalOf);
        return { receivables, openOrders, available: cents(c!.limit) - receivables - openOrders };
      }),
    };
  });
  add("report-payments-by-method", "payments-by-method", "Payments by method", () => ({
    key: "name", money: ["amount"], totals: ["count", "amount"],
    rows: tally(lists.payments, (p) => p.method, (ps) => ({ count: ps.length, amount: sum(ps, (p) => cents(p.amount)) })),
  }));
  add("report-expected-receipts", "cash-forecast", "Expected receipts: unpaid invoices not past due, by week from today", () => {
    const rows = tally(open.filter((i) => i.dueDate >= TODAY), (i) => addDays(TODAY, 7 * Math.floor(daysBetween(TODAY, i.dueDate) / 7)), (is) => ({ invoices: is.length, amount: sum(is, (i) => i.open) }));
    // Empty weeks may or may not be listed; up to nine are filled in so both readings pass.
    const last = [...rows.keys()].sort().at(-1) ?? TODAY;
    for (let week = TODAY; week <= last; week = addDays(week, 7)) if (!rows.has(week)) rows.set(week, { invoices: 0, amount: 0 });
    return { key: "week", money: ["amount"], totals: ["invoices", "amount"], rows };
  });

  add("report-stock-valuation", "stock-valuation", "Stock valuation: on hand at current unit cost", () => ({
    key: ["warehouse", "category"], money: ["value"], totals: ["units", "value"],
    rows: tally(lists.stock.filter((s) => Number(s.qty) !== 0), (s) => `${s.warehouse} / ${products.get(s.sku)?.category}`, (ss) => ({
      units: sum(ss, (s) => Number(s.qty)), value: sum(ss, (s) => Number(s.qty) * cents(records.products.get(s.productId)!.fields["Unit cost"])),
    })),
  }));

  const received = lists["purchase-orders"].filter((p) => p.status !== "Draft" && p.status !== "Cancelled");
  const orderLines = (po: Row) => records["purchase-orders"].get(po.id)!.tabs.lines!;
  /** One row per supplier record, named after it: two suppliers may share a name. */
  const bySupplier = (rows: Array<Expected & { name: string }>, by: string) => new Map(numberNamesakes(rows, by).map((row) => {
    const { name, ...figures } = row;
    return [String(name), figures as Expected];
  }));
  add("report-purchases-by-supplier", "purchases-by-supplier", "Purchases by supplier: all orders but Draft and Cancelled", () => ({
    key: "name", money: ["ordered", "received"], totals: ["orders", "ordered", "received"], namesakes: "ordered",
    rows: bySupplier([...group(received, (p) => p.supplierId).values()].map((ps) => ({
      name: String(ps[0]!.supplier), orders: ps.length, ordered: sum(ps, (p) => cents(p.total)),
      received: sum(ps, (p) => sum(orderLines(p), (l) => Number(l.received) * cents(l.cost))),
    })), "ordered"),
  }));
  const orderById = new Map(lists["purchase-orders"].map((p) => [p.id, p]));
  add("report-supplier-delivery", "supplier-delivery", "A delivery is on time on or before the expected date", () => ({
    key: "name", totals: ["receipts", "onTime"], namesakes: "onTimePct",
    rows: bySupplier([...group(lists.receipts, (r) => orderById.get(r.poId)!.supplierId).values()].map((rs) => {
      const onTime = rs.filter((r) => r.date <= orderById.get(r.poId)!.expected).length;
      return { name: String(rs[0]!.supplier), receipts: rs.length, onTime, onTimePct: percent(onTime, rs.length) };
    }), "onTimePct"),
  }));
  add("report-fleet-costs", "fleet-costs", "Fleet maintenance cost per vehicle", () => ({
    key: "id", money: ["cost"], totals: ["jobs", "cost"],
    rows: tally([...records.vehicles].flatMap(([id, v]) => (v.tabs.maintenance ?? []).map((m) => ({ ...m, id } as Row))), (m) => m.id, (ms) => ({
      jobs: ms.length, cost: sum(ms, (m) => cents(m.cost)), last: ms.map((m) => String(m.date)).sort().at(-1)!,
    })),
  }));
  return checks;
}
