/** Recomputes what the system shows from the underlying records (specification sections 2 and 4). */
import { cents, group, money, sum, Unverifiable, type Check, type Observation, type Severity } from "../check.js";
import { TODAY } from "../config.js";
import type { Row } from "../api.js";
import type { Snapshot } from "../data.js";
import { daysBetween, invoiceStatus, lineTotalCents, orderTotalCents, stockLevel } from "../rules.js";

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
const basisPoints = (percent: unknown): number => Math.round(Number(percent) * 100);

/** The order discount is carried in the label: "Order discount (7.5%)". */
export function orderDiscount(fields: Row): number {
  const label = Object.keys(fields).find((key) => key.startsWith("Order discount"));
  return basisPoints(/\(([\d.]+)%\)/.exec(label ?? "")?.[1] ?? 0);
}

export function calcChecks(data: Snapshot): Check[] {
  const { lists, records, settings } = data;
  const checks: Check[] = [];
  const add = (id: string, spec: string, screen: string, title: string, run: () => Observation[], severity: Severity = "high") =>
    checks.push({ id: `calc.${id}`, type: "calc", spec, title, severity, screen, profile: "admin", run: async () => run() });

  /** Compares one expected/observed pair per record. */
  const each = <T>(items: T[], path: (item: T) => string, expected: (item: T) => unknown, observed: (item: T) => unknown, what: string): Observation[] =>
    items.flatMap((item) => {
      const want = String(expected(item));
      const got = String(observed(item));
      return want === got ? [] : [{ expected: `${what} = ${want}`, observed: `${what} = ${got}`, path: path(item), aspect: what }];
    });

  const order = (row: Row) => records.orders.get(row.id)!;
  const orderPath = (row: Row) => `/orders/${row.id}`;
  const invoicePath = (row: Row) => `/invoices/${row.id}`;
  const lineList = (row: Row) => order(row).tabs.lines!;
  const linesOf = (row: Row) => lineList(row).map((l) => ({ quantity: l.qty, priceCents: cents(l.price), discountBasisPoints: basisPoints(l.discountPct) }));
  const totalOf = (row: Row) => orderTotalCents(linesOf(row), orderDiscount(order(row).fields), cents(settings.freightFlat), cents(settings.freightFreeFrom));
  const product = new Map(lists.products.map((p) => [p.sku, p]));

  add("order.line-total", "4 Orders", "order-record", "Line total is quantity x price x (1 - discount)", () =>
    lists.orders.flatMap((row) => each(lineList(row), () => orderPath(row), (l) => money(lineTotalCents({ quantity: l.qty, priceCents: cents(l.price), discountBasisPoints: basisPoints(l.discountPct) })), (l) => money(cents(l.total)), "line total")));
  add("order.total", "4 Orders", "order-record", "Order total is lines - order discount + freight", () =>
    each(lists.orders, orderPath, (row) => money(totalOf(row)), (row) => money(cents(order(row).fields["Order total"])), "order total"));
  add("order.list-total", "2 / 4 Orders", "order-list", "The list shows the same total as the record", () =>
    each(lists.orders, orderPath, (row) => money(cents(order(row).fields["Order total"])), (row) => money(cents(row.total)), "total in the list"));
  add("order.weight", "4 Deliveries", "order-record", "Order weight is quantity x unit weight", () =>
    each(lists.orders, orderPath, (row) => money(sum(lineList(row), (l) => Number(l.qty) * cents(product.get(l.sku)?.weightKg))), (row) => money(cents(order(row).fields["Weight (kg)"])), "weight (kg)"), "medium");
  add("order.one-line-per-product", "4 Orders", "order-record", "A product appears once per order", () =>
    each(lists.orders, orderPath, (row) => lineList(row).length, (row) => new Set(lineList(row).map((l) => l.sku)).size, "distinct products"), "medium");
  add("order.discount-limit", "3 / 4 Orders", "order-record", "Discounts never exceed the administrator limit of 25%", () =>
    lists.orders.flatMap((row) => Math.max(orderDiscount(order(row).fields), ...linesOf(row).map((l) => l.discountBasisPoints)) <= 2500 ? [] : [{ expected: "discount <= 25%", observed: "a larger discount is stored", path: orderPath(row) }]));
  add("order.branch-warehouse", "4 Orders", "order-record", "A customer's orders ship from one branch", () => {
    const branchOf = new Map(lists.warehouses.map((w) => [w.name, w.branch]));
    return [...group(lists.orders, (o) => o.customerId)].flatMap(([, rows]) => {
      const branches = new Set(rows.map((row) => branchOf.get(order(row).fields["Ship from"])));
      return branches.size <= 1 ? [] : [{ expected: "warehouses of the customer's branch", observed: `orders from ${[...branches].join(" and ")}`, path: orderPath(rows[0]!) }];
    });
  });

  const orders = new Map(lists.orders.map((o) => [o.id, o]));
  const customers = new Map(lists.customers.map((c) => [c.id, c]));
  const paymentsOf = group(lists.payments, (p) => p.invoiceId);
  const creditsOf = group(lists["credit-notes"], (c) => c.invoiceId);
  const settled = (invoice: Row) => sum([...(paymentsOf.get(invoice.id) ?? []), ...(creditsOf.get(invoice.id) ?? [])], (x) => cents(x.amount));
  const balanceOf = (invoice: Row) => Math.max(0, cents(invoice.total) - settled(invoice));

  add("invoice.total", "4 Credit and invoices", "invoice-record", "Invoice total equals the order total", () =>
    each(lists.invoices, invoicePath, (i) => money(cents(records.orders.get(i.orderId)!.fields["Order total"])), (i) => money(cents(i.total)), "invoice total"));
  add("invoice.due-date", "4 Credit and invoices", "invoice-record", "Due date is invoice date plus the payment terms", () =>
    each(lists.invoices, invoicePath, (i) => addDays(i.date, Number(customers.get(i.customerId)!.terms)), (i) => i.dueDate, "due date"));
  add("invoice.balance", "4 Credit and invoices", "invoice-record", "Balance is total - payments - credit notes", () =>
    each(lists.invoices, invoicePath, (i) => money(balanceOf(i)), (i) => money(cents(i.balance)), "balance"));
  add("invoice.overpaid", "4 Credit and invoices", "invoice-record", "Payments never exceed what is due", () =>
    lists.invoices.flatMap((i) => settled(i) <= cents(i.total) ? [] : [{ expected: `payments + credits <= ${money(cents(i.total))}`, observed: money(settled(i)), path: invoicePath(i) }]));
  const paid = (i: Row) => cents(sum(paymentsOf.get(i.id) ?? [], (p) => Number(p.amount)));
  // With no payment but a credit note, "if something was paid" can be read both ways: judged apart.
  const creditOnly = (i: Row) => paid(i) === 0 && settled(i) > 0 && balanceOf(i) > 0 && i.dueDate >= TODAY;
  add("invoice.status", "4 Credit and invoices", "invoice-list", "Status follows balance, due date and payments", () =>
    each(lists.invoices.filter((i) => !creditOnly(i)), invoicePath, (i) => invoiceStatus(balanceOf(i), i.dueDate, TODAY, paid(i)), (i) => i.status, "status"));
  checks.push({ id: "calc.invoice.status-credit-only", type: "calc", spec: "4 Credit and invoices", title: "Is an invoice with only a credit note Open or Partially paid?", severity: "low", screen: "invoice-list", profile: "admin",
    run: async () => {
      const found = lists.invoices.filter(creditOnly);
      if (found.length) throw new Unverifiable(`${found.length} invoice(s) with a credit note and no payment show "${found[0]!.status}" (e.g. ${found[0]!.id}); the specification does not say whether a credit counts as paid`);
      return [];
    } });
  add("invoice.days-overdue", "4 Credit and invoices", "invoice-record", "Days overdue are counted from the due date", () =>
    each(lists.invoices, invoicePath, (i) => balanceOf(i) === 0 ? 0 : Math.max(0, daysBetween(i.dueDate, TODAY)), (i) => records.invoices.get(i.id)!.fields["Days overdue"], "days overdue"), "medium");
  add("invoice.payment-date", "4 Credit and invoices", "payment-list", "Payments are dated between the invoice date and today", () => {
    const invoices = new Map(lists.invoices.map((i) => [i.id, i]));
    return lists.payments.flatMap((p) => p.date >= invoices.get(p.invoiceId)!.date && p.date <= TODAY && p.amount > 0 ? [] : [{ expected: "amount > 0, dated from the invoice date to today", observed: `${p.amount} on ${p.date}`, path: `/payments/${p.id}` }]);
  }, "medium");
  add("invoice.one-per-shipment", "4 Orders", "order-record", "Each shipped order has exactly one invoice and delivery", () => {
    const invoices = group(lists.invoices, (i) => i.orderId);
    const deliveries = group(lists.deliveries, (d) => d.orderId);
    return lists.orders.flatMap((o) => {
      const shipped = o.status === "Shipped" || o.status === "Delivered" ? 1 : 0;
      const got = [invoices.get(o.id)?.length ?? 0, deliveries.get(o.id)?.length ?? 0];
      return got[0] === shipped && got[1] === shipped ? [] : [{ expected: `${shipped} invoice and ${shipped} delivery`, observed: `${got[0]} invoice(s), ${got[1]} delivery(ies) for a ${o.status} order`, path: orderPath(o) }];
    });
  });

  add("credit.available", "4 Credit and invoices", "customer-record", "Available credit is limit - unpaid balances - confirmed orders", () => {
    const unpaid = group(lists.invoices, (i) => i.customerId);
    const confirmed = group(lists.orders.filter((o) => o.status === "Confirmed"), (o) => o.customerId);
    return each(lists.customers, (c) => `/customers/${c.id}`,
      (c) => money(cents(records.customers.get(c.id)!.fields["Credit limit"] ?? records.customers.get(c.id)!.fields["Credit line"]) - sum(unpaid.get(c.id) ?? [], balanceOf) - sum(confirmed.get(c.id) ?? [], (o) => cents(o.total))),
      (c) => money(cents(records.customers.get(c.id)!.fields["Available credit"])), "available credit");
  });

  const returns = group(lists.returns, (r) => r.orderId);
  add("return.quantity", "4 Returns", "return-record", "Returned quantity never exceeds what was ordered", () =>
    [...returns].flatMap(([orderId, rows]) => {
      const ordered = new Map(records.orders.get(orderId)!.tabs.lines!.map((l) => [l.sku, l.qty]));
      const returned = group(rows.filter((r) => r.status !== "Rejected").flatMap((r) => records.returns.get(r.id)!.tabs.items!), (i) => i.sku);
      return [...returned].flatMap(([sku, items]) => sum(items, (i) => i.qty) <= (ordered.get(sku) ?? 0) ? [] : [{ expected: `at most ${ordered.get(sku) ?? 0} of ${sku}`, observed: `${sum(items, (i) => i.qty)} returned`, path: `/orders/${orderId}` }]);
    }));
  add("return.window", "4 Returns", "return-record", "Returns are raised within the return window after shipment", () => {
    const shipped = new Map(lists.invoices.map((i) => [i.orderId, i.date]));
    return lists.returns.flatMap((r) => {
      const days = daysBetween(shipped.get(r.orderId) ?? r.date, r.date);
      return days >= 0 && days <= settings.returnWindowDays! ? [] : [{ expected: `0 to ${settings.returnWindowDays} days after shipment`, observed: `${days} days`, path: `/returns/${r.id}` }];
    });
  }, "medium");
  add("return.credit-note", "4 Returns", "credit-note-list", "An accepted return credits the returned value after the order discount", () => {
    const notes = group(lists["credit-notes"], (c) => c.returnId);
    return lists.returns.flatMap((r) => {
      const source = records.orders.get(r.orderId)!;
      const value = sum(records.returns.get(r.id)!.tabs.items!, (item) => {
        const line = source.tabs.lines!.find((l) => l.sku === item.sku)!;
        const net = lineTotalCents({ quantity: item.qty, priceCents: cents(line.price), discountBasisPoints: basisPoints(line.discountPct) });
        return net * (10_000 - orderDiscount(source.fields)) / 10_000;
      });
      const got = notes.get(r.id) ?? [];
      if (r.status !== "Received") return got.length ? [{ expected: `no credit note for a ${r.status} return`, observed: `${got.length} credit note(s)`, path: `/returns/${r.id}`, aspect: "unwanted credit" }] : [];
      // One cent of slack: the specification does not say at which step the discount is rounded.
      return Math.abs(sum(got, (c) => cents(c.amount)) - value) <= 1 ? [] : [{ expected: `credit of ${money(Math.round(value))}`, observed: `credit of ${money(sum(got, (c) => cents(c.amount)))}`, path: `/returns/${r.id}`, aspect: "credit value" }];
    });
  });

  const byPlace = group(lists.movements, (m) => `${m.productId}|${m.locationId}`);
  const moved = (s: Row) => sum(byPlace.get(`${s.productId}|${s.locationId}`) ?? [], (m) => m.qty);
  const stockPath = (s: Row) => `/locations/${s.locationId}`;
  add("stock.on-hand", "4 Stock", "stock-list", "Stock on hand is the sum of the movements", () =>
    each(lists.stock, stockPath, moved, (s) => s.qty, "quantity on hand"));
  add("stock.negative", "4 Stock", "stock-list", "Stock never goes below zero", () =>
    lists.stock.flatMap((s) => s.qty >= 0 ? [] : [{ expected: "on hand >= 0", observed: String(s.qty), path: stockPath(s) }]));
  add("stock.value", "4 Reports", "stock-list", "Stock value is quantity x unit cost", () => {
    const cost = new Map(lists.products.map((p) => [p.sku, cents(records.products.get(p.id)!.fields["Unit cost"])]));
    return each(lists.stock, stockPath, (s) => money(s.qty * cost.get(s.sku)!), (s) => money(cents(s.value)), "value");
  }, "medium");
  add("stock.level", "4 Stock", "stock-list", "Level is Out, Low or OK by the reorder point", () =>
    each(lists.stock, stockPath, (s) => {
      const p = product.get(s.sku)!;
      const warehouseQty = sum(lists.stock.filter((x) => x.sku === s.sku && x.warehouse === s.warehouse), (x) => x.qty);
      const perLocation = stockLevel(s.qty, p.reorderPoint);
      const perWarehouse = stockLevel(warehouseQty, p.reorderPoint);
      // The specification does not say whether the level looks at the location or the warehouse: accept either.
      return s.level === perWarehouse ? perWarehouse : perLocation;
    }, (s) => s.level, "level"), "medium");

  const confirmedQty = group(lists.orders.filter((o) => o.status === "Confirmed").flatMap((o) => order(o).tabs.lines!.map((l) => ({ key: `${l.sku}|${order(o).fields["Ship from"]}`, qty: l.qty }))), (x) => x.key);
  const purchaseLines = lists["purchase-orders"].filter((p) => p.status === "Sent" || p.status === "Partially received")
    .flatMap((p) => records["purchase-orders"].get(p.id)!.tabs.lines!.map((l) => ({ key: `${l.sku}|${records["purchase-orders"].get(p.id)!.fields["Deliver to"]}`, qty: l.qty - l.received })));
  const onOrder = group(purchaseLines, (x) => x.key);
  const productStock = lists.products.flatMap((p) => records.products.get(p.id)!.tabs.stock!.map((w) => ({ ...w, sku: p.sku, productId: p.id } as Row)));
  const productPath = (w: Row) => `/products/${w.productId}`;
  add("stock.product-on-hand", "4 Stock", "product-record", "A product's stock per warehouse matches its locations", () =>
    each(productStock, productPath, (w) => sum(lists.stock.filter((s) => s.sku === w.sku && s.warehouse === w.name), (s) => s.qty), (w) => w.onHand, "on hand by warehouse"));
  add("stock.reserved", "4 Stock", "product-record", "Reserved is the quantity on confirmed orders", () =>
    each(productStock, productPath, (w) => sum(confirmedQty.get(`${w.sku}|${w.name}`) ?? [], (x) => x.qty), (w) => w.reserved, "reserved"));
  add("stock.available", "4 Stock", "product-record", "Available is on hand minus reserved", () =>
    each(productStock, productPath, (w) => w.onHand - w.reserved, (w) => w.available, "available"));
  add("purchasing.on-order", "4 Purchasing", "product-record", "On order is what is outstanding on sent purchase orders", () =>
    each(productStock, productPath, (w) => sum(onOrder.get(`${w.sku}|${w.name}`) ?? [], (x) => x.qty), (w) => w.onOrder, "on order"), "medium");
  add("warehouse.units", "4 Stock", "warehouse-list", "Warehouse units are the sum of its stock", () =>
    each(lists.warehouses, (w) => `/warehouses/${w.id}`, (w) => sum(lists.stock.filter((s) => s.warehouse === w.name), (s) => s.qty), (w) => w.units, "units in the warehouse"), "medium");
  add("warehouse.location-units", "4 Stock", "location-record", "A location's units are the sum of its contents", () =>
    each([...records.locations.entries()], ([id]) => `/locations/${id}`, ([, r]) => sum(r.tabs.contents!, (c) => c.qty), ([, r]) => r.fields["Units held"], "units held"), "medium");
  add("category.summary", "4 Products", "category-list", "Category product count and average price match the products", () => {
    const active = group(lists.products.filter((p) => p.state === "Active"), (p) => p.category);
    const all = group(lists.products, (p) => p.category);
    return lists.categories.flatMap((c) => {
      // Whether discontinued products count is not specified: either basis is accepted.
      const bases = [active.get(c.name) ?? [], all.get(c.name) ?? []];
      const fits = bases.some((items) => items.length === c.products && Math.abs(Math.round(sum(items, (p) => cents(p.price)) / items.length) - cents(c.averagePrice)) <= 1);
      return fits ? [] : [{ expected: `${bases[0]!.length} active (${bases[1]!.length} in all) and their average price`, observed: `${c.products} products, average ${c.averagePrice}`, path: `/categories/${c.id}` }];
    });
  }, "medium");
  add("product.price-above-cost", "4 Products", "product-record", "List price is above unit cost and SKUs are unique", () => {
    const skus = group(lists.products, (p) => p.sku);
    return lists.products.flatMap((p) => cents(p.price) > cents(records.products.get(p.id)!.fields["Unit cost"]) && skus.get(p.sku)!.length === 1 && /^[A-Z]{3}-\d{4}$/.test(p.sku)
      ? [] : [{ expected: "unique ABC-1234 SKU, price > cost", observed: `${p.sku} price ${p.price} cost ${records.products.get(p.id)!.fields["Unit cost"]}`, path: `/products/${p.id}` }]);
  }, "medium");

  const po = (p: Row) => records["purchase-orders"].get(p.id)!;
  const poPath = (p: Row) => `/purchase-orders/${p.id}`;
  add("purchasing.total", "4 Purchasing", "purchase-order-record", "Purchase order total is the sum of its lines", () =>
    each(lists["purchase-orders"], poPath, (p) => money(sum(po(p).tabs.lines!, (l) => l.qty * cents(l.cost))), (p) => money(cents(p.total)), "purchase order total"));
  add("purchasing.received", "4 Purchasing", "purchase-order-record", "Received quantities match the receipts and the status", () =>
    lists["purchase-orders"].flatMap((p) => {
      const lines = po(p).tabs.lines!;
      const received = sum(lines, (l) => l.received);
      const receipts = sum(po(p).tabs.receipts!, (r) => r.units);
      const complete = lines.length > 0 && lines.every((l) => l.received >= l.qty);
      const state = complete ? "Received" : received > 0 ? "Partially received" : undefined;
      const found: Observation[] = [];
      if (lines.some((l) => l.received > l.qty)) found.push({ expected: "received <= ordered", observed: "a line received more than ordered", path: poPath(p), aspect: "over-receipt" });
      if (received !== receipts) found.push({ expected: `${received} units in receipts`, observed: `${receipts} units`, path: poPath(p), aspect: "receipts" });
      if (p.status !== "Cancelled" && (state ? p.status !== state : p.status === "Received" || p.status === "Partially received")) found.push({ expected: `status ${state ?? "before receipt"}`, observed: p.status, path: poPath(p), aspect: "status" });
      return found;
    }));
  add("purchasing.reorder", "4 Purchasing", "reorder-list", "Reorder suggestions list active products below the reorder point", () => {
    const expected = new Map(productStock.flatMap((w) => {
      const p = product.get(w.sku)!;
      return p.state === "Active" && w.available + w.onOrder < p.reorderPoint ? [[`${w.sku}|${w.name}`, `${w.available}+${w.onOrder} suggest ${records.products.get(p.id)!.fields["Reorder quantity"]}`] as const] : [];
    }));
    const shown = new Map(lists.reorder.map((r) => [`${r.sku}|${r.warehouse}`, `${r.available}+${r.incoming} suggest ${r.suggested}`] as const));
    return [...new Set([...expected.keys(), ...shown.keys()])].flatMap((key) => expected.get(key) === shown.get(key) ? [] : [{
      expected: expected.get(key) ?? "not suggested", observed: shown.get(key) ?? "not suggested", path: `/reorder?q=${key.split("|")[0]}`,
      aspect: !shown.has(key) ? "missing" : !expected.has(key) ? "extra" : "numbers",
    }]);
  }, "medium");

  add("delivery.order-state", "4 Deliveries", "delivery-list", "A delivered delivery marks the order delivered, and only then", () =>
    lists.deliveries.flatMap((d) => (d.status === "Delivered") === (orders.get(d.orderId)!.status === "Delivered") ? [] : [{ expected: `delivery and order agree`, observed: `delivery ${d.status}, order ${orders.get(d.orderId)!.status}`, path: `/deliveries/${d.id}` }]));
  add("delivery.weight", "4 Deliveries", "delivery-list", "Delivery weight is the order weight", () =>
    each(lists.deliveries, (d) => `/deliveries/${d.id}`, (d) => money(cents(records.orders.get(d.orderId)!.fields["Weight (kg)"])), (d) => money(cents(d.weightKg)), "delivery weight"), "medium");
  add("delivery.capacity", "4 Deliveries", "route-board", "Deliveries of a vehicle on one day fit its capacity", () => {
    const capacity = new Map(lists.vehicles.map((v) => [v.id, v.capacityKg]));
    return [...group(lists.deliveries.filter((d) => d.vehicleId && d.status !== "Failed"), (d) => `${d.vehicleId}|${d.date}`)].flatMap(([key, rows]) => {
      const load = sum(rows, (d) => Number(d.weightKg));
      return load <= capacity.get(key.split("|")[0]!)! + 0.001 ? [] : [{ expected: `at most ${capacity.get(key.split("|")[0]!)} kg`, observed: `${load.toFixed(2)} kg on ${key.replace("|", " ")}`, path: "/route-board" }];
    });
  });
  add("driver.licence", "4 Deliveries", "driver-list", "Licence state follows the expiry date", () =>
    each(lists.drivers, (d) => `/drivers/${d.id}`, (d) => d.licenseExpiry < TODAY ? "Expired" : daysBetween(TODAY, d.licenseExpiry) <= 60 ? "Expires soon" : "Valid", (d) => d.licence, "licence state"), "medium");
  add("vehicle.service-overdue", "4 Deliveries", "vehicle-record", "Service is overdue only after the next service date", () =>
    each(lists.vehicles, (v) => `/vehicles/${v.id}`, (v) => records.vehicles.get(v.id)!.fields["Next service"] < TODAY ? "Yes" : "No", (v) => records.vehicles.get(v.id)!.fields["Service overdue"], "service overdue"), "medium");
  add("audit.order", "2 Audit", "audit-list", "Audit entries are not dated in the future", () =>
    lists.audit.flatMap((a) => String(a.date) <= TODAY ? [] : [{ expected: `dated up to ${TODAY}`, observed: a.at, path: `/audit/${a.id}` }]), "low");
  return checks;
}
