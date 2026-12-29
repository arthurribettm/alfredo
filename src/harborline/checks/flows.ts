/** Section 4: whole processes in one private session, checking every other screen that shows the same fact. */
import { Api, type Row } from "../api.js";
import { cents, sum, Unverifiable, type Check } from "../check.js";
import { PASSWORD, TODAY, userOf, type Branch, type Env, type Profile } from "../config.js";
import type { Snapshot } from "../data.js";
import { addDays } from "./calcs.js";
import { Trail } from "./trail.js";

const some = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Unverifiable(`no ${what} to run this flow with`);
  return value;
};
const fields = async (api: Api, path: string): Promise<Row> => (await api.record(path)).fields;
const stockOf = async (api: Api, productId: string, warehouseId: string): Promise<Row> =>
  (await api.record(`/products/${productId}`)).tabs.stock?.find((s) => s.id === warehouseId) ?? { onHand: 0, reserved: 0, available: 0, onOrder: 0 };
const movementsToday = async (api: Api, ref: string): Promise<number> =>
  sum((await api.all(`/movements?from=${TODAY}`)).filter((m) => m.ref === ref), (m) => Number(m.qty));
const overdue60 = async (api: Api): Promise<Row[]> =>
  (await api.all("/invoices?status=Overdue")).filter((i) => String(i.dueDate) < addDays(TODAY, -60));

/** A customer free to order, a warehouse of its branch and a product with plenty of stock there. */
async function orderable(api: Api) {
  // The customer list has no branch column: the branch user's own list tells it.
  const east = await Api.login(api.env, userOf("sales"));
  const late = new Set((await overdue60(api)).map((i) => i.customerId));
  let customerId: string | undefined;
  for (const row of await east.all("/customers")) {
    if (late.has(row.id)) continue;
    const f = await fields(api, `/customers/${row.id}`);
    if (f["On hold"] === "No" && Number(f["Available credit"]) > 20_000) { customerId = String(row.id); break; }
  }
  const warehouseId = String(some((await api.all("/warehouses")).find((w) => w.branch === "BR-1"), "warehouse of BR-1").id);
  for (const product of (await api.all("/products")).filter((p) => p.state === "Active")) {
    const stock = await stockOf(api, String(product.id), warehouseId);
    if (stock.available >= 100) return { customerId: some(customerId, "customer with free credit"), warehouseId, productId: String(product.id), price: cents(product.price) };
  }
  throw new Unverifiable("no product with stock to run this flow with");
}

type Picked = Awaited<ReturnType<typeof orderable>>;

async function newOrder(trail: Trail, pick: Picked, qty: number, discountPct = 0): Promise<string> {
  const path = await trail.act("/orders/new", { customerId: pick.customerId, warehouseId: pick.warehouseId, requestedDate: addDays(TODAY, 7), customerRef: "FLOW-1" });
  await trail.act(`${path}/lines/new`, { productId: pick.productId, qty, discountPct: 0 });
  if (discountPct) await trail.act(`${path}/edit`, { requestedDate: addDays(TODAY, 7), customerRef: "FLOW-1", discountPct });
  return path;
}

