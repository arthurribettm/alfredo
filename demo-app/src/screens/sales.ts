import { RuleError, TODAY, creditPosition, daysBetween, invoiceBalance, invoiceStatus, orderTotals, orderWeight, pickFrom, round2, sum, warehouseStock } from '../domain/rules.js';
import type { Order } from '../domain/types.js';
import { choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, options, pickFilter, post, scoped, search, tab, unique, yesNo, type Ctx, type Field, type Screen } from './kit.js';

const customer = (c: Ctx) => find(mine(c, c.s.customers), c.params.id, 'Customer');
const order = (c: Ctx) => find(mine(c, c.s.orders), c.params.id, 'Order');
const ret = (c: Ctx) => find(mine(c, c.s.returns), c.params.id, 'Return');
const product = (c: Ctx, id: string) => c.s.products.find((p) => p.id === id)!;
const orderRow = (c: Ctx, o: Order) => ({ id: o.id, date: o.date, customerId: o.customerId, customer: nameOf(c.s.customers, o.customerId), status: o.status, lines: o.lines.length, requested: o.requestedDate, total: orderTotals(c.b, c.s, o).total });

const customerFields = (c: Ctx, current?: ReturnType<typeof customer>): Field[] => [
  { name: 'name', label: 'Trading name', type: 'text', value: current?.name, required: true },
  { name: 'city', label: 'City', type: 'text', value: current?.city, required: true },
  { name: 'segment', label: 'Segment', type: 'select', value: current?.segment, options: choices(['Retail', 'Trade', 'Hospitality', 'Contractor']), required: true },
  { name: 'termsDays', label: 'Payment terms (days)', type: 'select', value: current?.termsDays ?? 30, options: choices(['15', '30', '45', '60']), required: true, group: c.v >= 43 ? 'Billing' : undefined },
  { name: 'notes', label: 'Delivery notes', type: 'textarea', value: current?.notes },
];

function lineFields(c: Ctx, o: Order, index?: number): Field[] {
  const line = index === undefined ? undefined : o.lines[index];
  return [
    ...(line ? [] : [{ name: 'productId', label: 'Product', type: 'select', required: true, options: c.s.products.filter((p) => p.active).map((p): [string, string] => [p.id, `${p.sku} · ${p.name}`]) } as Field]),
    { name: 'qty', label: 'Quantity', type: 'number', value: line?.qty, required: true, min: line ? 0 : 1, max: 10000, integer: true, hint: line ? 'Enter 0 to remove the line.' : undefined },
    { name: 'discountPct', label: 'Line discount (%)', type: 'number', value: line?.discountPct ?? 0, min: 0, max: 100, required: true },
  ];
}
function checkLineDiscount(c: Ctx, pct: number) {
  const limit = c.user.role === 'admin' ? 25 : c.s.settings.salesDiscountLimit;
  ensure(c.b.discountAllowed(pct, limit), `Discount cannot exceed ${limit}% for your role.`, 'discountPct');
}
function draft(c: Ctx) {
  const o = order(c);
  ensure(o.status === 'Draft', 'Only draft orders can be changed.');
  return o;
}

