/** Section 4 and 2: at each limit the accepted value goes through and the first refused one changes nothing. */
import { Api, type Row } from "../api.js";
import type { Check, Observation } from "../check.js";
import { Unverifiable } from "../check.js";
import { PASSWORD, TODAY, userOf, type Env, type Profile } from "../config.js";
import type { Snapshot } from "../data.js";
import { addDays } from "./calcs.js";

/** One value sent to one form. */
export interface Attempt {
  /** Says which limit this is, e.g. "10001 units". Never a record id. */
  label: string;
  body: Row;
  accepted: boolean;
}

export interface Trial {
  /** Address of the action, without /api. */
  address: string;
  attempts: Attempt[];
  /** Data address that must not change when a value is refused. */
  unchanged: string;
  /** Undoes an accepted value that outlives the private copy of the data. */
  restore?: (api: Api, attempt: Attempt) => Promise<void>;
}

/** Signs in and picks the records; every attempt then runs on a fresh private copy of the same data. */
type Setup = (api: Api) => Promise<Trial>;

const ok = (label: string, body: Row): Attempt => ({ label, body, accepted: true });
const no = (label: string, body: Row): Attempt => ({ label, body, accepted: false });

/** What contradicts the rule, judging one answer. */
export function judge(attempt: Attempt, status: number, reply: unknown, changed: boolean): string | undefined {
  if (attempt.accepted) return status === 200 ? undefined : `refused: HTTP ${status} ${JSON.stringify(reply).slice(0, 140)}`;
  if (status === 200) return "accepted";
  if (status !== 422) return `HTTP ${status} instead of an explained refusal`;
  if (changed) return "refused, but the data changed";
  return (reply as Row)?.error ? undefined : "refused without saying why";
}

async function run(env: Env, username: string, setup: Setup): Promise<Observation[]> {
  const trial = await setup(await Api.login(env, username));
  const out: Observation[] = [];
  for (const attempt of trial.attempts) {
    const api = await Api.login(env, username);
    const read = async () => JSON.stringify((await api.send("GET", `/api${trial.unchanged}`)).body);
    const before = attempt.accepted ? "" : await read();
    const reply = await api.send("POST", `/api${trial.address}`, attempt.body);
    const wrong = judge(attempt, reply.status, reply.body, !attempt.accepted && (await read()) !== before);
    if (wrong) {
      out.push({
        expected: `${attempt.label} is ${attempt.accepted ? "accepted" : "refused and nothing changes"}`,
        observed: wrong,
        path: trial.address,
        aspect: attempt.label,
        steps: [`sign in as ${username}`, `POST /api${trial.address} ${JSON.stringify(attempt.body)}`],
      });
    }
    if (reply.status === 200) await trial.restore?.(api, attempt);
  }
  return out;
}

const first = <T>(items: T[], what: string): T => {
  if (items.length === 0) throw new Unverifiable(`no ${what} to try this on`);
  return items[0]!;
};
const rows = (api: Api, path: string): Promise<Row[]> => api.all(path);
const options = async (api: Api, form: string, name: string): Promise<string[]> => {
  const html = String((await api.send("GET", form)).body);
  const select = new RegExp(`<select[^>]*name="${name}"[^>]*>(.*?)</select>`, "s").exec(html)?.[1] ?? "";
  return Array.from(select.matchAll(/value="([^"]+)"/g), (m) => m[1]!);
};
const locations = async (api: Api, warehouse: string): Promise<string[]> =>
  (await api.record(`/warehouses/${warehouse}`)).tabs.locations!.map((l) => String(l.id));
const dayBefore = (date: string) => addDays(date, -1);
const TOMORROW = addDays(TODAY, 1);

/** A draft order of the user's branch and a product not on it yet. */
async function draft(api: Api) {
  const id = String(first(await rows(api, "/orders?status=Draft"), "draft order").id);
  const record = await api.record(`/orders/${id}`);
  const used = new Set((record.tabs.lines ?? []).map((l) => String(l.productId)));
  const offered = await options(api, `/orders/${id}/lines/new`, "productId");
  const fresh = first(offered.filter((p) => !used.has(p)), "product to add");
  return { id, record, fresh, used: Array.from(used) };
}