async function orderToCash(trail: Trail): Promise<void> {
  const { api } = trail;
  const pick = await orderable(api);
  const customer = `/customers/${pick.customerId}`;
  const stock = () => stockOf(api, pick.productId, pick.warehouseId);
  const receivables = async () => (await fields(api, "/dashboard"))["Open receivables"];
  const credit = async () => (await fields(api, customer))["Available credit"];
  const [stockBefore, creditBefore, openBefore] = [await stock(), cents(await credit()), cents(await receivables())];

  const qty = 10;
  const order = await newOrder(trail, pick, qty, 10);
  const id = order.split("/").pop()!;
  const gross = pick.price * qty;
  const discount = Math.round(gross / 10);
  const total = gross - discount + (gross - discount >= 500_000 ? 0 : 8_500);
  trail.money("order total of a new order", total, (await fields(api, order))["Order total"], order);

  await trail.act(`${order}/confirm`);
  trail.is("status after confirming", "Confirmed", (await fields(api, order)).Status, order);
  const reserved = await stock();
  trail.is("reserved stock after confirming", stockBefore.reserved + qty, reserved.reserved, `/products/${pick.productId}`);
  trail.is("available stock after confirming", stockBefore.available - qty, reserved.available, `/products/${pick.productId}`);
  trail.money("available credit after confirming", creditBefore - total, await credit(), customer);

  await trail.act(`${order}/ship`, { shipDate: TODAY, checked: true });
  const shipped = await stock();
  trail.is("status after shipping", "Shipped", (await fields(api, order)).Status, order);
  trail.is("stock on hand after shipping", stockBefore.onHand - qty, shipped.onHand, `/products/${pick.productId}`);
  trail.is("reserved stock after shipping", stockBefore.reserved, shipped.reserved, `/products/${pick.productId}`);
  trail.is("movements of a shipment", -qty, await movementsToday(api, id), "/movements");
  trail.money("available credit after shipping", creditBefore - total, await credit(), customer);
  trail.money("open receivables after shipping", openBefore + total, await receivables(), "/dashboard");

  const invoice = (await api.all("/invoices?sort=-date")).find((i) => i.orderId === id);
  if (!invoice) return trail.note("invoice of a shipment", "shipping creates the invoice", "no invoice for the order", "/invoices");
  const terms = parseInt(String((await fields(api, customer))["Payment terms"]), 10);
  const bill = `/invoices/${invoice.id}`;
  trail.money("invoice total", total, invoice.total, bill);
  trail.money("balance of a new invoice", total, invoice.balance, bill);
  trail.is("due date of a new invoice", addDays(TODAY, terms), invoice.dueDate, bill);

  const delivery = (await api.all("/deliveries?status=Unscheduled")).find((d) => d.orderId === id);
  if (!delivery) trail.note("delivery of a shipment", "shipping creates an unscheduled delivery", "no delivery for the order", "/deliveries");
  else await deliver(trail, String(delivery.id), order);

  await returnOneUnit(trail, pick, order, total, bill);

  const balance = cents((await fields(api, bill)).Balance);
  await trail.act(`${bill}/pay`, { amount: balance / 100, method: "Cash", date: TODAY, reference: "FLOW-1" });
  trail.money("balance after paying", 0, (await fields(api, bill)).Balance, bill);
  const paid = (await api.all("/invoices?status=Paid")).find((i) => i.id === invoice.id);
  trail.is("status after paying the balance", "Paid", paid ? paid.status : (await fields(api, bill)).Status, bill);
  trail.money("available credit after paying", creditBefore, await credit(), customer);
  trail.money("open receivables after paying", openBefore, await receivables(), "/dashboard");
}

async function deliver(trail: Trail, deliveryId: string, order: string): Promise<void> {
  const { api } = trail;
  const path = `/deliveries/${deliveryId}`;
  const weight = Number((await fields(api, path))["Weight (kg)"]);
  const driver = some((await api.all("/drivers")).find((d) => d.branch === "BR-1" && d.licence === "Valid"), "driver of BR-1");
  const vehicle = some((await api.all("/vehicles")).find((v) => v.branch === "BR-1" && v.status === "Available" && v.capacityKg >= weight), "vehicle of BR-1");
  await trail.act(`${path}/schedule`, { date: addDays(TODAY, 20), vehicleId: vehicle.id, driverId: driver.id });
  trail.is("delivery status after scheduling", "Scheduled", (await fields(api, path)).Status, path);
  await trail.act(`${path}/complete`, { outcome: "Delivered", signedBy: "R. Flow", note: "" });
  trail.is("delivery status after the outcome", "Delivered", (await fields(api, path)).Status, path);
  trail.is("order status after delivery", "Delivered", (await fields(api, order)).Status, order);
}

async function returnOneUnit(trail: Trail, pick: Picked, order: string, total: number, bill: string): Promise<void> {
  const { api } = trail;
  const before = await stockOf(api, pick.productId, pick.warehouseId);
  const path = await trail.act(`${order}/return`, { productId: pick.productId, qty: 1, reason: "Wrong item" });
  const returns = path.startsWith("/returns/") ? path : `/returns/${some((await api.all("/returns")).find((r) => r.orderId === order.split("/").pop()), "new return").id}`;
  await trail.act(`${returns}/receive`, { decision: "Accept", condition: "Resalable" });
  const after = await stockOf(api, pick.productId, pick.warehouseId);
  trail.is("stock on hand after accepting a return", before.onHand + 1, after.onHand, `/products/${pick.productId}`);
  // One unit after the 10 % order discount.
  const value = Math.round(pick.price * 0.9);
  const note = (await api.all("/credit-notes?sort=-date")).find((c) => c.returnId === returns.split("/").pop());
  if (!note) trail.note("credit note of a return", "an accepted return issues a credit note", "no credit note", "/credit-notes");
  else trail.money("credit note after the order discount", value, note.amount, `/credit-notes/${note.id}`);
  trail.money("balance after the credit note", total - value, (await fields(api, bill)).Balance, bill);
}