export const sales: Screen[] = [
  list({
    path: '/customers', title: 'Customers', module: 'Sales', perm: 'customers.view', nav: true, sort: 'name',
    create: { label: 'New customer', href: '/customers/new', perm: 'customers.edit' },
    columns: (c) => [col('id', 'Account', 'text', '/customers/{id}'), col('name', 'Name'), col('city', 'City'), col('segment', 'Segment'), col('terms', 'Terms (days)', 'num'), col('limit', c.v >= 43 ? 'Credit line' : 'Credit limit', 'money'), col('rep', c.v >= 44 ? 'Account manager' : 'Sales rep'), col('standing', 'Standing', 'status')],
    filters: (c) => [search('Name or account', 'name', 'id'), pickFilter('segment', 'Segment', unique(c.s.customers.map((x) => x.segment))), pickFilter('standing', 'Standing', ['Active', 'On hold'])],
    rows: (c) => scoped(c, c.s.customers).map((x) => ({ id: x.id, name: x.name, city: x.city, segment: x.segment, terms: x.termsDays, limit: x.creditLimit, rep: nameOf(c.s.users, x.repId), standing: x.onHold ? 'On hold' : 'Active' })),
  }),
  form({
    path: '/customers/new', title: 'New customer', module: 'Sales', perm: 'customers.edit',
    fields: (c) => customerFields(c),
    submit: (c, v) => {
      ensure(!c.s.customers.some((x) => x.name.toLowerCase() === v.name!.toLowerCase()), 'A customer with this name already exists.', 'name');
      const id = nextId(c.s.customers, 'C', 4);
      c.s.customers.push({ id, name: v.name!, city: v.city!, segment: v.segment!, termsDays: Number(v.termsDays), notes: v.notes ?? '', branch: c.user.branch, creditLimit: 5000, onHold: false, repId: c.user.id, createdOn: TODAY, contacts: [] });
      log(c, 'Created', 'Customer', id, v.name!);
      return `/customers/${id}`;
    },
  }),
  detail({
    path: '/customers/:id', title: 'Customer', module: 'Sales', perm: 'customers.view', load: customer,
    heading: (_c, x) => x.name,
    fields: (c, x) => [['Account', x.id], ['City', x.city], ['Segment', x.segment], ['Payment terms', `${x.termsDays} days`], [c.v >= 43 ? 'Credit line' : 'Credit limit', x.creditLimit, 'money'], ['Available credit', creditPosition(c.b, c.s, x.id).available, 'money'], ['On hold', yesNo(x.onHold)], [c.v >= 44 ? 'Account manager' : 'Sales rep', nameOf(c.s.users, x.repId)], ['Customer since', x.createdOn, 'date'], ['Delivery notes', x.notes || '—']],
    tabs: (c, x) => [
      tab('contacts', 'Contacts', [col('name', 'Name'), col('title', 'Role'), col('email', 'Email'), col('phone', 'Phone')], x.contacts.map((k) => ({ ...k })), 'No contacts recorded.'),
      tab('orders', 'Orders', [col('id', 'Order', 'text', '/orders/{id}'), col('date', 'Date', 'date'), col('status', 'Status', 'status'), col('total', 'Total', 'money')], c.s.orders.filter((o) => o.customerId === x.id).map((o) => orderRow(c, o)).reverse(), 'No orders yet.'),
      tab('invoices', 'Invoices', [col('id', 'Invoice', 'text', '/invoices/{id}'), col('date', 'Issued', 'date'), col('dueDate', 'Due', 'date'), col('balance', 'Balance', 'money'), col('status', 'Status', 'status')], c.s.invoices.filter((i) => i.customerId === x.id).map((i) => ({ id: i.id, date: i.date, dueDate: i.dueDate, balance: invoiceBalance(c.s, i), status: invoiceStatus(c.b, c.s, i) })).reverse(), 'Nothing invoiced yet.'),
    ],
    actions: (_c, x) => [{ label: 'Edit', href: `/customers/${x.id}/edit`, perm: 'customers.edit' }, { label: 'Add contact', href: `/customers/${x.id}/contacts/new`, perm: 'customers.edit' }, { label: 'Change credit', href: `/customers/${x.id}/credit`, perm: 'customers.credit' }, { label: 'Statement', href: `/customers/${x.id}/statement`, perm: 'invoices.view' }, { label: 'New order', href: `/orders/new?customerId=${x.id}`, perm: 'orders.edit' }],
  }),
  form({
    path: '/customers/:id/edit', title: 'Edit customer', module: 'Sales', perm: 'customers.edit',
    fields: (c) => customerFields(c, customer(c)),
    submit: (c, v) => {
      const x = customer(c);
      ensure(!c.s.customers.some((y) => y.id !== x.id && y.name.toLowerCase() === v.name!.toLowerCase()), 'A customer with this name already exists.', 'name');
      Object.assign(x, { name: v.name, city: v.city, segment: v.segment, termsDays: Number(v.termsDays), notes: v.notes ?? '' });
      log(c, 'Updated', 'Customer', x.id, x.name);
      return `/customers/${x.id}`;
    },
  }),
  form({
    path: '/customers/:id/contacts/new', title: 'Add contact', module: 'Sales', perm: 'customers.edit',
    fields: (c) => { customer(c); return [{ name: 'name', label: 'Full name', type: 'text', required: true }, { name: 'title', label: 'Role', type: 'select', options: choices(['Buyer', 'Owner', 'Accounts payable', 'Manager']), required: true }, { name: 'email', label: 'Email', type: 'text', required: true }, { name: 'phone', label: 'Phone', type: 'text', required: true }]; },
    submit: (c, v) => {
      const x = customer(c);
      ensure(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email!), 'Enter a valid email address.', 'email');
      ensure(/^[\d\s()+-]{7,}$/.test(v.phone!), 'Enter a valid phone number.', 'phone');
      x.contacts.push({ name: v.name!, title: v.title!, email: v.email!, phone: v.phone! });
      log(c, 'Contact added', 'Customer', x.id, v.name!);
      return `/customers/${x.id}?tab=contacts`;
    },
  }),
  form({
    path: '/customers/:id/credit', title: 'Change credit terms', module: 'Sales', perm: 'customers.credit',
    intro: (c) => { const p = creditPosition(c.b, c.s, customer(c).id); return `Current exposure ${p.exposure.toFixed(2)}; oldest overdue invoice ${p.oldestOverdueDays} days.`; },
    fields: (c) => { const x = customer(c); return [{ name: 'creditLimit', label: 'Credit limit', type: 'number', value: x.creditLimit, required: true, min: 0, max: 500000 }, { name: 'onHold', label: 'Put account on hold', type: 'checkbox', value: x.onHold }, { name: 'reason', label: 'Reason for change', type: 'textarea', required: true }]; },
    submit: (c, v) => {
      const x = customer(c);
      x.creditLimit = Number(v.creditLimit);
      x.onHold = v.onHold === 'on';
      log(c, 'Credit changed', 'Customer', x.id, `${x.creditLimit} · ${v.reason}`);
      return `/customers/${x.id}`;
    },
  }),
  detail({
    path: '/customers/:id/statement', title: 'Statement', module: 'Sales', perm: 'invoices.view', stacked: true,
    load: (c) => { const x = customer(c); c.b.guardPage(c.path, x.id, c.s); return x; },
    heading: (_c, x) => `Statement · ${x.name}`,
    fields: (c, x) => { const p = creditPosition(c.b, c.s, x.id); return [['Statement date', TODAY, 'date'], ['Outstanding invoices', p.receivables, 'money'], ['Open orders', p.openOrders, 'money'], ['Total exposure', p.exposure, 'money'], ['Oldest overdue (days)', p.oldestOverdueDays, 'num']]; },
    tabs: (c, x) => {
      const invoices = c.s.invoices.filter((i) => i.customerId === x.id);
      const ids = new Set(invoices.map((i) => i.id));
      const entries = [
        ...invoices.map((i) => ({ date: i.date, ref: i.id, kind: 'Invoice', amount: i.total })),
        ...c.s.payments.filter((p) => ids.has(p.invoiceId)).map((p) => ({ date: p.date, ref: p.id, kind: 'Payment', amount: -p.amount })),
        ...c.s.creditNotes.filter((n) => ids.has(n.invoiceId)).map((n) => ({ date: n.date, ref: n.id, kind: 'Credit note', amount: -n.amount })),
      ].sort((a, b) => a.date.localeCompare(b.date) || a.ref.localeCompare(b.ref));
      let running = 0;
      return [tab('ledger', 'Account activity', [col('date', 'Date', 'date'), col('ref', 'Reference'), col('kind', 'Type'), col('amount', 'Amount', 'money'), col('balance', 'Balance', 'money')], entries.map((e) => ({ ...e, balance: (running = round2(running + e.amount)) })), 'No activity on this account.')];
    },
  }),

  list({
    path: '/orders', title: 'Sales orders', module: 'Sales', perm: 'orders.view', nav: true, sort: '-id', totals: ['total'],
    create: { label: 'New order', href: '/orders/new', perm: 'orders.edit' },
    columns: (c) => [col('id', 'Order', 'text', '/orders/{id}'), col('date', 'Date', 'date'), col('customer', 'Customer', 'text', '/customers/{customerId}'), ...(c.v >= 43 ? [col('requested', 'Requested date', 'date')] : []), col('lines', 'Lines', 'num'), col('total', 'Total', 'money'), col('status', 'Status', 'status')],
    filters: () => [search('Order or customer', 'id', 'customer'), pickFilter('status', 'Status', ['Draft', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled']), ...dates],
    rows: (c) => scoped(c, c.s.orders).map((o) => orderRow(c, o)),
  }),
  form({
    path: '/orders/new', title: 'New sales order', module: 'Sales', perm: 'orders.edit', submitLabel: 'Create draft',
    fields: (c) => [
      { name: 'customerId', label: 'Customer', type: 'select', value: c.query.customerId, options: options(mine(c, c.s.customers)), required: true },
      { name: 'warehouseId', label: 'Ship from', type: 'select', options: options(mine(c, c.s.warehouses)), required: true },
      { name: 'requestedDate', label: 'Requested delivery date', type: 'date', required: true },
      { name: 'customerRef', label: 'Customer reference', type: 'text' },
    ],
    submit: (c, v) => {
      const x = find(c.s.customers, v.customerId, 'Customer');
      ensure(find(c.s.warehouses, v.warehouseId).branch === x.branch, 'The warehouse must belong to the customer’s branch.', 'warehouseId');
      ensure(v.requestedDate! >= TODAY, 'Requested date cannot be in the past.', 'requestedDate');
      const id = nextId(c.s.orders, 'SO');
      c.s.orders.push({ id, date: TODAY, customerId: x.id, branch: x.branch, warehouseId: v.warehouseId!, status: 'Draft', discountPct: 0, requestedDate: v.requestedDate!, repId: c.user.id, customerRef: v.customerRef ?? '', lines: [] });
      log(c, 'Created', 'Order', id, x.name);
      return `/orders/${id}`;
    },
  }),
  detail({
    path: '/orders/:id', title: 'Sales order', module: 'Sales', perm: 'orders.view', load: order,
    heading: (_c, o) => `Order ${o.id}`,
    fields: (c, o) => {
      const t = orderTotals(c.b, c.s, o);
      const invoice = c.s.invoices.find((i) => i.orderId === o.id);
      return [['Status', o.status, 'status'], ['Customer', nameOf(c.s.customers, o.customerId), 'text', `/customers/${o.customerId}`], ['Order date', o.date, 'date'], ['Requested date', o.requestedDate, 'date'], ['Ship from', nameOf(c.s.warehouses, o.warehouseId)], ['Customer reference', o.customerRef || '—'], ['Weight (kg)', orderWeight(c.s, o), 'num'], ['Subtotal', t.subtotal, 'money'], [`Order discount (${o.discountPct}%)`, t.discount, 'money'], ['Freight', t.freight, 'money'], ['Order total', t.total, 'money'], ...(invoice ? [['Invoice', invoice.id, 'text', `/invoices/${invoice.id}`] as const].map((x) => [...x] as [string, string, 'text', string]) : []), ...(o.cancelReason ? [['Cancellation reason', o.cancelReason] as [string, string]] : [])];
    },
    tabs: (c, o) => [
      tab('lines', 'Lines', [col('sku', 'SKU', 'text', '/products/{productId}'), col('name', 'Product'), col('qty', 'Qty', 'num'), col('price', 'Unit price', 'money'), col('discountPct', 'Disc.', 'pct'), col('total', 'Line total', 'money'), ...(o.status === 'Draft' ? [col('edit', '', 'text', `/orders/${o.id}/lines/{n}`)] : [])],
        o.lines.map((l, n) => ({ n, productId: l.productId, sku: product(c, l.productId).sku, name: product(c, l.productId).name, qty: l.qty, price: l.price, discountPct: l.discountPct, total: c.b.lineTotal(l.qty, l.price, l.discountPct), edit: 'Change' })), 'No lines yet. Add a product to continue.'),
      tab('availability', 'Availability', [col('sku', 'SKU'), col('ordered', 'Ordered', 'num'), col('onHand', 'On hand', 'num'), col('reserved', 'Reserved', 'num'), col('available', 'Available', 'num')],
        o.lines.map((l) => ({ sku: product(c, l.productId).sku, ordered: l.qty, ...warehouseStock(c.s, l.productId, o.warehouseId) })), 'No lines to check.'),
      tab('history', 'History', [col('at', 'When'), col('user', 'User'), col('action', 'Action'), col('detail', 'Detail')], c.s.audit.filter((a) => a.entityId === o.id).map((a) => ({ ...a, user: nameOf(c.s.users, a.userId) })), 'No history.'),
    ],
    actions: (_c, o) => [
      o.status === 'Draft' && { label: 'Add line', href: `/orders/${o.id}/lines/new`, perm: 'orders.edit' },
      o.status === 'Draft' && { label: 'Edit header', href: `/orders/${o.id}/edit`, perm: 'orders.edit' },
      o.status === 'Draft' && { label: 'Confirm order', href: `/orders/${o.id}/confirm`, perm: 'orders.edit', post: true },
      (o.status === 'Draft' || o.status === 'Confirmed') && { label: 'Cancel order', href: `/orders/${o.id}/cancel`, perm: 'orders.edit' },
      o.status === 'Confirmed' && { label: 'Ship order', href: `/orders/${o.id}/ship`, perm: 'orders.ship' },
      o.status !== 'Draft' && { label: 'Picking list', href: `/orders/${o.id}/picking`, perm: 'orders.view' },
      (o.status === 'Shipped' || o.status === 'Delivered') && { label: 'Start return', href: `/orders/${o.id}/return`, perm: 'returns.create' },
    ],
  }),
  form({
    path: '/orders/:id/edit', title: 'Edit order header', module: 'Sales', perm: 'orders.edit',
    fields: (c) => { const o = draft(c); return [{ name: 'requestedDate', label: 'Requested delivery date', type: 'date', value: o.requestedDate, required: true }, { name: 'customerRef', label: 'Customer reference', type: 'text', value: o.customerRef }, { name: 'discountPct', label: 'Order discount (%)', type: 'number', value: o.discountPct, min: 0, max: 100, required: true }]; },
    submit: (c, v) => {
      const o = draft(c);
      checkLineDiscount(c, Number(v.discountPct));
      Object.assign(o, { requestedDate: v.requestedDate, customerRef: v.customerRef ?? '', discountPct: Number(v.discountPct) });
      log(c, 'Updated', 'Order', o.id, `Discount ${o.discountPct}%`);
      return `/orders/${o.id}`;
    },
  }),
  form({
    path: '/orders/:id/lines/new', title: 'Add order line', module: 'Sales', perm: 'orders.edit',
    fields: (c) => lineFields(c, draft(c)),
    submit: (c, v) => {
      const o = draft(c);
      checkLineDiscount(c, Number(v.discountPct));
      ensure(!o.lines.some((l) => l.productId === v.productId), 'This product is already on the order.', 'productId');
      const p = find(c.s.products, v.productId, 'Product');
      o.lines.push({ productId: p.id, qty: Number(v.qty), price: p.price, discountPct: Number(v.discountPct) });
      log(c, 'Line added', 'Order', o.id, p.sku);
      return `/orders/${o.id}`;
    },
  }),
  form({
    path: '/orders/:id/lines/:line', title: 'Change order line', module: 'Sales', perm: 'orders.edit',
    fields: (c) => { const o = draft(c); ensure(o.lines[Number(c.params.line)], 'Line not found.'); return lineFields(c, o, Number(c.params.line)); },
    submit: (c, v) => {
      const o = draft(c);
      const line = o.lines[Number(c.params.line)];
      ensure(line, 'Line not found.');
      checkLineDiscount(c, Number(v.discountPct));
      if (Number(v.qty) === 0) o.lines.splice(Number(c.params.line), 1);
      else Object.assign(line, { qty: Number(v.qty), discountPct: Number(v.discountPct) });
      log(c, 'Line changed', 'Order', o.id, line.productId);
      return `/orders/${o.id}`;
    },
  }),
  post('/orders/:id/confirm', 'orders.edit', (c) => {
    const o = draft(c);
    ensure(o.lines.length, 'Add at least one line before confirming.');
    const x = find(c.s.customers, o.customerId);
    ensure(!x.onHold, 'The customer account is on hold.');
    const credit = creditPosition(c.b, c.s, x.id);
    ensure(credit.oldestOverdueDays <= 60, 'The customer has an invoice more than 60 days overdue.');
    ensure(orderTotals(c.b, c.s, o).total <= credit.available, `This order exceeds the available credit of ${credit.available.toFixed(2)}.`);
    for (const l of o.lines) ensure(l.qty <= warehouseStock(c.s, l.productId, o.warehouseId).available, `Not enough available stock for ${product(c, l.productId).sku}.`);
    o.status = 'Confirmed';
    log(c, 'Confirmed', 'Order', o.id, x.name);
    return `/orders/${o.id}`;
  }),
  form({
    path: '/orders/:id/cancel', title: 'Cancel order', module: 'Sales', perm: 'orders.edit', submitLabel: 'Cancel this order',
    fields: (c) => { order(c); return [{ name: 'reason', label: 'Reason', type: 'select', options: choices(['Customer request', 'Duplicate order', 'Out of stock']), required: true }]; },
    submit: (c, v) => {
      const o = order(c);
      ensure(o.status === 'Draft' || o.status === 'Confirmed', 'This order can no longer be cancelled.');
      if (o.status === 'Confirmed' && c.b.keepsStockOnCancel()) o.holdsStock = true;
      o.status = 'Cancelled';
      o.cancelReason = v.reason;
      log(c, 'Cancelled', 'Order', o.id, v.reason!);
      return `/orders/${o.id}`;
    },
  }),
  detail({
    path: '/orders/:id/picking', title: 'Picking list', module: 'Sales', perm: 'orders.view', stacked: true, load: order,
    heading: (_c, o) => `Picking list · ${o.id}`,
    fields: (c, o) => [['Warehouse', nameOf(c.s.warehouses, o.warehouseId)], ['Customer', nameOf(c.s.customers, o.customerId)], ['Requested date', o.requestedDate, 'date'], ['Total units', o.lines.reduce((n, l) => n + l.qty, 0), 'num'], ['Weight (kg)', orderWeight(c.s, o), 'num']],
    tabs: (c, o) => [tab('picks', 'Picks by location', [col('location', 'Location'), col('sku', 'SKU'), col('name', 'Product'), col('qty', 'Pick qty', 'num'), col('unit', 'Unit')],
      o.lines.map((l) => { const p = product(c, l.productId); const at = c.s.movements.find((m) => m.productId === p.id && c.s.locations.some((x) => x.id === m.locationId && x.warehouseId === o.warehouseId)); return { location: c.s.locations.find((x) => x.id === at?.locationId)?.code ?? '—', sku: p.sku, name: p.name, qty: l.qty, unit: p.unit }; }).sort((a, b) => a.location.localeCompare(b.location)), 'Nothing to pick.')],
  }),
  form({
    path: '/orders/:id/ship', title: 'Ship order', module: 'Sales', perm: 'orders.ship', submitLabel: 'Ship and invoice',
    fields: (c) => { order(c); return [{ name: 'shipDate', label: 'Ship date', type: 'date', value: TODAY, required: true }, { name: 'checked', label: 'Goods counted against the picking list', type: 'checkbox' }]; },
    submit: (c, v) => {
      const o = order(c);
      ensure(o.status === 'Confirmed', 'Only confirmed orders can be shipped.');
      ensure(v.checked === 'on', 'Confirm the count before shipping.', 'checked');
      ensure(v.shipDate! >= o.date && v.shipDate! <= TODAY, 'Ship date must be between the order date and today.', 'shipDate');
      for (const l of o.lines) ensure(warehouseStock(c.s, l.productId, o.warehouseId).onHand >= l.qty, `Not enough stock on hand for ${product(c, l.productId).sku}.`);
      for (const l of c.b.shipmentLines(o.lines))
        for (const pick of pickFrom(c.s, l.productId, o.warehouseId, l.qty))
          c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: v.shipDate!, productId: l.productId, locationId: pick.locationId, qty: -pick.qty, type: 'Shipment', ref: o.id, userId: c.user.id });
      o.status = 'Shipped';
      o.shippedDate = v.shipDate;
      const x = find(c.s.customers, o.customerId);
      const id = nextId(c.s.invoices, 'INV');
      c.s.invoices.push({ id, orderId: o.id, customerId: x.id, branch: o.branch, date: v.shipDate!, dueDate: c.b.dueDate(v.shipDate!, x.termsDays), total: orderTotals(c.b, c.s, o).total });
      c.s.deliveries.push({ id: nextId(c.s.deliveries, 'D'), orderId: o.id, branch: o.branch, status: 'Unscheduled', date: o.requestedDate, vehicleId: '', driverId: '', weightKg: orderWeight(c.s, o), signedBy: '', note: '' });
      log(c, 'Shipped', 'Order', o.id, id);
      return `/orders/${o.id}`;
    },
  }),
  form({
    path: '/orders/:id/return', title: 'Start a return', module: 'Sales', perm: 'returns.create', submitLabel: 'Request return',
    intro: (c) => `Returns are accepted up to ${c.s.settings.returnWindowDays} days after shipment (shipped ${order(c).shippedDate ?? 'not yet'}).`,
    fields: (c) => [
      { name: 'productId', label: 'Product', type: 'select', required: true, options: order(c).lines.map((l): [string, string] => [l.productId, `${product(c, l.productId).sku} · ${product(c, l.productId).name} (${l.qty} shipped)`]) },
      { name: 'qty', label: 'Quantity returned', type: 'number', required: true, min: 1, integer: true },
      { name: 'reason', label: 'Reason', type: 'select', options: choices(['Damaged in transit', 'Wrong item', 'Over-delivery', 'Quality complaint']), required: true },
    ],
    submit: (c, v) => {
      const o = order(c);
      ensure(o.status === 'Shipped' || o.status === 'Delivered', 'Only shipped orders can be returned.');
      ensure(c.b.returnWindowOk(daysBetween(o.shippedDate!, TODAY), c.s.settings.returnWindowDays), 'The return window for this order has closed.');
      const line = o.lines.find((l) => l.productId === v.productId);
      ensure(line, 'This product is not on the order.', 'productId');
      const returned = c.s.returns.filter((r) => r.orderId === o.id && r.status !== 'Rejected').reduce((n, r) => n + r.lines.reduce((k, l) => k + (l.productId === line.productId ? l.qty : 0), 0), 0);
      ensure(Number(v.qty) <= line.qty - returned, `At most ${line.qty - returned} units can still be returned.`, 'qty');
      const id = nextId(c.s.returns, 'RT', 4);
      c.s.returns.push({ id, orderId: o.id, customerId: o.customerId, branch: o.branch, date: TODAY, status: 'Requested', reason: v.reason!, condition: '', lines: [{ productId: line.productId, qty: Number(v.qty) }] });
      log(c, 'Return requested', 'Return', id, o.id);
      return `/returns/${id}`;
    },
  }),

  list({
    path: '/returns', title: 'Customer returns', module: 'Sales', perm: 'returns.view', nav: true, sort: '-date', empty: 'No returns match these filters.',
    columns: () => [col('id', 'Return', 'text', '/returns/{id}'), col('date', 'Requested', 'date'), col('orderId', 'Order', 'text', '/orders/{orderId}'), col('customer', 'Customer'), col('reason', 'Reason'), col('units', 'Units', 'num'), col('status', 'Status', 'status')],
    filters: (c) => [search('Return, order or customer', 'id', 'orderId', 'customer'), pickFilter('status', 'Status', ['Requested', 'Received', 'Rejected']), pickFilter('reason', 'Reason', unique(c.s.returns.map((r) => r.reason)))],
    rows: (c) => scoped(c, c.s.returns).map((r) => ({ id: r.id, date: r.date, orderId: r.orderId, customer: nameOf(c.s.customers, r.customerId), reason: r.reason, units: r.lines.reduce((n, l) => n + l.qty, 0), status: r.status })),
  }),
  detail({
    path: '/returns/:id', title: 'Return', module: 'Sales', perm: 'returns.view', load: ret,
    heading: (_c, r) => `Return ${r.id}`,
    fields: (c, r) => { const note = c.s.creditNotes.find((n) => n.returnId === r.id); return [['Status', r.status, 'status'], ['Order', r.orderId, 'text', `/orders/${r.orderId}`], ['Customer', nameOf(c.s.customers, r.customerId), 'text', `/customers/${r.customerId}`], ['Requested', r.date, 'date'], ['Reason', r.reason], ['Condition on receipt', r.condition || '—'], ['Credit note', note?.id ?? '—', 'text', note && `/credit-notes/${note.id}`]]; },
    tabs: (c, r) => [tab('items', 'Returned items', [col('sku', 'SKU'), col('name', 'Product'), col('qty', 'Units', 'num')], r.lines.map((l) => ({ sku: product(c, l.productId).sku, name: product(c, l.productId).name, qty: l.qty })), 'No items.')],
    actions: (_c, r) => [r.status === 'Requested' && { label: 'Receive goods', href: `/returns/${r.id}/receive`, perm: 'returns.receive' }],
  }),
  form({
    path: '/returns/:id/receive', title: 'Receive returned goods', module: 'Sales', perm: 'returns.receive',
    fields: (c) => { ret(c); return [{ name: 'decision', label: 'Decision', type: 'select', options: choices(['Accept', 'Reject']), required: true }, { name: 'condition', label: 'Condition', type: 'select', options: choices(['Resalable', 'Damaged']), required: true }]; },
    submit: (c, v) => {
      const r = ret(c);
      if (r.status !== 'Requested') throw new RuleError('This return has already been processed.');
      r.status = v.decision === 'Accept' ? 'Received' : 'Rejected';
      if (r.status === 'Received') {
        r.condition = v.condition!;
        const o = find(c.s.orders, r.orderId);
        if (r.condition === 'Resalable') for (const l of r.lines) {
          const locationId = c.s.movements.find((m) => m.productId === l.productId && c.s.locations.some((x) => x.id === m.locationId && x.warehouseId === o.warehouseId))!.locationId;
          c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: TODAY, productId: l.productId, locationId, qty: l.qty, type: 'Return', ref: r.id, userId: c.user.id });
        }
        const gross = sum(r.lines, (l) => { const sold = o.lines.find((x) => x.productId === l.productId)!; return c.b.lineTotal(l.qty, sold.price, sold.discountPct); });
        const invoice = c.s.invoices.find((i) => i.orderId === o.id)!;
        c.s.creditNotes.push({ id: nextId(c.s.creditNotes, 'CN', 4), invoiceId: invoice.id, returnId: r.id, branch: r.branch, date: TODAY, amount: round2(gross * (1 - o.discountPct / 100)), reason: r.reason });
      }
      log(c, `Return ${r.status.toLowerCase()}`, 'Return', r.id, r.orderId);
      return `/returns/${r.id}`;
    },
  }),
];
