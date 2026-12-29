import type { Invoice, Order, State, User } from './types.js';

/** The business date is fixed so that ageing, due dates and reports are reproducible. */
export const TODAY = '2026-03-02';

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = <T>(items: T[], f: (item: T) => number) => round2(items.reduce((a, b) => a + f(b), 0));
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export class RuleError extends Error {
  constructor(message: string, readonly field?: string, readonly status = 422) { super(message); }
}

/** Every rule the screens and the API share. Tests use this object as the reference behaviour. */
export const standard = {
  lineTotal: (qty: number, price: number, discountPct: number) => round2(qty * price * (1 - discountPct / 100)),
  dueDate: (invoiceDate: string, termsDays: number) => addDays(invoiceDate, termsDays),
  agingBucket: (daysOverdue: number) =>
    daysOverdue <= 0 ? 'Current' : daysOverdue <= 30 ? '1-30' : daysOverdue <= 60 ? '31-60' : daysOverdue <= 90 ? '61-90' : '90+',
  invoiceStatus: (total: number, paid: number, dueDate: string) =>
    round2(total - paid) <= 0 ? 'Paid' : dueDate < TODAY ? 'Overdue' : paid > 0 ? 'Partially paid' : 'Open',
  discountAllowed: (pct: number, limit: number) => pct >= 0 && pct <= limit,
  exposureOrders: (orders: Order[]) => orders.filter((o) => o.status === 'Confirmed'),
  shipmentLines: <T>(lines: T[]) => lines,
  receivedIntoStock: (_sent: number, received: number) => received,
  returnWindowOk: (daysSinceShipment: number, window: number) => daysSinceShipment <= window,
  maxReceivable: (remaining: number, _viaApi: boolean) => remaining,
  keepsStockOnCancel: () => false,
  vehicleLoad: (assignedKg: number, addedKg: number) => assignedKg + addedKg,
  onOrderCounted: (qty: number) => qty,
  auditable: (_action: string) => true,
  monthOf: (date: string) => date.slice(0, 7),
  apiAllows: (_permission: string, _user: User, allowed: boolean) => allowed,
  branchRows: <T>(_path: string, scoped: T[], _all: T[]) => scoped,
  inDateRange: (_path: string, date: string, from: string, to: string) => (!from || date >= from) && (!to || date <= to),
  textMatches: (_path: string, haystack: string, needle: string) => haystack.toLowerCase().includes(needle.toLowerCase()),
  compare: (_path: string, _key: string, a: unknown, b: unknown): number =>
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? '')),
  pageCount: (_path: string, total: number, size: number) => Math.max(1, Math.ceil(total / size)),
  footerRows: <T>(_path: string, all: T[], _page: T[]) => all,
  delayMs: (_path: string, _query: Record<string, string>) => 0,
  unavailable: (_path: string, _visit: number) => false,
  guardPage: (_path: string, _id: string, _state: State): void => {},
  pageSummary: (_path: string, _record: object, json: string) => json,
};
export type Behaviour = typeof standard;

export const orderSubtotal = (b: Behaviour, o: Order) => sum(o.lines, (l) => b.lineTotal(l.qty, l.price, l.discountPct));
export function orderTotals(b: Behaviour, s: State, o: Order) {
  const subtotal = orderSubtotal(b, o);
  const discount = round2((subtotal * o.discountPct) / 100);
  const freight = !o.lines.length || subtotal - discount >= s.settings.freightFreeFrom ? 0 : s.settings.freightFlat;
  return { subtotal, discount, freight, total: round2(subtotal - discount + freight) };
}
export const orderWeight = (s: State, o: Order) =>
  round2(o.lines.reduce((w, l) => w + l.qty * (s.products.find((p) => p.id === l.productId)?.weightKg ?? 0), 0));

export const paidAmount = (s: State, invoiceId: string) =>
  round2(sum(s.payments.filter((p) => p.invoiceId === invoiceId), (p) => p.amount) + sum(s.creditNotes.filter((c) => c.invoiceId === invoiceId), (c) => c.amount));
export const invoiceBalance = (s: State, i: Invoice) => Math.max(0, round2(i.total - paidAmount(s, i.id)));
export const invoiceStatus = (b: Behaviour, s: State, i: Invoice) => b.invoiceStatus(i.total, paidAmount(s, i.id), i.dueDate);

export function creditPosition(b: Behaviour, s: State, customerId: string) {
  const customer = s.customers.find((c) => c.id === customerId)!;
  const invoices = s.invoices.filter((i) => i.customerId === customerId);
  const receivables = sum(invoices, (i) => invoiceBalance(s, i));
  const openOrders = sum(b.exposureOrders(s.orders.filter((o) => o.customerId === customerId)), (o) => orderTotals(b, s, o).total);
  const oldestOverdueDays = Math.max(0, ...invoices.filter((i) => invoiceBalance(s, i) > 0).map((i) => daysBetween(i.dueDate, TODAY)));
  const exposure = round2(receivables + openOrders);
  return { limit: customer.creditLimit, receivables, openOrders, exposure, available: round2(customer.creditLimit - exposure), oldestOverdueDays };
}

export const locationStock = (s: State, productId: string, locationId: string) =>
  s.movements.reduce((n, m) => (m.productId === productId && m.locationId === locationId ? n + m.qty : n), 0);
export function warehouseStock(s: State, productId: string, warehouseId: string) {
  const ids = new Set(s.locations.filter((l) => l.warehouseId === warehouseId).map((l) => l.id));
  const onHand = s.movements.reduce((n, m) => (m.productId === productId && ids.has(m.locationId) ? n + m.qty : n), 0);
  const reserved = s.orders
    .filter((o) => o.warehouseId === warehouseId && (o.status === 'Confirmed' || o.holdsStock))
    .reduce((n, o) => n + o.lines.reduce((k, l) => k + (l.productId === productId ? l.qty : 0), 0), 0);
  return { onHand, reserved, available: onHand - reserved };
}
/** One pass over the movements; used by screens that list every product and location. */
export function stockIndex(s: State) {
  const byKey = new Map<string, number>();
  for (const m of s.movements) byKey.set(`${m.productId}|${m.locationId}`, (byKey.get(`${m.productId}|${m.locationId}`) ?? 0) + m.qty);
  return byKey;
}
export const onOrder = (b: Behaviour, s: State, productId: string, warehouseIds: Set<string>) =>
  b.onOrderCounted(
    s.purchaseOrders
      .filter((po) => warehouseIds.has(po.warehouseId) && (po.status === 'Sent' || po.status === 'Partially received'))
      .reduce((n, po) => n + po.lines.reduce((k, l) => k + (l.productId === productId ? l.qty - l.received : 0), 0), 0),
  );

/** Which locations give up a quantity, so no single location goes negative while the warehouse still has enough. */
export function pickFrom(s: State, productId: string, warehouseId: string, qty: number) {
  const picks: { locationId: string; qty: number }[] = [];
  for (const l of s.locations.filter((x) => x.warehouseId === warehouseId)) {
    const take = Math.min(qty, locationStock(s, productId, l.id));
    if (take <= 0) continue;
    picks.push({ locationId: l.id, qty: take });
    qty -= take;
  }
  return picks;
}