async function cancelAndRefuse(trail: Trail): Promise<void> {
  const { api } = trail;
  const pick = await orderable(api);
  const before = await stockOf(api, pick.productId, pick.warehouseId);
  const order = await newOrder(trail, pick, 5);
  await trail.act(`${order}/confirm`);
  await trail.act(`${order}/cancel`, { reason: "Customer request" });
  const after = await stockOf(api, pick.productId, pick.warehouseId);
  trail.is("status after cancelling", "Cancelled", (await fields(api, order)).Status, order);
  trail.is("reserved stock after cancelling", before.reserved, after.reserved, `/products/${pick.productId}`, "stock released by cancelling");
  trail.is("available stock after cancelling", before.available, after.available, `/products/${pick.productId}`, "stock released by cancelling");

  const empty = await trail.act("/orders/new", { customerId: pick.customerId, warehouseId: pick.warehouseId, requestedDate: addDays(TODAY, 7), customerRef: "FLOW-2" });
  await trail.refuse("confirming without lines", `${empty}/confirm`, {}, empty);
  const credit = `/customers/${pick.customerId}/credit`;
  const draft = await newOrder(trail, pick, 5);
  await trail.act(credit, { creditLimit: 500_000, onHold: true, reason: "flow test" });
  await trail.refuse("confirming for an account on hold", `${draft}/confirm`, {}, draft);
  await trail.act(credit, { creditLimit: 0, onHold: false, reason: "flow test" });
  await trail.refuse("confirming above the available credit", `${draft}/confirm`, {}, draft);
  await trail.act(credit, { creditLimit: 500_000, onHold: false, reason: "flow test" });
  const short = before.available + 1;
  if (short <= 10_000 && short * pick.price < 40_000_000) {
    const big = await newOrder(trail, pick, short);
    await trail.refuse("confirming more than the available stock", `${big}/confirm`, {}, big);
  }
}

async function confirmOverdue(trail: Trail): Promise<void> {
  const { api } = trail;
  const pick = await orderable(api);
  const warehouses = await api.all("/warehouses");
  const late = new Set((await overdue60(api)).map((i) => String(i.customerId)));
  for (const [branch, branchId] of [["east", "BR-1"], ["mid", "BR-2"], ["crest", "BR-3"]] as [Branch, string][]) {
    const sales = await Api.login(api.env, userOf("sales", branch));
    for (const row of (await sales.all("/customers")).filter((c) => late.has(String(c.id)))) {
      const f = await fields(api, `/customers/${row.id}`);
      if (f["On hold"] !== "No" || Number(f["Available credit"]) < 2_000) continue;
      for (const warehouse of warehouses.filter((w) => w.branch === branchId)) {
        if ((await stockOf(api, pick.productId, String(warehouse.id))).available < 1) continue;
        const order = await newOrder(trail, { ...pick, customerId: String(row.id), warehouseId: String(warehouse.id) }, 1);
        return trail.refuse("confirming with an invoice more than 60 days overdue", `${order}/confirm`, {}, order);
      }
    }
  }
  throw new Unverifiable("no customer that is only blocked by an old invoice");
}

/** A supplier with an active product, and that product. */
async function supplied(api: Api): Promise<{ supplierId: string; product: Row }> {
  for (const supplier of (await api.all("/suppliers")).filter((s) => s.active)) {
    const product = (await api.record(`/suppliers/${supplier.id}`)).tabs.products?.find((p) => p.active);
    if (product) return { supplierId: String(supplier.id), product };
  }
  throw new Unverifiable("no active supplier with an active product");
}

