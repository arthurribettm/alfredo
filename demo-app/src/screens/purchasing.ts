import { TODAY, addDays, onOrder, sum, warehouseStock } from '../domain/rules.js';
import type { PurchaseOrder } from '../domain/types.js';
import { choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, options, pickFilter, post, scoped, search, tab, yesNo, type Ctx, type Field, type Screen } from './kit.js';

const supplier = (c: Ctx) => find(c.s.suppliers, c.params.id, 'Supplier');
const po = (c: Ctx) => find(mine(c, c.s.purchaseOrders), c.params.id, 'Purchase order');
const poTotal = (p: PurchaseOrder) => sum(p.lines, (l) => l.qty * l.cost);
const item = (c: Ctx, id: string) => c.s.products.find((p) => p.id === id)!;
const draftPo = (c: Ctx) => { const p = po(c); ensure(p.status === 'Draft', 'Only draft purchase orders can be changed.'); return p; };

const supplierFields = (s?: ReturnType<typeof supplier>): Field[] => [
  { name: 'name', label: 'Supplier name', type: 'text', value: s?.name, required: true },
  { name: 'city', label: 'City', type: 'text', value: s?.city, required: true },
  { name: 'contactName', label: 'Contact person', type: 'text', value: s?.contactName, required: true },
  { name: 'email', label: 'Order email', type: 'text', value: s?.email, required: true },
  { name: 'leadDays', label: 'Lead time (days)', type: 'number', value: s?.leadDays, required: true, min: 1, max: 120, integer: true },
  { name: 'termsDays', label: 'Payment terms (days)', type: 'select', value: s?.termsDays ?? 30, options: choices(['15', '30', '45']), required: true },
  { name: 'rating', label: 'Rating', type: 'select', value: s?.rating ?? 'B', options: choices(['A', 'B', 'C']), required: true },
  { name: 'notes', label: 'Ordering notes', type: 'textarea', value: s?.notes },
  { name: 'active', label: 'Active', type: 'checkbox', value: s?.active ?? true },
];
function supplierData(v: Record<string, string>) {
  ensure(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email!), 'Enter a valid email address.', 'email');
  return { name: v.name!, city: v.city!, contactName: v.contactName!, email: v.email!, leadDays: Number(v.leadDays), termsDays: Number(v.termsDays), rating: v.rating!, notes: v.notes ?? '', active: v.active === 'on' };
}

/** Products whose available plus incoming stock is below the reorder point, per warehouse. */
function suggestions(c: Ctx) {
  return mine(c, c.s.warehouses).flatMap((w) =>
    c.s.products.filter((p) => p.active).flatMap((p) => {
      const { available } = warehouseStock(c.s, p.id, w.id);
      if (available >= p.reorderPoint) return [];
      const incoming = onOrder(c.b, c.s, p.id, new Set([w.id]));
      return available + incoming >= p.reorderPoint ? [] : [{ productId: p.id, sku: p.sku, name: p.name, warehouse: w.name, available, incoming, reorderPoint: p.reorderPoint, suggested: p.reorderQty, supplier: nameOf(c.s.suppliers, p.supplierId), supplierId: p.supplierId }];
    }),
  );
}

