import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { TODAY, addDays, invoiceBalance, orderTotals, round2, standard, stockIndex, sum, warehouseStock } from '../src/domain/rules.js';
import { seed, start } from './harness.js';

const open = async (t: TestContext) => {
  const app = await start();
  t.after(app.close);
  return app;
};
const ok = (r: { status: number; error?: string; redirect?: string }) => {
  assert.equal(r.status, 200, r.error);
  return r.redirect!.split('/').at(-1)!.split('?')[0]!;
};

test('seed data agrees with the business rules', () => {
  assert.ok([...stockIndex(seed).values()].every((qty) => qty >= 0), 'no location holds negative stock');
  for (const w of seed.warehouses) for (const p of seed.products) assert.ok(warehouseStock(seed, p.id, w.id).available >= 0, `${p.id} ${w.id}`);
  for (const invoice of seed.invoices) {
    const order = seed.orders.find((o) => o.id === invoice.orderId)!;
    assert.ok(order.status === 'Shipped' || order.status === 'Delivered');
    assert.equal(invoice.total, orderTotals(standard, seed, order).total);
    assert.ok(invoiceBalance(seed, invoice) >= 0);
  }
  for (const d of seed.deliveries.filter((x) => x.status === 'Scheduled')) {
    const truck = seed.vehicles.find((v) => v.id === d.vehicleId)!;
    const load = sum(seed.deliveries.filter((x) => x.status === 'Scheduled' && x.vehicleId === d.vehicleId && x.date === d.date), (x) => x.weightKg);
    assert.ok(load <= truck.capacityKg, `${truck.id} on ${d.date}`);
  }
});

test('order to cash: confirm, ship, invoice, pay', async (t) => {
  const admin = await (await open(t)).as('admin');
  const product = seed.products[0]!;
  const warehouse = seed.warehouses[0]!;
  const customer = seed.customers.find((c) => c.branch === warehouse.branch && !c.onHold && !seed.invoices.some((i) => i.customerId === c.id && invoiceBalance(seed, i) > 0))!;
  const order = ok(await admin.send('/orders/new', { customerId: customer.id, warehouseId: warehouse.id, requestedDate: addDays(TODAY, 5) }));
  ok(await admin.send(`/orders/${order}/lines/new`, { productId: product.id, qty: 2, price: product.price, discountPct: 0 }));
  const stock = async () => (await admin.get(`/orders/${order}`)).tabs.availability[0];
  const before = await stock();
  ok(await admin.send(`/orders/${order}/confirm`));
  assert.equal((await stock()).reserved, before.reserved + 2);
  ok(await admin.send(`/orders/${order}/ship`, { shipDate: TODAY, checked: true }));
  assert.equal((await stock()).onHand, before.onHand - 2);
  const invoice = (await admin.get(`/invoices?q=${customer.name}&sort=-id`)).rows[0];
  const total = (await admin.get(`/orders/${order}`)).fields['Order total'];
  assert.equal(invoice.total, total);
  assert.equal((await admin.send(`/invoices/${invoice.id}/pay`, { amount: round2(total + 1), method: 'Cash', date: TODAY })).status, 422);
  ok(await admin.send(`/invoices/${invoice.id}/pay`, { amount: total, method: 'Cash', date: TODAY, reference: 'T1' }));
  assert.equal((await admin.get(`/invoices/${invoice.id}`)).fields.Status, 'Paid');
});

test('purchase to stock and transfer between warehouses', async (t) => {
  const admin = await (await open(t)).as('admin');
  const product = seed.products[0]!;
  const [from, to] = seed.warehouses as [typeof seed.warehouses[0], typeof seed.warehouses[0]];
  const onHand = async (warehouseId: string) => (await admin.get(`/products/${product.id}`)).tabs.stock.find((r: any) => r.id === warehouseId).onHand as number;

  const po = ok(await admin.send('/purchase-orders/new', { supplierId: product.supplierId, warehouseId: from.id }));
  ok(await admin.send(`/purchase-orders/${po}/lines/new`, { productId: product.id, qty: 10, cost: product.cost }));
  const draft = await admin.send(`/purchase-orders/${po}/receive`, { qty0: 10 });
  assert.equal(draft.status, 422);
  ok(await admin.send(`/purchase-orders/${po}/send`));
  const start = await onHand(from.id);
  ok(await admin.send(`/purchase-orders/${po}/receive`, { qty0: 4 }));
  assert.equal(await onHand(from.id), start + 4);

  const target = await onHand(to.id);
  const transfer = ok(await admin.send('/transfers/new', { from: from.id, to: to.id, productId: product.id, qty: 3 }));
  ok(await admin.send(`/transfers/${transfer}/dispatch`));
  assert.equal(await onHand(from.id), start + 1);
  ok(await admin.send(`/transfers/${transfer}/receive`, { qty0: 3 }));
  assert.equal(await onHand(to.id), target + 3);
});

test('a resalable return restocks and credits the invoice', async (t) => {
  const admin = await (await open(t)).as('admin');
  const request = seed.returns.find((r) => r.status === 'Requested')!;
  const order = seed.orders.find((o) => o.id === request.orderId)!;
  const invoice = seed.invoices.find((i) => i.orderId === order.id)!;
  const before = (await admin.get(`/invoices/${invoice.id}`)).tabs.credits.length;
  ok(await admin.send(`/returns/${request.id}/receive`, { decision: 'Accept', condition: 'Resalable' }));
  assert.equal((await admin.get(`/invoices/${invoice.id}`)).tabs.credits.length, before + 1);
  assert.equal((await admin.get(`/movements?q=${request.id}`)).total, 1);
});

test('permissions hold on the server, for screens and API', async (t) => {
  const app = await open(t);
  const sales = await app.as('sales.east');
  const customer = seed.customers.find((c) => c.branch === 'BR-1')!;
  assert.equal((await sales.send(`/customers/${customer.id}/credit`, { creditLimit: 1000 })).status, 403);
  assert.equal((await sales.call('/users')).status, 403);
  assert.equal((await (await app.as('warehouse.east')).call('/api/invoices')).status, 403);
  const foreign = seed.customers.find((c) => c.branch === 'BR-2')!;
  assert.equal((await sales.call(`/api/customers/${foreign.id}`)).status, 404);
  await assert.rejects(app.as('sales.former'));
  assert.equal((await fetch(`${app.origin}/api/login`, { method: 'POST', headers: { origin: 'http://evil.example' }, body: '{}' })).status, 403);
});

test('reset restores the starting data', async (t) => {
  const app = await open(t);
  const admin = await app.as('admin');
  const order = seed.orders.find((o) => o.status === 'Draft')!;
  ok(await admin.send(`/orders/${order.id}/cancel`, { reason: 'Customer request' }));
  assert.equal((await fetch(`${app.origin}/_local/reset`, { method: 'POST' })).status, 200);
  assert.equal((await admin.get(`/orders/${order.id}`)).fields.Status, 'Draft');
});