async function purchase(trail: Trail): Promise<void> {
  const { api } = trail;
  const { supplierId, product } = await supplied(api);
  const warehouseId = "WH-1";
  const stock = () => stockOf(api, String(product.id), warehouseId);
  const before = await stock();
  const order = await trail.act("/purchase-orders/new", { supplierId, warehouseId });
  const qty = 10;
  await trail.act(`${order}/lines/new`, { productId: product.id, qty });
  trail.money("purchase order total", cents(product.cost) * qty, (await fields(api, order))["Order total"], order);
  await trail.act(`${order}/send`);
  trail.is("status after sending a small order", "Sent", (await fields(api, order)).Status, order);
  trail.is("on order after sending", before.onOrder + qty, (await stock()).onOrder, `/products/${product.id}`, "on order");

  const id = order.split("/").pop()!;
  for (const [received, status] of [[4, "Partially received"], [6, "Received"]] as const) {
    const [held, receipts] = [await stock(), (await api.all("/receipts")).filter((r) => r.poId === id).length];
    await trail.act(`${order}/receive`, { qty0: received, note: "flow" });
    const now = await stock();
    trail.is(`status after receiving (${status})`, status, (await fields(api, order)).Status, order);
    trail.is("stock on hand after a receipt", held.onHand + received, now.onHand, `/products/${product.id}`);
    trail.is("on order after a receipt", held.onOrder - received, now.onOrder, `/products/${product.id}`, "on order");
    trail.is("receipt records of a purchase order", receipts + 1, (await api.all("/receipts")).filter((r) => r.poId === id).length, "/receipts");
  }

  const waiting = (await api.all("/purchase-orders?status=Awaiting+approval"))[0];
  if (waiting) {
    await trail.act(`/purchase-orders/${waiting.id}/approve`);
    trail.is("status after approval", "Sent", (await fields(api, `/purchase-orders/${waiting.id}`)).Status, `/purchase-orders/${waiting.id}`);
  }
}

/** Above the approval limit, an order sent by the buyer waits for the administrator. */
async function approvalLimit(trail: Trail, limit: number): Promise<void> {
  const { api } = trail;
  const { supplierId, product } = await supplied(api);
  const warehouseId = String(some((await api.all("/stock"))[0], "stock of the branch").warehouse);
  const form = String((await api.send("GET", "/purchase-orders/new")).body);
  const offered = some(new RegExp(`<option value="([^"]+)"[^>]*>[^<]*${warehouseId}`).exec(form)?.[1], "warehouse of the buyer");
  const order = await trail.act("/purchase-orders/new", { supplierId, warehouseId: offered });
  const qty = Math.floor((limit * 100) / cents(product.cost)) + 1;
  await trail.act(`${order}/lines/new`, { productId: product.id, qty });
  await trail.act(`${order}/send`);
  trail.is(`status of an order above ${limit} sent by purchasing`, "Awaiting approval", (await fields(api, order)).Status, order);
}

async function transfer(trail: Trail): Promise<void> {
  const { api } = trail;
  const pick = await orderable(api);
  const to = String(some((await api.all("/warehouses")).find((w) => w.id !== pick.warehouseId), "second warehouse").id);
  const at = (warehouse: string) => stockOf(api, pick.productId, warehouse);
  const [from, into] = [await at(pick.warehouseId), await at(to)];
  const path = await trail.act("/transfers/new", { from: pick.warehouseId, to, productId: pick.productId, qty: 5, note: "flow" });
  await trail.act(`${path}/dispatch`);
  trail.is("status after dispatch", "In transit", (await fields(api, path)).Status, path);
  trail.is("origin stock after dispatch", from.onHand - 5, (await at(pick.warehouseId)).onHand, `/products/${pick.productId}`);
  trail.is("destination stock before receipt", into.onHand, (await at(to)).onHand, `/products/${pick.productId}`);
  await trail.refuse("receiving more than was sent", `${path}/receive`, { qty0: 6 }, path);
  await trail.act(`${path}/receive`, { qty0: 3 });
  trail.is("status after receipt", "Received", (await fields(api, path)).Status, path);
  trail.is("destination stock after a short receipt", into.onHand + 3, (await at(to)).onHand, `/products/${pick.productId}`);
  trail.is("shortage on the transfer", 2, (await api.record(path)).tabs.lines?.[0]?.short, path);
  const id = path.split("/").pop()!;
  if (!JSON.stringify(await api.all("/reports/transfer-losses")).includes(id)) {
    trail.note("shortage report", "a short receipt appears on the transfer shortages report", "the transfer is not listed", "/reports/transfer-losses");
  }
}

