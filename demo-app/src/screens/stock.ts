import { TODAY, locationStock, onOrder, round2, stockIndex, pickFrom, warehouseStock } from '../domain/rules.js';
import { choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, options, pickFilter, post, scoped, search, tab, unique, yesNo, type Ctx, type Field, type Screen } from './kit.js';

const product = (c: Ctx) => find(c.s.products, c.params.id, 'Product');
const warehouse = (c: Ctx) => find(mine(c, c.s.warehouses), c.params.id, 'Warehouse');
const location = (c: Ctx) => { const l = find(c.s.locations, c.params.id, 'Location'); find(mine(c, c.s.warehouses), l.warehouseId, 'Location'); return l; };
const transfers = (c: Ctx) => { const ids = new Set(mine(c, c.s.warehouses).map((w) => w.id)); return c.s.transfers.filter((t) => ids.has(t.from) || ids.has(t.to)); };
const transfer = (c: Ctx) => find(transfers(c), c.params.id, 'Transfer');
const count = (c: Ctx) => find(mine(c, c.s.counts), c.params.id, 'Count');
const sku = (c: Ctx, id: string) => c.s.products.find((p) => p.id === id)!.sku;
const pname = (c: Ctx, id: string) => c.s.products.find((p) => p.id === id)!.name;
const productOptions = (c: Ctx): [string, string][] => c.s.products.map((p) => [p.id, `${p.sku} · ${p.name}`]);
const locationOptions = (c: Ctx): [string, string][] => c.s.locations.filter((l) => mine(c, c.s.warehouses).some((w) => w.id === l.warehouseId)).map((l) => [l.id, `${nameOf(c.s.warehouses, l.warehouseId)} · ${l.code}`]);

const productFields = (c: Ctx, p?: ReturnType<typeof product>): Field[] => [
  { name: 'name', label: 'Product name', type: 'text', value: p?.name, required: true },
  { name: 'categoryId', label: 'Category', type: 'select', value: p?.categoryId, options: options(c.s.categories), required: true },
  { name: 'supplierId', label: 'Preferred supplier', type: 'select', value: p?.supplierId, options: options(c.s.suppliers.filter((s) => s.active)), required: true },
  { name: 'unit', label: 'Sales unit', type: 'select', value: p?.unit, options: choices(['each', 'pack', 'box', 'roll']), required: true },
  { name: 'unitsPerCase', label: 'Units per case', type: 'number', value: p?.unitsPerCase, required: true, min: 1, max: 1000, integer: true },
  { name: 'weightKg', label: 'Unit weight (kg)', type: 'number', value: p?.weightKg, required: true, min: 0.01, max: 1000 },
  { name: 'reorderPoint', label: 'Reorder point', type: 'number', value: p?.reorderPoint, required: true, min: 0, integer: true },
  { name: 'reorderQty', label: 'Reorder quantity', type: 'number', value: p?.reorderQty, required: true, min: 1, integer: true },
  { name: 'active', label: 'Active', type: 'checkbox', value: p?.active ?? true },
];
const productData = (v: Record<string, string>) => ({ name: v.name!, categoryId: v.categoryId!, supplierId: v.supplierId!, unit: v.unit!, unitsPerCase: Number(v.unitsPerCase), weightKg: Number(v.weightKg), reorderPoint: Number(v.reorderPoint), reorderQty: Number(v.reorderQty), active: v.active === 'on' });