const discounts = (limit: number, body: (v: number) => Row): Attempt[] => [
  ok("discount 0%", body(0)), ok(`discount ${limit}%`, body(limit)), no("negative discount", body(-1)),
  no(`discount ${limit}.01%`, body(limit + 0.01)), no(`discount ${limit + 1}%`, body(limit + 1)),
];

/** `user` replaces the profile's usual account when the rule changes something shared. */
interface Rule { id: string; screen: string; profile: Profile; user?: string; spec: string; title: string; setup: Setup }

export function ruleList(settings: Record<string, number>): Rule[] {
  const rules: Rule[] = [];
  const add = (id: string, screen: string, profile: Profile, spec: string, title: string, setup: Setup) =>
    rules.push({ id, screen, profile, spec, title, setup });

  add("credit.limit", "customer-credit", "finance", "4 Credit", "Credit limit is 0 to 500,000 and needs a reason", async (api) => {
    const id = first(await rows(api, "/customers"), "customer").id;
    const body = (creditLimit: number, reason = "limit test") => ({ creditLimit, onHold: false, reason });
    return { address: `/customers/${id}/credit`, unchanged: `/customers/${id}`, attempts: [
      ok("limit 0", body(0)), ok("limit 500,000", body(500_000)), no("limit -0.01", body(-0.01)),
      no("limit 500,000.01", body(500_000.01)), no("no reason", body(1000, "")),
    ] };
  });

  add("order.line-qty", "order-line-new", "sales", "4 Orders", "Line quantity is a whole number from 1 to 10,000", async (api) => {
    const d = await draft(api);
    const body = (qty: number) => ({ productId: d.fresh, qty, discountPct: 0 });
    return { address: `/orders/${d.id}/lines/new`, unchanged: `/orders/${d.id}`, attempts: [
      ok("quantity 1", body(1)), ok("quantity 10,000", body(10_000)), no("quantity 0", body(0)),
      no("quantity -1", body(-1)), no("quantity 10,001", body(10_001)), no("quantity 1.5", body(1.5)),
    ] };
  });

  add("order.duplicate-product", "order-line-new", "sales", "4 Orders", "A product appears once per order", async (api) => {
    const d = await draft(api);
    return { address: `/orders/${d.id}/lines/new`, unchanged: `/orders/${d.id}`, attempts: [
      no("a product already on the order", { productId: first(d.used, "line"), qty: 1, discountPct: 0 }),
    ] };
  });

  for (const profile of ["sales", "admin"] as const) {
    const limit = profile === "admin" ? 25 : settings.salesDiscountLimit ?? 10;
    add(`order.line-discount.${profile}`, "order-line-new", profile, "4 Orders", `Line discount of ${profile} stops at ${limit}%`, async (api) => {
      const d = await draft(api);
      return { address: `/orders/${d.id}/lines/new`, unchanged: `/orders/${d.id}`,
        attempts: discounts(limit, (discountPct) => ({ productId: d.fresh, qty: 1, discountPct })) };
    });
    add(`order.discount.${profile}`, "order-edit", profile, "4 Orders", `Order discount of ${profile} stops at ${limit}%`, async (api) => {
      const d = await draft(api);
      return { address: `/orders/${d.id}/edit`, unchanged: `/orders/${d.id}`,
        attempts: discounts(limit, (discountPct) => ({ requestedDate: addDays(TODAY, 7), customerRef: "REF-1", discountPct })) };
    });
  }

  add("order.requested-date", "order-edit", "sales", "4 Orders", "The requested date is not in the past", async (api) => {
    const d = await draft(api);
    const body = (requestedDate: string) => ({ requestedDate, customerRef: "REF-1", discountPct: 0 });
    return { address: `/orders/${d.id}/edit`, unchanged: `/orders/${d.id}`,
      attempts: [ok("requested today", body(TODAY)), no("requested yesterday", body(dayBefore(TODAY)))] };
  });

  add("order.warehouse-branch", "order-new", "admin", "4 Orders", "The warehouse belongs to the customer's branch", async (api) => {
    const warehouses = await rows(api, "/warehouses");
    // The customer list has no branch column: the branch user's own list tells it.
    const east = await Api.login(api.env, userOf("sales"));
    const customerId = first(await rows(east, "/customers"), "customer of BR-1").id;
    const body = (warehouseId: unknown) => ({ customerId, warehouseId, requestedDate: addDays(TODAY, 7), customerRef: "REF-1" });
    return { address: "/orders/new", unchanged: "/orders", attempts: [
      ok("warehouse of the customer's branch", body(first(warehouses.filter((w) => w.branch === "BR-1"), "warehouse").id)),
      no("warehouse of another branch", body(first(warehouses.filter((w) => w.branch !== "BR-1"), "warehouse").id)),
    ] };
  });

  add("payment.amount", "invoice-pay", "finance", "4 Credit", "A payment is above zero, up to the balance, with two decimals", async (api) => {
    const invoice = first((await rows(api, "/invoices?status=Open")).filter((i) => i.balance > 2), "open invoice");
    const method = first(await options(api, `/invoices/${invoice.id}/pay`, "method"), "payment method");
    const body = (amount: number, date = TODAY) => ({ amount, method, date, reference: "TEST-1" });
    return { address: `/invoices/${invoice.id}/pay`, unchanged: `/invoices/${invoice.id}`, attempts: [
      ok("payment of 0.01", body(0.01)), ok("payment of the balance", body(invoice.balance)), no("payment of 0", body(0)),
      no("payment of the balance plus 0.01", body(Math.round(invoice.balance * 100 + 1) / 100)), no("payment with 3 decimals", body(1.001)),
      ok("paid on the invoice date", body(1, invoice.date)), no("paid before the invoice date", body(1, dayBefore(invoice.date))),
      no("paid tomorrow", body(1, TOMORROW)),
    ] };
  });

  add("shipping", "order-ship", "warehouse", "4 Orders", "Shipping needs the count ticked and a date from the order date to today", async (api) => {
    const order = first(await rows(api, "/orders?status=Confirmed"), "confirmed order");
    const body = (shipDate: string, checked = true) => ({ shipDate, checked });
    return { address: `/orders/${order.id}/ship`, unchanged: `/orders/${order.id}`, attempts: [
      ok("shipped on the order date", body(order.date)), ok("shipped today", body(TODAY)), no("shipped before the order date", body(dayBefore(order.date))),
      no("shipped tomorrow", body(TOMORROW)), no("count not ticked", body(TODAY, false)),
    ] };
  });

  add("return.quantity", "return-request", "sales", "4 Returns", "A return is at most what was ordered and not yet returned", async (api) => {
    const returned = new Set((await rows(api, "/returns")).map((r) => r.orderId));
    const recent = (await rows(api, "/orders?status=Shipped")).filter((o) => o.date >= addDays(TODAY, -20) && !returned.has(o.id));
    const order = first(recent, "recently shipped order without returns");
    const line = first((await api.record(`/orders/${order.id}`)).tabs.lines ?? [], "line");
    const reason = first(await options(api, `/orders/${order.id}/return`, "reason"), "reason");
    const body = (qty: number) => ({ productId: line.productId, qty, reason });
    return { address: `/orders/${order.id}/return`, unchanged: "/returns", attempts: [
      ok("return of the quantity ordered", body(line.qty)), no("return of one unit more than ordered", body(line.qty + 1)), no("return of 0", body(0)),
    ] };
  });

  add("return.window", "return-request", "sales", "4 Returns", "A return is possible until day 30 after shipment", async (api) => {
    const window = settings.returnWindowDays ?? 30;
    const returned = new Set((await rows(api, "/returns")).map((r) => r.orderId));
    // The invoice is issued on the day of shipment.
    const finance = await Api.login(api.env, userOf("finance"));
    const shipped = new Map((await rows(finance, "/invoices")).map((i) => [i.orderId, String(i.date)]));
    const orders = [...await rows(api, "/orders?status=Shipped"), ...await rows(api, "/orders?status=Delivered")].filter((o) => !returned.has(o.id));
    const at = (days: number) => orders.find((o) => shipped.get(o.id) === addDays(TODAY, -days));
    const late = first(orders.filter((o) => (shipped.get(o.id) ?? TODAY) < addDays(TODAY, -window)), "order shipped too long ago");
    const order = at(window + 1) ?? late;
    const line = first((await api.record(`/orders/${order.id}`)).tabs.lines ?? [], "line");
    const reason = "Wrong item";
    return { address: `/orders/${order.id}/return`, unchanged: "/returns",
      attempts: [no(`return more than ${window} days after shipment`, { productId: line.productId, qty: 1, reason })] };
  });

  add("stock.adjustment", "stock-adjust", "warehouse", "4 Stock", "An adjustment is not zero, has a reason and leaves no negative stock", async (api) => {
    const stock = first((await rows(api, "/stock")).filter((s) => s.qty > 0), "stock");
    const reason = first(await options(api, "/stock/adjust", "reason"), "reason");
    const body = (qty: number, why = reason) => ({ productId: stock.productId, locationId: stock.locationId, qty, reason: why });
    return { address: "/stock/adjust", unchanged: `/stock?q=${stock.sku}`, attempts: [
      ok("adjustment of +1", body(1)), no("adjustment of 0", body(0)), no("adjustment without reason", body(1, "")),
      no("adjustment below zero stock", body(-(stock.qty + 1))),
    ] };
  });

  add("transfer", "transfer-new", "warehouse", "4 Stock", "A transfer joins two warehouses and takes at most what is available", async (api) => {
    const own = first(await rows(api, "/warehouses"), "warehouse");
    const admin = await Api.login(api.env, userOf("admin"));
    const other = first((await rows(admin, "/warehouses")).filter((w) => w.id !== own.id), "second warehouse");
    const places = new Set(await locations(api, own.id));
    const stock = (await rows(api, "/stock")).filter((s) => places.has(s.locationId) && s.qty > 0);
    const product = first(stock, "stock").productId;
    const onHand = stock.filter((s) => s.productId === product).reduce((total, s) => total + s.qty, 0);
    const body = (qty: number, to = other.id) => ({ from: own.id, to, productId: product, qty, note: "test" });
    return { address: "/transfers/new", unchanged: "/transfers", attempts: [
      ok("transfer of 1", body(1)), no("transfer of 0", body(0)), no("transfer of more than is on hand", body(onHand + 1)),
      no("transfer to the same warehouse", body(1, own.id)),
    ] };
  });

  add("product.new", "product-new", "purchasing", "4 Products", "A SKU is ABC-1234 and unique; the price is above the cost", async (api) => {
    const existing = first(await rows(api, "/products"), "product");
    const form = "/products/new";
    const [categoryId, supplierId, unit] = [first(await options(api, form, "categoryId"), "category"), first(await options(api, form, "supplierId"), "supplier"), first(await options(api, form, "unit"), "unit")];
    const body = (sku: string, price = 10.01) => ({ sku, name: `Test product ${sku}`, cost: 10, price, categoryId, supplierId, unit, unitsPerCase: 1, weightKg: 1, reorderPoint: 1, reorderQty: 1, active: true });
    return { address: form, unchanged: "/products", attempts: [
      ok("price one cent above cost", body("ZZZ-9001")), no("price equal to cost", body("ZZZ-9002", 10)),
      no("SKU with two letters", body("ZZ-9003")), no("SKU with three digits", body("ZZZ-900")), no("repeated SKU", body(existing.sku)),
    ] };
  });

  add("vehicle.capacity", "vehicle-new", "warehouse", "4 Deliveries", "Capacity is 100 to 40,000 and plates are unique", async (api) => {
    const existing = first(await rows(api, "/vehicles"), "vehicle");
    const body = (plate: string, capacityKg: number) => ({ plate, model: "Panel van", capacityKg, odometer: 0, nextService: addDays(TODAY, 90), status: "Available" });
    return { address: "/vehicles/new", unchanged: "/vehicles", attempts: [
      ok("capacity of 100 kg", body("ZZ90-001", 100)), ok("capacity of 40,000 kg", body("ZZ90-002", 40_000)),
      no("capacity of 99 kg", body("ZZ90-003", 99)), no("capacity of 40,001 kg", body("ZZ90-004", 40_001)), no("repeated plate", body(existing.plate, 500)),
    ] };
  });

  add("vehicle.maintenance", "vehicle-maintenance", "warehouse", "4 Deliveries", "Maintenance is not in the future and the odometer never goes back", async (api) => {
    const vehicle = first(await rows(api, "/vehicles"), "vehicle");
    const type = first(await options(api, `/vehicles/${vehicle.id}/maintenance`, "type"), "maintenance type");
    const body = (date: string, odometer: number) => ({ date, type, odometer, cost: 10 });
    return { address: `/vehicles/${vehicle.id}/maintenance`, unchanged: `/vehicles/${vehicle.id}`, attempts: [
      ok("maintenance today at the current odometer", body(TODAY, vehicle.odometer)), no("maintenance tomorrow", body(TOMORROW, vehicle.odometer)),
      no("odometer 1 km back", body(TODAY, vehicle.odometer - 1)),
    ] };
  });

  add("user.username", "user-new", "admin", "4 Users", "A username is lowercase letters and dots, and unique", async () => {
    const body = (username: string) => ({ username, name: "Test Person", role: "sales", branch: "BR-1", active: true });
    return { address: "/users/new", unchanged: "/users", attempts: [
      ok("lowercase letters and a dot", body("test.person")), no("capital letters", body("Test.Person")),
      no("underscore", body("test_person")), no("repeated username", body("sales.east")),
    ] };
  });

  // Passwords are shared by every sign-in, so this uses an account no other check signs in with, and puts it back.
  rules.push({ id: "user.password", screen: "change-password", profile: "purchasing", user: userOf("purchasing", "crest"), spec: "4 Users",
    title: "A new password has 8 characters with a letter and a number", setup: async () => {
      const body = (next: string) => ({ current: PASSWORD, next, repeat: next });
      return { address: "/profile/password", unchanged: "/session",
        restore: async (api, attempt) => { await api.act("/profile/password", { current: attempt.body.next, next: PASSWORD, repeat: PASSWORD }); },
        attempts: [
          ok("8 characters with a letter and a number", body("abcdefg1")), no("7 characters", body("abcdef1")),
          no("no number", body("abcdefgh")), no("no letter", body("12345678")),
        ] };
    } });

  add("user.own-admin", "user-edit", "admin", "4 Users", "An administrator cannot remove their own admin access", async (api) => {
    const me = first((await rows(api, "/users")).filter((u) => u.username === "admin"), "admin user");
    const body = (role: string, active: boolean) => ({ name: me.name, role, branch: "BR-1", active });
    return { address: `/users/${me.id}/edit`, unchanged: "/users", attempts: [no("own role changed to sales", body("sales", true)), no("own account deactivated", body("admin", false))] };
  });

  add("customer.unique-name", "customer-new", "sales", "4 Users", "Customer names are unique", async (api) => {
    const existing = first(await rows(api, "/customers"), "customer");
    const segment = first(await options(api, "/customers/new", "segment"), "segment");
    const terms = first(await options(api, "/customers/new", "termsDays"), "terms");
    const body = (name: string) => ({ name, city: "Seabright", segment, termsDays: Number(terms), notes: "" });
    return { address: "/customers/new", unchanged: "/customers", attempts: [ok("a new name", body("Zz Test Trading")), no("a repeated name", body(existing.name))] };
  });

  add("customer.contact", "contact-new", "sales", "4 Users", "A contact needs a valid email and phone", async (api) => {
    const id = first(await rows(api, "/customers"), "customer").id;
    const body = (email: string, phone = "555-123-4567") => ({ name: "Test Person", title: "Owner", email, phone });
    return { address: `/customers/${id}/contacts/new`, unchanged: `/customers/${id}`, attempts: [
      ok("valid email and phone", body("test.person@customer.example")), no("email without domain", body("test.person@")),
      no("email without @", body("test.person.example")), no("phone with letters", body("test@customer.example", "abc")),
      no("empty phone", body("test@customer.example", "")),
    ] };
  });

  add("receiving.quantity", "purchase-order-receive", "warehouse", "4 Purchasing", "A receipt takes at most what is outstanding", async (api) => {
    const order = first(await rows(api, "/purchase-orders?status=Sent"), "sent purchase order");
    const lines = (await api.record(`/purchase-orders/${order.id}`)).tabs.lines ?? [];
    const line = first(lines, "line");
    const outstanding = line.qty - line.received;
    // The form asks for every line: the others receive nothing.
    const body = (qty: number) => ({ ...Object.fromEntries(lines.map((_, i) => [`qty${i}`, i === 0 ? qty : 0])), note: "" });
    return { address: `/purchase-orders/${order.id}/receive`, unchanged: `/purchase-orders/${order.id}`, attempts: [
      ok("receipt of the outstanding quantity", body(outstanding)), no("receipt of one unit more than outstanding", body(outstanding + 1)),
      no("negative receipt", body(-1)),
    ] };
  });

  add("delivery.schedule", "delivery-schedule", "warehouse", "4 Deliveries", "A delivery is scheduled from today on, within the vehicle's capacity", async (api) => {
    const delivery = first(await rows(api, "/deliveries?status=Unscheduled"), "unscheduled delivery");
    const form = `/deliveries/${delivery.id}/schedule`;
    const vehicles = await options(api, form, "vehicleId");
    const drivers = (await rows(api, "/drivers")).filter((d) => d.licence !== "Expired");
    const expired = (await rows(api, "/drivers")).find((d) => d.licence === "Expired");
    const fleet = await rows(api, "/vehicles");
    // A day far enough ahead that nothing else is planned on it.
    const date = addDays(TODAY, 20);
    const driver = first(drivers.filter((d) => d.licenseExpiry >= date), "driver with a valid licence");
    const vehicle = first(fleet.filter((v) => vehicles.includes(v.id) && v.status === "Available" && v.capacityKg >= delivery.weightKg), "vehicle big enough");
    const body = (day: string, vehicleId = vehicle.id, driverId = driver.id) => ({ date: day, vehicleId, driverId });
    const small = fleet.find((v) => v.status === "Available" && v.capacityKg < delivery.weightKg);
    return { address: form, unchanged: `/deliveries/${delivery.id}`, attempts: [
      ok("a free day ahead", body(date)), no("yesterday", body(dayBefore(TODAY))),
      ...(small ? [no("load above the vehicle's capacity", body(date, small.id))] : []),
      ...(expired ? [no("driver with an expired licence", body(date, vehicle.id, expired.id))] : []),
    ] };
  });

  add("delivery.complete", "delivery-outcome", "warehouse", "4 Deliveries", "Delivered needs a signature; Failed needs a note", async (api) => {
    const delivery = first(await rows(api, "/deliveries?status=Scheduled"), "scheduled delivery");
    const body = (outcome: string, signedBy: string, note: string) => ({ outcome, signedBy, note });
    return { address: `/deliveries/${delivery.id}/complete`, unchanged: `/deliveries/${delivery.id}`, attempts: [
      ok("delivered and signed", body("Delivered", "R. Test", "")), no("delivered without a signer", body("Delivered", "", "")),
      ok("failed with a note", body("Failed", "", "Nobody at the gate")), no("failed without a note", body("Failed", "", "")),
    ] };
  });

  return rules;
}

export function validationChecks({ api, settings }: Snapshot): Check[] {
  return ruleList(settings).map(({ setup, screen, profile, user, id, spec, title }) => ({
    id: `validation.${id}`, type: "validation", spec, title, severity: "high", screen, profile,
    run: () => run(api.env, user ?? userOf(profile), setup),
  }));
}