async function cycleCount(trail: Trail): Promise<void> {
  const { api } = trail;
  const path = await trail.act("/counts/new", { warehouseId: "WH-1", zone: "Ambient", size: 3 });
  const lines = some((await api.record(path)).tabs.lines, "count lines");
  const warehouse = (await fields(api, path)).Warehouse;
  const counted = lines.map((line, i) => Number(line.system) + (i === 0 ? 3 : 0));
  await trail.act(`${path}/enter`, Object.fromEntries(counted.map((qty, i) => [`qty${i}`, qty])));
  trail.is("status after entering a count", "Posted", (await fields(api, path)).Status, path);
  for (const [i, line] of lines.entries()) {
    const held = (await api.all(`/stock?q=${line.sku}`)).find((s) => s.warehouse === warehouse && s.location === line.location);
    trail.is("stock of a location after posting a count", counted[i], held?.qty, "/stock");
  }
}

async function priceAndSearch(trail: Trail): Promise<void> {
  const { api } = trail;
  const pick = await orderable(api);
  const order = await newOrder(trail, pick, 2);
  const lines = async () => (await api.record(order)).tabs.lines!;
  const price = (await lines())[0]!.price;
  const next = Math.round(cents(price) + 500) / 100;
  await trail.act(`/products/${pick.productId}/price`, { price: next, reason: "Correction" });
  trail.money("price of the product after a change", cents(next), (await fields(api, `/products/${pick.productId}`))["List price"], `/products/${pick.productId}`);
  trail.money("price of an existing order line after a price change", cents(price), (await lines())[0]!.price, order);

  const name = "Zz Flow Trading";
  const created = await trail.act("/customers/new", { name, city: "Seabright", segment: "Contractor", termsDays: 30, notes: "" });
  trail.money("credit limit of a new customer", 500_000, (await fields(api, created))["Credit limit"] ?? (await fields(api, created))["Credit line"], created);
  if (!JSON.stringify(await api.get("/api/search?q=zz%20flow")).includes(name)) trail.note("search after creating", "a new customer is found by search", "not found", "/search?q=zz+flow");
  if (!(await api.all("/customers?q=zz%20flow")).some((c) => c.name === name)) trail.note("list after creating", "a new customer is on the customer list", "not listed", "/customers?q=zz+flow");
}

interface Flow { id: string; screen: string; profile: Profile; title: string; run: (trail: Trail) => Promise<void> }

async function play(env: Env, profile: Profile, run: Flow["run"]) {
  const trail = new Trail(await Api.login(env, userOf(profile), PASSWORD));
  await run(trail);
  return trail.observations;
}

export function flowChecks({ api, settings }: Snapshot): Check[] {
  const flows: Flow[] = [
    { id: "order-to-cash", screen: "order-record", profile: "admin", title: "An order runs to delivery, return and payment with its effects everywhere", run: orderToCash },
    { id: "order-cancel-refusals", screen: "order-record", profile: "admin", title: "Cancelling releases stock; confirming is refused when a condition fails", run: cancelAndRefuse },
    { id: "order-overdue-block", screen: "order-record", profile: "admin", title: "An old overdue invoice blocks confirming", run: confirmOverdue },
    { id: "purchase", screen: "purchase-order-receive", profile: "admin", title: "A purchase reaches stock, receipts and on order", run: purchase },
    { id: "purchase-approval", screen: "purchase-order-record", profile: "purchasing", title: "A large order waits for approval", run: (t) => approvalLimit(t, settings.poApprovalLimit ?? 10_000) },
    { id: "transfer", screen: "transfer-receive", profile: "admin", title: "A transfer moves what was actually received", run: transfer },
    { id: "cycle-count", screen: "count-enter", profile: "admin", title: "Posting a count sets the stock to what was counted", run: cycleCount },
    { id: "price-and-search", screen: "product-price", profile: "admin", title: "A price change keeps order lines; new records are found", run: priceAndSearch },
  ];
  return flows.map(({ id, screen, profile, title, run }) => ({
    id: `flow.${id}`, type: "flow", spec: "4", title, severity: "high", screen, profile,
    run: () => play(api.env, profile, run),
  }));
}