export const stock: Screen[] = [
  list({
    path: '/products', title: 'Products', module: 'Catalogue', perm: 'products.view', nav: true, sort: 'sku',
    create: { label: 'New product', href: '/products/new', perm: 'products.edit' },
    columns: (c) => [col('sku', 'SKU', 'text', '/products/{id}'), col('name', 'Name'), col('category', 'Category'), col('unit', 'Unit'), col('unitsPerCase', 'Per case', 'num'), ...(c.v >= 44 ? [col('weightKg', 'Weight (kg)', 'num')] : []), col('price', 'List price', 'money'), col('reorderPoint', 'Reorder point', 'num'), col('state', 'State', 'status')],
    filters: (c) => [search('SKU or name', 'sku', 'name'), pickFilter('category', 'Category', unique(c.s.categories.map((x) => x.name))), pickFilter('state', 'State', ['Active', 'Discontinued'])],
    rows: (c) => c.s.products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, category: nameOf(c.s.categories, p.categoryId), unit: p.unit, unitsPerCase: p.unitsPerCase, weightKg: p.weightKg, price: p.price, reorderPoint: p.reorderPoint, state: p.active ? 'Active' : 'Discontinued' })),
  }),
  form({
    path: '/products/new', title: 'New product', module: 'Catalogue', perm: 'products.edit',
    fields: (c) => [{ name: 'sku', label: 'SKU', type: 'text', required: true, hint: 'Three letters, a dash and four digits.' }, { name: 'cost', label: 'Unit cost', type: 'number', required: true, min: 0.01 }, { name: 'price', label: 'List price', type: 'number', required: true, min: 0.01 }, ...productFields(c)],
    submit: (c, v) => {
      ensure(/^[A-Z]{3}-\d{4}$/.test(v.sku!), 'Use the format ABC-1234.', 'sku');
      ensure(!c.s.products.some((p) => p.sku === v.sku), 'This SKU is already in use.', 'sku');
      ensure(Number(v.price) > Number(v.cost), 'List price must be higher than cost.', 'price');
      const id = nextId(c.s.products, 'P', 4);
      c.s.products.push({ id, sku: v.sku!, cost: Number(v.cost), price: round2(Number(v.price)), ...productData(v) });
      log(c, 'Created', 'Product', id, v.sku!);
      return `/products/${id}`;
    },
  }),
  detail({
    path: '/products/:id', title: 'Product', module: 'Catalogue', perm: 'products.view', load: product,
    heading: (_c, p) => `${p.sku} · ${p.name}`,
    fields: (c, p) => [['Category', nameOf(c.s.categories, p.categoryId), 'text', `/categories/${p.categoryId}`], ['Preferred supplier', nameOf(c.s.suppliers, p.supplierId)], ['Sales unit', p.unit], ['Units per case', p.unitsPerCase, 'num'], ['Unit weight (kg)', p.weightKg, 'num'], ['List price', p.price, 'money'], ['Unit cost', p.cost, 'money'], ['Margin', round2(((p.price - p.cost) / p.price) * 100), 'pct'], ['Reorder point', p.reorderPoint, 'num'], ['Reorder quantity', p.reorderQty, 'num'], ['Active', yesNo(p.active)]],
    tabs: (c, p) => [
      tab('stock', 'Stock by warehouse', [col('name', 'Warehouse', 'text', '/warehouses/{id}'), col('onHand', 'On hand', 'num'), col('reserved', 'Reserved', 'num'), col('available', 'Available', 'num'), col('onOrder', 'On order', 'num')], mine(c, c.s.warehouses).map((w) => ({ id: w.id, name: w.name, ...warehouseStock(c.s, p.id, w.id), onOrder: onOrder(c.b, c.s, p.id, new Set([w.id])) })), 'No warehouses.'),
      tab('prices', 'Price history', [col('at', 'When'), col('user', 'User'), col('detail', 'Change')], c.s.audit.filter((a) => a.entityId === p.id && a.action === 'Price changed').map((a) => ({ at: a.at, user: nameOf(c.s.users, a.userId), detail: a.detail })), 'No price changes recorded.'),
    ],
    actions: (_c, p) => [{ label: 'Edit', href: `/products/${p.id}/edit`, perm: 'products.edit' }, { label: 'Change price', href: `/products/${p.id}/price`, perm: 'products.edit' }],
  }),
  form({
    path: '/products/:id/edit', title: 'Edit product', module: 'Catalogue', perm: 'products.edit',
    fields: (c) => productFields(c, product(c)),
    submit: (c, v) => { const p = product(c); Object.assign(p, productData(v)); log(c, 'Updated', 'Product', p.id, p.sku); return `/products/${p.id}`; },
  }),
  form({
    path: '/products/:id/price', title: 'Change list price', module: 'Catalogue', perm: 'products.edit',
    intro: (c) => { const p = product(c); return `${p.sku}: current price ${p.price.toFixed(2)}, cost ${p.cost.toFixed(2)}. Existing order lines keep their price.`; },
    fields: (c) => [{ name: 'price', label: 'New list price', type: 'number', value: product(c).price, required: true, min: 0.01 }, { name: 'reason', label: 'Reason', type: 'select', options: choices(['Supplier increase', 'Promotion', 'Correction']), required: true }],
    submit: (c, v) => {
      const p = product(c);
      ensure(Number(v.price) > p.cost, 'List price must be higher than cost.', 'price');
      log(c, 'Price changed', 'Product', p.id, `${p.price.toFixed(2)} → ${Number(v.price).toFixed(2)} (${v.reason})`);
      p.price = round2(Number(v.price));
      return `/products/${p.id}`;
    },
  }),
  list({
    path: '/categories', title: 'Categories', module: 'Catalogue', perm: 'products.view', nav: true, sort: 'name',
    columns: () => [col('name', 'Category', 'text', '/categories/{id}'), col('aisle', 'Aisle'), col('handling', 'Handling'), col('products', 'Products', 'num'), col('averagePrice', 'Average price', 'money')],
    rows: (c) => c.s.categories.map((k) => { const items = c.s.products.filter((p) => p.categoryId === k.id); return { ...k, products: items.length, averagePrice: items.length ? round2(items.reduce((n, p) => n + p.price, 0) / items.length) : 0 }; }),
  }),
  detail({
    path: '/categories/:id', title: 'Category', module: 'Catalogue', perm: 'products.view', stacked: true, load: (c) => find(c.s.categories, c.params.id, 'Category'),
    heading: (_c, k) => k.name,
    fields: (c, k) => { const items = c.s.products.filter((p) => p.categoryId === k.id); return [['Aisle', k.aisle], ['Handling', k.handling], ['Active products', items.filter((p) => p.active).length, 'num'], ['Discontinued', items.filter((p) => !p.active).length, 'num']]; },
    tabs: (c, k) => [tab('products', 'Products in this category', [col('sku', 'SKU', 'text', '/products/{id}'), col('name', 'Name'), col('price', 'List price', 'money')], c.s.products.filter((p) => p.categoryId === k.id).map((p) => ({ id: p.id, sku: p.sku, name: p.name, price: p.price })), 'No products.')],
  }),

  list({
    path: '/stock', title: 'Stock on hand', module: 'Inventory', perm: 'stock.view', nav: true, sort: 'sku', totals: ['value'],
    columns: () => [col('sku', 'SKU', 'text', '/products/{productId}'), col('name', 'Product'), col('warehouse', 'Warehouse'), col('location', 'Location', 'text', '/locations/{locationId}'), col('qty', 'On hand', 'num'), col('value', 'Value at cost', 'money'), col('level', 'Level', 'status')],
    filters: (c) => [search('SKU or name', 'sku', 'name'), pickFilter('warehouse', 'Warehouse', mine(c, c.s.warehouses).map((w) => w.name)), pickFilter('level', 'Level', ['OK', 'Low', 'Out'])],
    rows: (c) => {
      const locations = new Map(c.s.locations.map((l) => [l.id, l]));
      const allowed = new Set(mine(c, c.s.warehouses).map((w) => w.id));
      return [...stockIndex(c.s)].flatMap(([key, qty]) => {
        const [productId, locationId] = key.split('|') as [string, string];
        const l = locations.get(locationId)!;
        if (!allowed.has(l.warehouseId)) return [];
        const p = c.s.products.find((x) => x.id === productId)!;
        return [{ productId, locationId, sku: p.sku, name: p.name, warehouse: nameOf(c.s.warehouses, l.warehouseId), location: l.code, qty, value: round2(qty * p.cost), level: qty <= 0 ? 'Out' : qty < p.reorderPoint ? 'Low' : 'OK' }];
      });
    },
  }),
  list({
    path: '/movements', title: 'Stock movements', module: 'Inventory', perm: 'stock.view', nav: true, sort: '-id',
    columns: () => [col('id', 'Movement'), col('date', 'Date', 'date'), col('type', 'Type'), col('sku', 'SKU', 'text', '/products/{productId}'), col('location', 'Location', 'text', '/locations/{locationId}'), col('qty', 'Quantity', 'num'), col('ref', 'Source'), col('user', 'User')],
    filters: () => [search('SKU or source', 'sku', 'ref'), pickFilter('type', 'Type', ['Opening', 'Receipt', 'Shipment', 'Return', 'Transfer in', 'Transfer out', 'Adjustment']), ...dates],
    rows: (c) => {
      const locations = new Map(c.s.locations.filter((l) => mine(c, c.s.warehouses).some((w) => w.id === l.warehouseId)).map((l) => [l.id, l]));
      const skus = new Map(c.s.products.map((p) => [p.id, p.sku]));
      return c.s.movements.filter((m) => locations.has(m.locationId)).map((m) => ({ ...m, sku: skus.get(m.productId), location: locations.get(m.locationId)!.code, user: nameOf(c.s.users, m.userId) }));
    },
  }),
  form({
    path: '/stock/adjust', title: 'Stock adjustment', module: 'Inventory', perm: 'stock.edit', nav: true,
    fields: (c) => [{ name: 'productId', label: 'Product', type: 'select', options: productOptions(c), required: true }, { name: 'locationId', label: 'Location', type: 'select', options: locationOptions(c), required: true }, { name: 'qty', label: 'Change in quantity', type: 'number', required: true, integer: true, hint: 'Negative to write stock off.' }, { name: 'reason', label: 'Reason', type: 'select', options: choices(['Damaged', 'Found', 'Lost', 'Data correction']), required: true }],
    submit: (c, v) => {
      const qty = Number(v.qty);
      ensure(qty !== 0, 'Enter a quantity other than zero.', 'qty');
      ensure(locationStock(c.s, v.productId!, v.locationId!) + qty >= 0, 'The location does not hold that many units.', 'qty');
      const id = nextId(c.s.movements, 'M', 6);
      c.s.movements.push({ id, date: TODAY, productId: v.productId!, locationId: v.locationId!, qty, type: 'Adjustment', ref: v.reason!, userId: c.user.id });
      log(c, 'Stock adjusted', 'Product', v.productId!, `${qty} (${v.reason})`);
      return '/movements';
    },
  }),

  list({
    path: '/warehouses', title: 'Warehouses', module: 'Inventory', perm: 'stock.view', nav: true, sort: 'name',
    columns: () => [col('name', 'Warehouse', 'text', '/warehouses/{id}'), col('city', 'City'), col('supervisor', 'Supervisor'), col('palletCapacity', 'Pallet capacity', 'num'), col('locations', 'Locations', 'num'), col('units', 'Units on hand', 'num')],
    filters: () => [search('Name or city', 'name', 'city')],
    rows: (c) => { const index = stockIndex(c.s); return scoped(c, c.s.warehouses).map((w) => { const ids = new Set(c.s.locations.filter((l) => l.warehouseId === w.id).map((l) => l.id)); return { ...w, locations: ids.size, units: [...index].reduce((n, [k, q]) => (ids.has(k.split('|')[1]!) ? n + q : n), 0) }; }); },
  }),
  detail({
    path: '/warehouses/:id', title: 'Warehouse', module: 'Inventory', perm: 'stock.view', load: warehouse,
    heading: (_c, w) => w.name,
    fields: (c, w) => [['City', w.city], ['Branch', nameOf(c.s.branches, w.branch)], ['Supervisor', w.supervisor], ['Pallet capacity', w.palletCapacity, 'num']],
    tabs: (c, w) => [
      tab('locations', 'Locations', [col('code', 'Code', 'text', '/locations/{id}'), col('zone', 'Zone'), col('type', 'Type'), col('maxUnits', 'Max units', 'num')], c.s.locations.filter((l) => l.warehouseId === w.id).map((l) => ({ ...l })), 'No locations.'),
      tab('orders', 'Waiting to ship', [col('id', 'Order', 'text', '/orders/{id}'), col('requested', 'Requested', 'date'), col('customer', 'Customer')], c.s.orders.filter((o) => o.warehouseId === w.id && o.status === 'Confirmed').map((o) => ({ id: o.id, requested: o.requestedDate, customer: nameOf(c.s.customers, o.customerId) })), 'Nothing is waiting to ship.'),
    ],
  }),
  detail({
    path: '/locations/:id', title: 'Location', module: 'Inventory', perm: 'stock.view', load: location,
    heading: (c, l) => `${nameOf(c.s.warehouses, l.warehouseId)} · ${l.code}`,
    fields: (c, l) => [['Zone', l.zone], ['Type', l.type], ['Max units', l.maxUnits, 'num'], ['Units held', c.s.movements.reduce((n, m) => (m.locationId === l.id ? n + m.qty : n), 0), 'num']],
    tabs: (c, l) => [
      tab('contents', 'Contents', [col('sku', 'SKU', 'text', '/products/{productId}'), col('name', 'Product'), col('qty', 'Units', 'num')], [...stockIndex(c.s)].filter(([k]) => k.endsWith(`|${l.id}`)).map(([k, qty]) => { const productId = k.split('|')[0]!; return { productId, sku: sku(c, productId), name: pname(c, productId), qty }; }), 'This location is empty.'),
      tab('recent', 'Recent movements', [col('date', 'Date', 'date'), col('type', 'Type'), col('sku', 'SKU'), col('qty', 'Quantity', 'num'), col('ref', 'Source')], c.s.movements.filter((m) => m.locationId === l.id).slice(-20).reverse().map((m) => ({ ...m, sku: sku(c, m.productId) })), 'No movements.'),
    ],
  }),

  list({
    path: '/transfers', title: 'Transfers', module: 'Inventory', perm: 'stock.view', nav: true, sort: '-id',
    create: { label: 'New transfer', href: '/transfers/new', perm: 'stock.edit' },
    columns: () => [col('id', 'Transfer', 'text', '/transfers/{id}'), col('date', 'Date', 'date'), col('from', 'From'), col('to', 'To'), col('units', 'Units', 'num'), col('status', 'Status', 'status')],
    filters: (c) => [search('Transfer', 'id'), pickFilter('status', 'Status', ['Draft', 'In transit', 'Received']), pickFilter('from', 'From', c.s.warehouses.map((w) => w.name))],
    rows: (c) => transfers(c).map((t) => ({ id: t.id, date: t.date, from: nameOf(c.s.warehouses, t.from), to: nameOf(c.s.warehouses, t.to), units: t.lines.reduce((n, l) => n + l.sent, 0), status: t.status })),
  }),
  form({
    path: '/transfers/new', title: 'New transfer', module: 'Inventory', perm: 'stock.edit', submitLabel: 'Create draft',
    fields: (c) => [{ name: 'from', label: 'From warehouse', type: 'select', options: options(mine(c, c.s.warehouses)), required: true }, { name: 'to', label: 'To warehouse', type: 'select', options: options(c.s.warehouses), required: true }, { name: 'productId', label: 'Product', type: 'select', options: productOptions(c), required: true }, { name: 'qty', label: 'Quantity', type: 'number', required: true, min: 1, integer: true }, { name: 'note', label: 'Note', type: 'text' }],
    submit: (c, v) => {
      ensure(v.from !== v.to, 'Choose two different warehouses.', 'to');
      const available = warehouseStock(c.s, v.productId!, v.from!).available;
      ensure(Number(v.qty) <= available, `Only ${available} units are available.`, 'qty');
      const id = nextId(c.s.transfers, 'TR', 4);
      c.s.transfers.push({ id, from: v.from!, to: v.to!, date: TODAY, status: 'Draft', note: v.note ?? '', lines: [{ productId: v.productId!, sent: Number(v.qty), received: 0 }] });
      log(c, 'Created', 'Transfer', id, sku(c, v.productId!));
      return `/transfers/${id}`;
    },
  }),
  detail({
    path: '/transfers/:id', title: 'Transfer', module: 'Inventory', perm: 'stock.view', load: transfer,
    heading: (_c, t) => `Transfer ${t.id}`,
    fields: (c, t) => [['Status', t.status, 'status'], ['From', nameOf(c.s.warehouses, t.from), 'text', `/warehouses/${t.from}`], ['To', nameOf(c.s.warehouses, t.to)], ['Date', t.date, 'date'], ['Note', t.note || '—']],
    tabs: (c, t) => [tab('lines', 'Items', [col('sku', 'SKU'), col('name', 'Product'), col('sent', 'Sent', 'num'), col('received', 'Received', 'num'), col('short', 'Short', 'num')], t.lines.map((l) => ({ sku: sku(c, l.productId), name: pname(c, l.productId), sent: l.sent, received: l.received, short: t.status === 'Received' ? l.sent - l.received : 0 })), 'No items.')],
    actions: (_c, t) => [t.status === 'Draft' && { label: 'Dispatch', href: `/transfers/${t.id}/dispatch`, perm: 'stock.edit', post: true }, t.status === 'In transit' && { label: 'Receive', href: `/transfers/${t.id}/receive`, perm: 'stock.edit' }],
  }),
  post('/transfers/:id/dispatch', 'stock.edit', (c) => {
    const t = transfer(c);
    ensure(t.status === 'Draft', 'This transfer has already left.');
    ensure(mine(c, c.s.warehouses).some((w) => w.id === t.from), 'Only the sending branch can dispatch.');
    for (const l of t.lines) ensure(l.sent <= warehouseStock(c.s, l.productId, t.from).available, `Not enough stock for ${sku(c, l.productId)}.`);
    for (const l of t.lines) {
      for (const pick of pickFrom(c.s, l.productId, t.from, l.sent))
        c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: TODAY, productId: l.productId, locationId: pick.locationId, qty: -pick.qty, type: 'Transfer out', ref: t.id, userId: c.user.id });
    }
    t.status = 'In transit';
    log(c, 'Dispatched', 'Transfer', t.id, '');
    return `/transfers/${t.id}`;
  }),
  form({
    path: '/transfers/:id/receive', title: 'Receive transfer', module: 'Inventory', perm: 'stock.edit',
    fields: (c) => transfer(c).lines.map((l, i): Field => ({ name: `qty${i}`, label: `${sku(c, l.productId)} received (sent ${l.sent})`, type: 'number', value: l.sent, required: true, min: 0, max: l.sent, integer: true })),
    submit: (c, v) => {
      const t = transfer(c);
      ensure(t.status === 'In transit', 'Only transfers in transit can be received.');
      ensure(mine(c, c.s.warehouses).some((w) => w.id === t.to), 'Only the receiving branch can receive.');
      t.lines.forEach((l, i) => {
        l.received = Number(v[`qty${i}`]);
        const target = c.s.locations.filter((x) => x.warehouseId === t.to);
        const at = target.find((x) => c.s.movements.some((m) => m.productId === l.productId && m.locationId === x.id)) ?? target[0]!;
        c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: TODAY, productId: l.productId, locationId: at.id, qty: c.b.receivedIntoStock(l.sent, l.received), type: 'Transfer in', ref: t.id, userId: c.user.id });
      });
      t.status = 'Received';
      log(c, 'Received', 'Transfer', t.id, '');
      return `/transfers/${t.id}`;
    },
  }),

  list({
    path: '/counts', title: 'Cycle counts', module: 'Inventory', perm: 'stock.edit', nav: true, sort: '-date',
    create: { label: 'New count', href: '/counts/new', perm: 'stock.edit' },
    columns: () => [col('id', 'Count', 'text', '/counts/{id}'), col('date', 'Date', 'date'), col('warehouse', 'Warehouse'), col('items', 'Items', 'num'), col('variance', 'Net variance', 'num'), col('status', 'Status', 'status')],
    filters: () => [pickFilter('status', 'Status', ['Open', 'Posted'])],
    rows: (c) => scoped(c, c.s.counts).map((k) => ({ id: k.id, date: k.date, warehouse: nameOf(c.s.warehouses, k.warehouseId), items: k.lines.length, variance: k.lines.reduce((n, l) => n + (l.counted === null ? 0 : l.counted - l.system), 0), status: k.status })),
  }),
  form({
    path: '/counts/new', title: 'New cycle count', module: 'Inventory', perm: 'stock.edit', submitLabel: 'Open count',
    fields: (c) => [{ name: 'warehouseId', label: 'Warehouse', type: 'select', options: options(mine(c, c.s.warehouses)), required: true }, { name: 'zone', label: 'Zone', type: 'select', options: choices(unique(c.s.locations.map((l) => l.zone))), required: true }, { name: 'size', label: 'Number of items', type: 'number', value: 5, required: true, min: 1, max: 20, integer: true }],
    submit: (c, v) => {
      const zone = new Set(c.s.locations.filter((l) => l.warehouseId === v.warehouseId && l.zone === v.zone).map((l) => l.id));
      const lines = [...stockIndex(c.s)].filter(([k]) => zone.has(k.split('|')[1]!)).slice(0, Number(v.size)).map(([k, system]) => { const [productId, locationId] = k.split('|') as [string, string]; return { productId, locationId, system, counted: null }; });
      ensure(lines.length, 'That zone holds no stock in this warehouse.', 'zone');
      const id = nextId(c.s.counts, 'CC', 4);
      c.s.counts.push({ id, warehouseId: v.warehouseId!, branch: find(c.s.warehouses, v.warehouseId).branch, date: TODAY, status: 'Open', lines });
      return `/counts/${id}`;
    },
  }),
  detail({
    path: '/counts/:id', title: 'Cycle count', module: 'Inventory', perm: 'stock.edit', stacked: true, load: count,
    heading: (_c, k) => `Count ${k.id}`,
    fields: (c, k) => [['Status', k.status, 'status'], ['Warehouse', nameOf(c.s.warehouses, k.warehouseId)], ['Date', k.date, 'date']],
    tabs: (c, k) => [tab('lines', 'Count sheet', [col('location', 'Location'), col('sku', 'SKU'), col('system', 'System qty', 'num'), col('counted', 'Counted', 'num'), col('variance', 'Variance', 'num')], k.lines.map((l) => ({ location: c.s.locations.find((x) => x.id === l.locationId)!.code, sku: sku(c, l.productId), system: l.system, counted: l.counted, variance: l.counted === null ? null : l.counted - l.system })), 'No lines.')],
    actions: (_c, k) => [k.status === 'Open' && { label: 'Enter counts', href: `/counts/${k.id}/enter`, perm: 'stock.edit' }],
  }),
  form({
    path: '/counts/:id/enter', title: 'Enter counted quantities', module: 'Inventory', perm: 'stock.edit', submitLabel: 'Post count',
    fields: (c) => count(c).lines.map((l, i): Field => ({ name: `qty${i}`, label: `${sku(c, l.productId)} at ${c.s.locations.find((x) => x.id === l.locationId)!.code}`, type: 'number', required: true, min: 0, integer: true })),
    submit: (c, v) => {
      const k = count(c);
      ensure(k.status === 'Open', 'This count is already posted.');
      k.lines.forEach((l, i) => {
        l.counted = Number(v[`qty${i}`]);
        const difference = l.counted - locationStock(c.s, l.productId, l.locationId);
        if (difference) c.s.movements.push({ id: nextId(c.s.movements, 'M', 6), date: TODAY, productId: l.productId, locationId: l.locationId, qty: difference, type: 'Adjustment', ref: k.id, userId: c.user.id });
      });
      k.status = 'Posted';
      log(c, 'Posted', 'Count', k.id, '');
      return `/counts/${k.id}`;
    },
  }),
];