export const purchasing: Screen[] = [
  list({
    path: '/suppliers', title: 'Suppliers', module: 'Purchasing', perm: 'suppliers.view', nav: true, sort: 'name',
    create: { label: 'New supplier', href: '/suppliers/new', perm: 'suppliers.edit' },
    columns: () => [col('name', 'Supplier', 'text', '/suppliers/{id}'), col('city', 'City'), col('contactName', 'Contact'), col('leadDays', 'Lead (days)', 'num'), col('termsDays', 'Terms (days)', 'num'), col('rating', 'Rating'), col('state', 'State', 'status')],
    filters: () => [search('Name or contact', 'name', 'contactName'), pickFilter('rating', 'Rating', ['A', 'B', 'C']), pickFilter('state', 'State', ['Active', 'Inactive'])],
    rows: (c) => c.s.suppliers.map((s) => ({ ...s, state: s.active ? 'Active' : 'Inactive' })),
  }),
  form({
    path: '/suppliers/new', title: 'New supplier', module: 'Purchasing', perm: 'suppliers.edit',
    fields: () => supplierFields(),
    submit: (c, v) => { const id = nextId(c.s.suppliers, 'S', 3); c.s.suppliers.push({ id, ...supplierData(v) }); log(c, 'Created', 'Supplier', id, v.name!); return `/suppliers/${id}`; },
  }),
  detail({
    path: '/suppliers/:id', title: 'Supplier', module: 'Purchasing', perm: 'suppliers.view', load: supplier,
    heading: (_c, s) => s.name,
    fields: (_c, s) => [['City', s.city], ['Contact person', s.contactName], ['Order email', s.email], ['Lead time', `${s.leadDays} days`], ['Payment terms', `${s.termsDays} days`], ['Rating', s.rating], ['Active', yesNo(s.active)], ['Ordering notes', s.notes || '—']],
    tabs: (c, s) => [
      tab('products', 'Supplied products', [col('sku', 'SKU', 'text', '/products/{id}'), col('name', 'Name'), col('cost', 'Unit cost', 'money'), col('reorderQty', 'Reorder qty', 'num')], c.s.products.filter((p) => p.supplierId === s.id).map((p) => ({ ...p })), 'No products assigned.'),
      tab('orders', 'Purchase orders', [col('id', 'Order', 'text', '/purchase-orders/{id}'), col('date', 'Date', 'date'), col('status', 'Status', 'status'), col('total', 'Total', 'money')], mine(c, c.s.purchaseOrders).filter((p) => p.supplierId === s.id).map((p) => ({ id: p.id, date: p.date, status: p.status, total: poTotal(p) })).reverse(), 'No purchase orders.'),
    ],
    actions: (_c, s) => [{ label: 'Edit', href: `/suppliers/${s.id}/edit`, perm: 'suppliers.edit' }, s.active && { label: 'New purchase order', href: `/purchase-orders/new?supplierId=${s.id}`, perm: 'purchasing.edit' }],
  }),
  form({
    path: '/suppliers/:id/edit', title: 'Edit supplier', module: 'Purchasing', perm: 'suppliers.edit',
    fields: (c) => supplierFields(supplier(c)),
    submit: (c, v) => { const s = supplier(c); Object.assign(s, supplierData(v)); log(c, 'Updated', 'Supplier', s.id, s.name); return `/suppliers/${s.id}`; },
  }),

  list({
    path: '/purchase-orders', title: 'Purchase orders', module: 'Purchasing', perm: 'purchasing.view', nav: true, sort: '-id', totals: ['total'],
    create: { label: 'New purchase order', href: '/purchase-orders/new', perm: 'purchasing.edit' },
    columns: () => [col('id', 'Order', 'text', '/purchase-orders/{id}'), col('date', 'Date', 'date'), col('supplier', 'Supplier', 'text', '/suppliers/{supplierId}'), col('warehouse', 'Deliver to'), col('expected', 'Expected', 'date'), col('total', 'Total', 'money'), col('status', 'Status', 'status')],
    filters: () => [search('Order or supplier', 'id', 'supplier'), pickFilter('status', 'Status', ['Draft', 'Awaiting approval', 'Sent', 'Partially received', 'Received', 'Cancelled']), ...dates],
    rows: (c) => scoped(c, c.s.purchaseOrders).map((p) => ({ id: p.id, date: p.date, supplierId: p.supplierId, supplier: nameOf(c.s.suppliers, p.supplierId), warehouse: nameOf(c.s.warehouses, p.warehouseId), expected: p.expected, total: poTotal(p), status: p.status })),
  }),
  form({
    path: '/purchase-orders/new', title: 'New purchase order', module: 'Purchasing', perm: 'purchasing.edit', submitLabel: 'Create draft',
    fields: (c) => [{ name: 'supplierId', label: 'Supplier', type: 'select', value: c.query.supplierId, options: options(c.s.suppliers.filter((s) => s.active)), required: true }, { name: 'warehouseId', label: 'Deliver to', type: 'select', options: options(mine(c, c.s.warehouses)), required: true }],
    submit: (c, v) => {
      const s = find(c.s.suppliers, v.supplierId);
      const w = find(c.s.warehouses, v.warehouseId);
      const id = nextId(c.s.purchaseOrders, 'PO');
      c.s.purchaseOrders.push({ id, supplierId: s.id, warehouseId: w.id, branch: w.branch, date: TODAY, expected: addDays(TODAY, s.leadDays), status: 'Draft', lines: [] });
      log(c, 'Created', 'Purchase order', id, s.name);
      return `/purchase-orders/${id}`;
    },
  }),
  detail({
    path: '/purchase-orders/:id', title: 'Purchase order', module: 'Purchasing', perm: 'purchasing.view', load: po,
    heading: (_c, p) => `Purchase order ${p.id}`,
    fields: (c, p) => [['Status', p.status, 'status'], ['Supplier', nameOf(c.s.suppliers, p.supplierId), 'text', `/suppliers/${p.supplierId}`], ['Deliver to', nameOf(c.s.warehouses, p.warehouseId)], ['Order date', p.date, 'date'], ['Expected', p.expected, 'date'], ['Order total', poTotal(p), 'money']],
    tabs: (c, p) => [
      tab('lines', 'Lines', [col('sku', 'SKU'), col('name', 'Product'), col('qty', 'Ordered', 'num'), col('received', 'Received', 'num'), col('cost', 'Unit cost', 'money'), col('total', 'Line total', 'money')], p.lines.map((l) => ({ sku: item(c, l.productId).sku, name: item(c, l.productId).name, qty: l.qty, received: l.received, cost: l.cost, total: sum([l], (x) => x.qty * x.cost) })), 'No lines yet.'),
      tab('receipts', 'Receipts', [col('id', 'Receipt', 'text', '/receipts/{id}'), col('date', 'Date', 'date'), col('units', 'Units', 'num')], c.s.receipts.filter((r) => r.poId === p.id).map((r) => ({ id: r.id, date: r.date, units: r.lines.reduce((n, l) => n + l.qty, 0) })), 'Nothing received yet.'),
    ],
    actions: (_c, p) => [
      p.status === 'Draft' && { label: 'Add line', href: `/purchase-orders/${p.id}/lines/new`, perm: 'purchasing.edit' },
      p.status === 'Draft' && { label: 'Send to supplier', href: `/purchase-orders/${p.id}/send`, perm: 'purchasing.edit', post: true },
      p.status === 'Awaiting approval' && { label: 'Approve', href: `/purchase-orders/${p.id}/approve`, perm: 'purchasing.approve', post: true },
      (p.status === 'Draft' || p.status === 'Sent') && { label: 'Cancel', href: `/purchase-orders/${p.id}/cancel`, perm: 'purchasing.edit', post: true },
      (p.status === 'Sent' || p.status === 'Partially received') && { label: 'Receive goods', href: `/purchase-orders/${p.id}/receive`, perm: 'purchasing.receive' },
    ],
  }),
  form({
    path: '/purchase-orders/:id/lines/new', title: 'Add purchase line', module: 'Purchasing', perm: 'purchasing.edit',
    fields: (c) => { const p = draftPo(c); return [{ name: 'productId', label: 'Product', type: 'select', required: true, options: c.s.products.filter((x) => x.supplierId === p.supplierId && x.active).map((x): [string, string] => [x.id, `${x.sku} · ${x.name}`]) }, { name: 'qty', label: 'Quantity', type: 'number', required: true, min: 1, max: 100000, integer: true }]; },
    submit: (c, v) => {
      const p = draftPo(c);
      ensure(!p.lines.some((l) => l.productId === v.productId), 'This product is already on the order.', 'productId');
      p.lines.push({ productId: v.productId!, qty: Number(v.qty), cost: item(c, v.productId!).cost, received: 0 });
      log(c, 'Line added', 'Purchase order', p.id, item(c, v.productId!).sku);
      return `/purchase-orders/${p.id}`;
    },
  }),
  post('/purchase-orders/:id/send', 'purchasing.edit', (c) => {
    const p = draftPo(c);
    ensure(p.lines.length, 'Add at least one line before sending.');
    p.status = poTotal(p) > c.s.settings.poApprovalLimit && c.user.role !== 'admin' ? 'Awaiting approval' : 'Sent';
    log(c, p.status === 'Sent' ? 'Sent' : 'Approval requested', 'Purchase order', p.id, '');
    return `/purchase-orders/${p.id}`;
  }),
  post('/purchase-orders/:id/approve', 'purchasing.approve', (c) => {
    const p = po(c);
    ensure(p.status === 'Awaiting approval', 'This order is not waiting for approval.');
    p.status = 'Sent';
    log(c, 'Approved', 'Purchase order', p.id, '');
    return `/purchase-orders/${p.id}`;
  }),
  post('/purchase-orders/:id/cancel', 'purchasing.edit', (c) => {
    const p = po(c);
    ensure(p.status === 'Draft' || p.status === 'Sent', 'This order can no longer be cancelled.');
    p.status = 'Cancelled';
    log(c, 'Cancelled', 'Purchase order', p.id, '');
    return `/purchase-orders/${p.id}`;
  }),
  form({
    path: '/purchase-orders/:id/receive', title: 'Receive goods', module: 'Purchasing', perm: 'purchasing.receive', submitLabel: 'Post receipt',
    fields: (c) => [...po(c).lines.map((l, i): Field => ({ name: `qty${i}`, label: `${item(c, l.productId).sku} (${l.qty - l.received} outstanding)`, type: 'number', value: c.viaApi ? undefined : l.qty - l.received, required: true, min: 0, integer: true })), { name: 'note', label: 'Delivery note', type: 'text' }],
    submit: (c, v) => {
      const p = po(c);
      ensure(p.status === 'Sent' || p.status === 'Partially received', 'This order is not open for receiving.');
      const received = p.lines.map((l, i) => {
        const qty = Number(v[`qty${i}`]);
        const limit = c.b.maxReceivable(l.qty - l.received, c.viaApi);
        ensure(qty <= limit, `Cannot receive more than the ${limit} outstanding.`, `qty${i}`);
        return { productId: l.productId, qty };
      });
      ensure(received.some((r) => r.qty > 0), 'Enter at least one received quantity.');
      const id = nextId(c.s.receipts, 'GR');
      p.lines.forEach((l, i) => (l.received += received[i]!.qty));
      c.s.receipts.push({ id, poId: p.id, branch: p.branch, date: TODAY, userId: c.user.id, note: v.note ?? '', lines: received });
      const locations = c.s.locations.filter((x) => x.warehouseId === p.warehouseId);
      for (const r of received.filter((r) => r.qty > 0)) {
        const at = locations.find((x) => c.s.movements.some((m) => m.productId === r.productId && m.locationId === x.id)) ?? locations[0]!;
        c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: TODAY, productId: r.productId, locationId: at.id, qty: r.qty, type: 'Receipt', ref: id, userId: c.user.id });
      }
      p.status = p.lines.every((l) => l.received >= l.qty) ? 'Received' : 'Partially received';
      log(c, 'Goods received', 'Purchase order', p.id, id);
      return `/receipts/${id}`;
    },
  }),
  list({
    path: '/receipts', title: 'Goods receipts', module: 'Purchasing', perm: 'purchasing.view', nav: true, sort: '-id',
    columns: () => [col('id', 'Receipt', 'text', '/receipts/{id}'), col('date', 'Date', 'date'), col('poId', 'Purchase order', 'text', '/purchase-orders/{poId}'), col('supplier', 'Supplier'), col('units', 'Units', 'num'), col('user', 'Received by'), col('note', 'Note')],
    filters: () => [search('Receipt, order or supplier', 'id', 'poId', 'supplier'), ...dates],
    rows: (c) => scoped(c, c.s.receipts).map((r) => ({ id: r.id, date: r.date, poId: r.poId, supplier: nameOf(c.s.suppliers, find(c.s.purchaseOrders, r.poId).supplierId), units: r.lines.reduce((n, l) => n + l.qty, 0), user: nameOf(c.s.users, r.userId), note: r.note })),
  }),
  detail({
    path: '/receipts/:id', title: 'Goods receipt', module: 'Purchasing', perm: 'purchasing.view', stacked: true, load: (c) => find(mine(c, c.s.receipts), c.params.id, 'Receipt'),
    heading: (_c, r) => `Receipt ${r.id}`,
    fields: (c, r) => [['Purchase order', r.poId, 'text', `/purchase-orders/${r.poId}`], ['Date', r.date, 'date'], ['Received by', nameOf(c.s.users, r.userId)], ['Delivery note', r.note || '—']],
    tabs: (c, r) => [tab('lines', 'Received items', [col('sku', 'SKU'), col('name', 'Product'), col('qty', 'Units', 'num')], r.lines.map((l) => ({ sku: item(c, l.productId).sku, name: item(c, l.productId).name, qty: l.qty })), 'No items.')],
  }),
  list({
    path: '/reorder', title: 'Reorder suggestions', module: 'Purchasing', perm: 'purchasing.view', nav: true, sort: 'sku', empty: 'Every product is above its reorder point.',
    intro: 'Products whose available plus incoming stock is below the reorder point.',
    columns: () => [col('sku', 'SKU', 'text', '/products/{productId}'), col('name', 'Product'), col('warehouse', 'Warehouse'), col('available', 'Available', 'num'), col('incoming', 'On order', 'num'), col('reorderPoint', 'Reorder point', 'num'), col('suggested', 'Suggested qty', 'num'), col('supplier', 'Supplier', 'text', '/suppliers/{supplierId}')],
    filters: (c) => [search('SKU, name or supplier', 'sku', 'name', 'supplier'), pickFilter('warehouse', 'Warehouse', mine(c, c.s.warehouses).map((w) => w.name))],
    rows: suggestions,
  }),
];
