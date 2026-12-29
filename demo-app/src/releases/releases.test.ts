import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TODAY, addDays, daysBetween, invoiceBalance, round2, standard, sum } from '../domain/rules.js';
import { seed, start } from '../../tests/harness.js';
import { CHANGES, withChanges } from './index.js';

type App = Awaited<ReturnType<typeof start>>;
// State lives in the session, so a scenario must keep using the same sign-in.
const sessions = new WeakMap<App, ReturnType<App['as']>>();
const admin = (app: App) => sessions.get(app) ?? sessions.set(app, app.as('admin')).get(app)!;
const found = <T>(value: T | undefined): T => (assert.ok(value !== undefined, 'the seed has no subject for this scenario'), value);

const confirmed = found(seed.orders.find((o) => o.status === 'Confirmed' && o.lines.length >= 3));
const terms = (customerId: string) => seed.customers.find((c) => c.id === customerId)!.termsDays;
const ship = async (app: App, id: string) => {
  const r = await (await admin(app)).send(`/orders/${id}/ship`, { shipDate: TODAY, checked: true });
  assert.equal(r.status, 200, r.error);
};
const userOf = (role: string, branch: string) => seed.users.find((u) => u.role === role && u.branch === branch && u.active)!.username;

// Each scenario answers one question: does the app do what the specification says?
const scenarios: Record<string, (app: App) => Promise<boolean>> = {
  R01: async (app) => {
    const exact = (l: { qty: number; price: number; discountPct: number }) => round2(l.qty * l.price * (1 - l.discountPct / 100));
    const order = found(seed.orders.find((o) => o.lines.some((l) => standard.lineTotal(l.qty, l.price, l.discountPct) !== Math.floor(l.qty * l.price * (1 - l.discountPct / 100) * 100) / 100)));
    const d = await (await admin(app)).get(`/orders/${order.id}`);
    return d.tabs.lines.every((l: any) => l.total === exact(l));
  },
  R02: async (app) => {
    const d = await (await admin(app)).get('/orders?status=Delivered');
    assert.notEqual(d.total % 20, 0);
    return d.pages === Math.ceil(d.total / 20);
  },
  R03: async (app) => (await (await admin(app)).get('/products?sort=price')).rows[0].price === Math.min(...seed.products.map((p) => p.price)),
  R04: async (app) => {
    await ship(app, confirmed.id);
    return (await (await admin(app)).get(`/movements?q=${confirmed.id}`)).total === confirmed.lines.length;
  },
  R05: async (app) => {
    const customer = seed.customers[0]!;
    const sales = await app.as(userOf('sales', customer.branch));
    return (await sales.send(`/customers/${customer.id}/credit`, { creditLimit: customer.creditLimit + 5000, onHold: false })).status === 403;
  },
  R06: async (app) => {
    const order = found(seed.orders.find((o) => o.status === 'Confirmed' && terms(o.customerId) >= 30));
    await ship(app, order.id);
    return (await (await admin(app)).get('/invoices?sort=-id')).rows[0].dueDate === addDays(TODAY, terms(order.customerId));
  },
  R07: async (app) => {
    const d = await (await app.as(userOf('finance', 'BR-1'))).get('/reports/aging');
    return d.total === new Set(seed.invoices.filter((i) => i.branch === 'BR-1' && invoiceBalance(seed, i) > 0).map((i) => i.customerId)).size;
  },
  R08: async (app) => {
    const invoice = seed.invoices.find((i) => i.id === seed.creditNotes[0]!.invoiceId)!;
    return (await (await admin(app)).call(`/customers/${invoice.customerId}/statement`)).status === 200;
  },
  R09: async (app) => {
    const user = await admin(app);
    const from = Date.now();
    await user.get('/movements?type=Shipment');
    return Date.now() - from < 3000;
  },
  R10: async (app) => {
    const user = await admin(app);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await user.call('/route-board')).status);
    return statuses.every((s) => s === 200);
  },
  R11: async (app) => {
    const supplier = found(seed.suppliers.find((s) => !s.notes));
    const html = await (await admin(app)).html(`/suppliers/${supplier.id}`);
    const raw = /data-summary="([^"]*)"/.exec(html)![1]!;
    try {
      JSON.parse(raw.replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      return true;
    } catch {
      return false;
    }
  },
  R12: async (app) => {
    const order = found(seed.orders.find((o) => o.status === 'Draft'));
    const sales = await app.as(userOf('sales', order.branch));
    const r = await sales.send(`/orders/${order.id}/edit`, { requestedDate: addDays(TODAY, 5), customerRef: '', discountPct: seed.settings.salesDiscountLimit + 0.5 });
    return r.status === 422 && r.field === 'discountPct';
  },
  R13: async (app) => {
    const order = found(seed.orders.find((o) => o.status === 'Confirmed'));
    return (await (await admin(app)).get(`/customers/${order.customerId}/statement`)).fields['Open orders'] > 0;
  },
  R14: async (app) => {
    const open = seed.invoices.filter((i) => invoiceBalance(seed, i) > 0);
    const edge = found(open.find((i) => daysBetween(i.dueDate, TODAY) === 30));
    const name = seed.customers.find((c) => c.id === edge.customerId)!.name;
    const expected = round2(sum(open.filter((i) => i.customerId === edge.customerId && daysBetween(i.dueDate, TODAY) >= 1 && daysBetween(i.dueDate, TODAY) <= 30), (i) => invoiceBalance(seed, i)));
    const d = await (await admin(app)).get(`/reports/aging?q=${encodeURIComponent(name)}`);
    return d.rows.find((r: any) => r.customerId === edge.customerId).d30 === expected;
  },
  R15: async (app) => {
    const { date } = seed.invoices[0]!;
    return (await (await admin(app)).get(`/invoices?from=${date}&to=${date}`)).total === seed.invoices.filter((i) => i.date === date).length;
  },
  R16: async (app) => {
    const invoice = found(seed.invoices.find((i) => {
      const paid = sum(seed.payments.filter((p) => p.invoiceId === i.id), (p) => p.amount);
      return invoiceBalance(seed, i) === 0 && Math.round(i.total * 100) > Math.floor(paid * 100);
    }));
    return (await (await admin(app)).get(`/invoices/${invoice.id}`)).fields.Status === 'Paid';
  },
  R17: async (app) => {
    const transfer = found(seed.transfers.find((t) => t.status === 'In transit'));
    const user = await admin(app);
    const arrived = transfer.lines[0]!.sent - 1;
    const r = await user.send(`/transfers/${transfer.id}/receive`, { qty0: arrived });
    assert.equal(r.status, 200, r.error);
    const d = await user.get(`/movements?q=${transfer.id}&type=Transfer%20in`);
    return d.rows[0].qty === arrived;
  },
  R18: async (app) => {
    const late = addDays(TODAY, -(seed.settings.returnWindowDays + 1));
    const order = found(seed.orders.find((o) => o.shippedDate === late && !seed.returns.some((r) => r.orderId === o.id)));
    const r = await (await admin(app)).send(`/orders/${order.id}/return`, { productId: order.lines[0]!.productId, qty: 1, reason: 'Wrong item' });
    return r.status === 422;
  },
  R19: async (app) => (await (await admin(app)).get(`/suppliers?q=${encodeURIComponent(seed.suppliers[0]!.name.toLowerCase())}`)).total >= 1,
  R20: async (app) => {
    const waiting = seed.deliveries.filter((d) => d.status === 'Unscheduled');
    const [truck, first, second] = found(seed.vehicles.filter((v) => v.status === 'Available').flatMap((v) => {
      const fit = waiting.filter((d) => d.branch === v.branch && d.weightKg <= v.capacityKg);
      return fit.flatMap((a) => fit.filter((b) => b !== a && a.weightKg + b.weightKg > v.capacityKg).map((b) => [v, a, b] as const));
    })[0]);
    const driver = found(seed.drivers.find((d) => d.branch === truck.branch && d.licenseExpiry > '2026-04-01'));
    const user = await admin(app);
    const body = { date: '2026-03-20', vehicleId: truck.id, driverId: driver.id };
    const one = await user.send(`/deliveries/${first.id}/schedule`, body);
    assert.equal(one.status, 200, one.error);
    return (await user.send(`/deliveries/${second.id}/schedule`, body)).status === 422;
  },
  R21: async (app) => {
    const po = found(seed.purchaseOrders.find((p) => p.status === 'Sent'));
    const body = Object.fromEntries(po.lines.map((l, i) => [`qty${i}`, i === 0 ? l.qty - l.received + 1 : 0]));
    return (await (await admin(app)).send(`/purchase-orders/${po.id}/receive`, body)).status === 422;
  },
  R22: async (app) => (await (await admin(app)).get('/invoices')).totals.total === round2(sum(seed.invoices, (i) => i.total)),
  R23: async (app) => {
    const po = found(seed.purchaseOrders.find((p) => p.status === 'Sent'));
    const d = await (await admin(app)).get(`/products/${po.lines[0]!.productId}`);
    return d.tabs.stock.find((r: any) => r.id === po.warehouseId).onOrder > 0;
  },
  R24: async (app) => {
    const user = await admin(app);
    const reserved = async () => (await user.get(`/orders/${confirmed.id}`)).tabs.availability[0].reserved as number;
    const before = await reserved();
    const r = await user.send(`/orders/${confirmed.id}/cancel`, { reason: 'Customer request' });
    assert.equal(r.status, 200, r.error);
    return (await reserved()) === before - confirmed.lines[0]!.qty;
  },
  R25: async (app) => {
    const product = seed.products[0]!;
    const user = await admin(app);
    const r = await user.send(`/products/${product.id}/price`, { price: round2(product.price + 1), reason: 'Supplier increase' });
    assert.equal(r.status, 200, r.error);
    return (await user.get(`/audit?q=${product.id}`)).rows.some((x: any) => x.action === 'Price changed');
  },
  R26: async (app) => {
    const user = await admin(app);
    const rows = (await user.get('/reports/sales-by-month')).rows;
    return rows.find((r: any) => r.name === '2026-01')?.orders === seed.orders.filter((o) => (o.status === 'Shipped' || o.status === 'Delivered') && o.shippedDate!.startsWith('2026-01')).length;
  },
};

test('every change has a scenario', () => assert.deepEqual(Object.keys(scenarios), CHANGES.map((c) => c.id)));

for (const change of CHANGES) {
  test(`${change.id} changes what the specification promises`, async (t) => {
    for (const [behaviour, correct] of [[standard, true], [withChanges([change]), false]] as const) {
      const app = await start(behaviour);
      t.after(app.close);
      assert.equal(await scenarios[change.id]!(app), correct, correct ? 'clean app' : 'changed app');
    }
  });
}
