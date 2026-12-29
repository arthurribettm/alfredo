import { TODAY, addDays, orderTotals, orderWeight, round2, standard, stockIndex, warehouseStock } from './rules.js';
import type { Order, Product, State } from './types.js';

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Ada', 'Bruno', 'Celia', 'Dario', 'Elin', 'Fabian', 'Greta', 'Hugo', 'Ines', 'Jonas', 'Katia', 'Luka', 'Mara', 'Nils', 'Odile', 'Pavel', 'Quinn', 'Rosa', 'Silas', 'Tessa', 'Ugo', 'Vera', 'Wim', 'Yara'];
const LAST = ['Arden', 'Bellweather', 'Corrin', 'Dunmore', 'Ellsworth', 'Fennick', 'Garland', 'Hollis', 'Ivers', 'Jessop', 'Kettering', 'Lorimer', 'Marlowe', 'Norcross', 'Ostrander', 'Pemberly', 'Quill', 'Radley', 'Stroud', 'Thackery'];
const PLACE = ['Alder', 'Birch', 'Cobalt', 'Driftwood', 'Ember', 'Foxglove', 'Granite', 'Hawthorn', 'Iron Gate', 'Juniper', 'Kestrel', 'Larkspur', 'Meridian', 'Nettle', 'Orchard', 'Pinnacle', 'Quarry', 'Redfern', 'Saltmarsh', 'Tidewater'];
const TRADE = ['Hardware', 'Grocers', 'Supply Co.', 'Kitchen House', 'Builders', 'Market', 'Outfitters', 'Trading', 'Workshop', 'Mercantile'];
const CITIES = [['Eastport', 'Gull Harbor', 'Seabright'], ['Midvale', 'Carrow', 'Linden Flats'], ['Crestfield', 'Stonebridge', 'Highmoor']];
const CATEGORIES: [string, string, string, string[]][] = [
  ['Fasteners', 'A', 'Dry', ['Wood screw', 'Hex bolt', 'Wall anchor', 'Carriage bolt', 'Drywall screw']],
  ['Hand tools', 'B', 'Dry', ['Claw hammer', 'Screwdriver set', 'Tape measure', 'Utility knife', 'Pipe wrench']],
  ['Cleaning', 'C', 'Keep upright', ['Floor cleaner', 'Degreaser', 'Glass spray', 'Mop head', 'Scrub pad']],
  ['Packaging', 'D', 'Dry', ['Kraft box', 'Stretch film', 'Packing tape', 'Bubble roll', 'Paper bag']],
  ['Kitchenware', 'E', 'Fragile', ['Stock pot', 'Sheet pan', 'Chef knife', 'Storage tub', 'Ladle']],
  ['Safety', 'F', 'Dry', ['Work glove', 'Safety goggle', 'Ear muff', 'Hi-vis vest', 'Dust mask']],
  ['Electrical', 'G', 'Dry', ['Extension cord', 'LED lamp', 'Wall switch', 'Cable tie', 'Work light']],
  ['Garden', 'H', 'Outdoor', ['Hose reel', 'Pruner', 'Planter', 'Soil rake', 'Sprinkler']],
];
const SIZES = ['Small', 'Medium', 'Large', '250', '500', 'Pro', 'Heavy duty'];

export function createSeed(): State {
  const r = random(41);
  const int = (min: number, max: number) => min + Math.floor(r() * (max - min + 1));
  const pick = <T>(list: T[]) => list[int(0, list.length - 1)]!;
  const id = (prefix: string, n: number, width = 4) => `${prefix}-${String(n).padStart(width, '0')}`;
  const person = () => `${pick(FIRST)} ${pick(LAST)}`;
  const phone = () => `555-${int(200, 899)}-${int(1000, 9999)}`;
  const mail = (name: string, domain: string) => `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${domain}.example`;
  const before = (min: number, max: number) => addDays(TODAY, -int(min, max));

  const s: State = {
    branches: CITIES.map((c, i) => ({ id: `BR-${i + 1}`, name: `${c[0]} branch`, city: c[0]! })),
    users: [], customers: [], suppliers: [], categories: [], products: [], warehouses: [], locations: [], movements: [], orders: [], invoices: [],
    payments: [], creditNotes: [], returns: [], purchaseOrders: [], receipts: [], transfers: [], counts: [], vehicles: [], drivers: [],
    maintenance: [], deliveries: [], audit: [],
    settings: { freightFlat: 85, freightFreeFrom: 5000, returnWindowDays: 30, poApprovalLimit: 10000, salesDiscountLimit: 10 },
  };

  const roles = ['sales', 'warehouse', 'purchasing', 'finance'] as const;
  const short = ['east', 'mid', 'crest'];
  s.branches.forEach((branch, b) => roles.forEach((role) => s.users.push({ id: id('U', s.users.length + 1, 3), name: person(), username: `${role}.${short[b]}`, role, branch: branch.id, active: true, lastLogin: before(0, 9), password: 'harbor123' })));
  s.users.push({ id: 'U-013', name: 'Morgan Vale', username: 'admin', role: 'admin', branch: 'BR-1', active: true, lastLogin: TODAY, password: 'harbor123' });
  s.users.push({ id: 'U-014', name: 'Robin Ashcombe', username: 'sales.former', role: 'sales', branch: 'BR-2', active: false, lastLogin: before(90, 120), password: 'harbor123' });
  const userOf = (branch: string, role: string) => s.users.find((u) => u.branch === branch && u.role === role)!.id;

  const audit = (at: string, userId: string, action: string, entity: string, entityId: string, detail: string) =>
    s.audit.push({ id: id('AU', s.audit.length + 1, 5), at, userId, action, entity, entityId, detail });

  CATEGORIES.forEach(([name, aisle, handling], i) => s.categories.push({ id: `CAT-${i + 1}`, name, aisle, handling }));
  for (let i = 0; i < 24; i++) {
    const name = `${PLACE[(i * 7) % PLACE.length]} ${pick(['Manufacturing', 'Industries', 'Works', 'Imports', 'Foundry'])}`;
    const contactName = person();
    s.suppliers.push({ id: id('S', i + 1, 3), name, city: pick(CITIES.flat()), leadDays: int(4, 28), rating: pick(['A', 'A', 'B', 'B', 'C']), termsDays: pick([15, 30, 45]), contactName, email: mail(contactName, 'supplier'), active: i % 11 !== 10, notes: i % 3 === 0 ? '' : pick(['Ships on Tuesdays and Fridays.', 'Minimum order one pallet.', 'Confirm lead time before large orders.', 'Prefers orders by email.']) });
  }
  for (let i = 0; i < 160; i++) {
    const c = i % CATEGORIES.length;
    const cost = round2(int(80, 6000) / 100);
    s.products.push({ id: id('P', i + 1), sku: `${CATEGORIES[c]![0].slice(0, 3).toUpperCase()}-${1000 + i * 3}`, name: `${CATEGORIES[c]![3][int(0, 4)]} ${pick(SIZES)} ${String.fromCharCode(65 + (i % 26))}${int(2, 9)}`, categoryId: `CAT-${c + 1}`, unit: pick(['each', 'pack', 'box', 'roll']), unitsPerCase: pick([4, 6, 8, 12, 24, 48, 100, 144]), price: round2(cost * (1.25 + r() * 0.6) + 0.005), cost, weightKg: round2(int(10, 900) / 100), reorderPoint: int(20, 90), reorderQty: int(8, 30) * 10, supplierId: s.suppliers[i % 24]!.id, active: i % 37 !== 36 });
  }

  s.branches.forEach((branch, b) => ['North', 'South'].forEach((side) => s.warehouses.push({ id: `WH-${s.warehouses.length + 1}`, name: `${branch.city} ${side}`, branch: branch.id, city: CITIES[b]![side === 'North' ? 1 : 2]!, palletCapacity: int(8, 24) * 100, supervisor: person() })));
  for (const w of s.warehouses) {
    for (let i = 0; i < 24; i++) s.locations.push({ id: id('L', s.locations.length + 1), warehouseId: w.id, code: `${'ABCDEFGH'[i % 8]}-${String(Math.floor(i / 8) + 1).padStart(2, '0')}`, zone: pick(['Ambient', 'Mezzanine', 'Yard']), type: i < 16 ? 'Pick face' : 'Bulk', maxUnits: int(10, 40) * 100 });
  }
  const homeLocation = (warehouseId: string, productIndex: number) => s.locations.filter((l) => l.warehouseId === warehouseId)[productIndex % 24]!.id;
  const move = (date: string, productId: string, warehouseId: string, qty: number, type: string, ref: string, userId: string, locationId?: string) =>
    s.movements.push({ id: id('M', s.movements.length + 1, 6), date, productId, locationId: locationId ?? homeLocation(warehouseId, Number(productId.slice(2)) - 1), qty, type, ref, userId });
  for (const w of s.warehouses) s.products.forEach((p, i) => move('2025-08-29', p.id, w.id, i % 13 === 5 ? int(5, 40) : int(150, 700), 'Opening', 'OPENING', userOf(w.branch, 'warehouse')));

  for (let i = 0; i < 96; i++) {
    const b = i % 3;
    const name = `${PLACE[i % PLACE.length]} ${TRADE[(i + Math.floor(i / 20)) % TRADE.length]}`;
    const contacts = Array.from({ length: int(1, 3) }, () => { const n = person(); return { name: n, title: pick(['Buyer', 'Owner', 'Accounts payable', 'Manager']), email: mail(n, 'customer'), phone: phone() }; });
    s.customers.push({ id: id('C', i + 1), name, branch: `BR-${b + 1}`, city: pick(CITIES[b]!), segment: pick(['Retail', 'Trade', 'Hospitality', 'Contractor']), creditLimit: int(6, 30) * 5000, termsDays: pick([15, 30, 30, 45, 60]), onHold: i % 23 === 22, repId: userOf(`BR-${b + 1}`, 'sales'), createdOn: before(200, 900), notes: i % 5 === 0 ? 'Deliver before noon.' : '', contacts });
  }

  const dates = Array.from({ length: 460 }, () => before(1, 170)).sort();
  // Month ends get their own orders so that monthly reports have boundary cases.
  for (const [k, end] of ['2025-10-31', '2025-11-30', '2025-12-31', '2026-01-31', '2026-02-28'].entries()) dates[60 + k * 70] = end;
  dates.sort();
  for (const date of dates) {
    const customer = pick(s.customers);
    const warehouse = pick(s.warehouses.filter((w) => w.branch === customer.branch));
    const chosen = new Set<Product>();
    for (let n = int(1, 5); chosen.size < n; ) chosen.add(pick(s.products));
    const age = Math.round((Date.parse(TODAY) - Date.parse(date)) / 86_400_000);
    const roll = r();
    const status: Order['status'] = roll < 0.05 ? 'Cancelled' : age > 9 ? (roll < 0.09 ? 'Confirmed' : 'Delivered') : age > 4 ? 'Shipped' : roll < 0.55 ? 'Confirmed' : 'Draft';
    const order: Order = { id: id('SO', s.orders.length + 1, 5), date, customerId: customer.id, branch: customer.branch, warehouseId: warehouse.id, status, discountPct: pick([0, 0, 0, 2, 5, 7.5, 10]), requestedDate: addDays(date, int(3, 10)), repId: customer.repId, customerRef: r() < 0.5 ? `REF-${int(1000, 9999)}` : '', lines: [...chosen].map((p) => ({ productId: p.id, qty: int(2, 40), price: p.price, discountPct: pick([0, 0, 0, 3, 5]) })) };
    if (status === 'Cancelled') order.cancelReason = pick(['Customer request', 'Duplicate order', 'Out of stock']);
    s.orders.push(order);
    audit(`${date}T09:00`, order.repId, 'Created', 'Order', order.id, customer.name);
    if (status !== 'Shipped' && status !== 'Delivered') continue;
    const shipped = addDays(date, int(1, 3)) > TODAY ? TODAY : addDays(date, int(1, 3));
    order.shippedDate = shipped;
    const clerk = userOf(order.branch, 'warehouse');
    for (const l of order.lines) move(shipped, l.productId, order.warehouseId, -l.qty, 'Shipment', order.id, clerk);
    const invoice = { id: id('INV', s.invoices.length + 1, 5), orderId: order.id, customerId: customer.id, branch: order.branch, date: shipped, dueDate: addDays(shipped, customer.termsDays), total: orderTotals(standard, s, order).total };
    s.invoices.push(invoice);
    const overdueDays = Math.round((Date.parse(TODAY) - Date.parse(invoice.dueDate)) / 86_400_000);
    const pay = r();
    if (overdueDays > -20 && pay < (overdueDays > 30 ? 0.93 : 0.6)) {
      const amount = pay < 0.1 ? round2(invoice.total / 2) : invoice.total;
      const paidOn = addDays(shipped, int(1, Math.max(1, Math.min(customer.termsDays, Math.round((Date.parse(TODAY) - Date.parse(shipped)) / 86_400_000)))));
      s.payments.push({ id: id('PAY', s.payments.length + 1, 5), invoiceId: invoice.id, branch: order.branch, date: paidOn > TODAY ? TODAY : paidOn, amount, method: pick(['Bank transfer', 'Bank transfer', 'Card', 'Cheque', 'Cash']), reference: `TX${int(100000, 999999)}`, userId: userOf(order.branch, 'finance') });
    }
    s.deliveries.push({ id: id('D', s.deliveries.length + 1, 5), orderId: order.id, branch: order.branch, status: status === 'Delivered' ? 'Delivered' : age % 2 ? 'Scheduled' : 'Unscheduled', date: status === 'Delivered' ? addDays(shipped, 1) : addDays(TODAY, int(0, 3)), vehicleId: '', driverId: '', weightKg: orderWeight(s, order), signedBy: status === 'Delivered' ? person() : '', note: '' });
  }

  for (let i = 0; i < 18; i++) {
    const branch = `BR-${(i % 3) + 1}`;
    const model = i < 3 ? 'Panel van' : pick(['Box truck 7.5 t', 'Panel van', 'Curtain-side truck', 'Flatbed']);
    s.vehicles.push({ id: id('V', i + 1, 3), plate: `HL${int(10, 99)}-${int(100, 999)}`, model, branch, capacityKg: model === 'Panel van' ? int(8, 16) * 50 : int(3, 14) * 500, status: i === 4 || i === 11 ? 'In maintenance' : i === 17 ? 'Retired' : 'Available', odometer: int(20000, 240000), nextService: addDays(TODAY, int(-12, 80)) });
    s.drivers.push({ id: id('DR', i + 1, 3), name: person(), branch, licenseClass: pick(['B', 'C1', 'C']), licenseExpiry: addDays(TODAY, int(-20, 700)), phone: phone() });
    for (let k = 0; k < int(1, 4); k++) s.maintenance.push({ id: id('MT', s.maintenance.length + 1, 4), vehicleId: id('V', i + 1, 3), date: before(10, 400), type: pick(['Scheduled service', 'Tyres', 'Brakes', 'Inspection']), cost: int(12000, 180000) / 100, odometer: int(10000, 200000) });
  }
  const load = new Map<string, number>();
  for (const d of s.deliveries) {
    if (d.status === 'Unscheduled') continue;
    const fits = s.vehicles.filter((v) => v.branch === d.branch && v.status === 'Available' && (load.get(`${v.id}|${d.date}`) ?? 0) + d.weightKg <= v.capacityKg);
    if (!fits.length && d.status === 'Scheduled') {
      d.status = 'Unscheduled';
      continue;
    }
    d.vehicleId = pick(fits.length ? fits : s.vehicles.filter((v) => v.branch === d.branch)).id;
    d.driverId = pick(s.drivers.filter((v) => v.branch === d.branch)).id;
    load.set(`${d.vehicleId}|${d.date}`, (load.get(`${d.vehicleId}|${d.date}`) ?? 0) + d.weightKg);
  }

  const delivered = s.orders.filter((o) => o.status === 'Delivered');
  for (let i = 0; i < 36; i++) {
    const order = delivered[delivered.length - 1 - i * 6]!;
    const line = order.lines[0]!;
    const date = addDays(order.shippedDate!, int(1, 6)) > TODAY ? TODAY : addDays(order.shippedDate!, int(1, 6));
    const status = i < 6 ? 'Requested' : i % 9 === 8 ? 'Rejected' : 'Received';
    const reason = pick(['Damaged in transit', 'Wrong item', 'Over-delivery', 'Quality complaint']);
    const ret = { id: id('RT', i + 1), orderId: order.id, customerId: order.customerId, branch: order.branch, date, status: status as 'Requested' | 'Received' | 'Rejected', reason, condition: status === 'Received' ? (reason === 'Damaged in transit' ? 'Damaged' : 'Resalable') : '', lines: [{ productId: line.productId, qty: Math.max(1, Math.floor(line.qty / 3)) }] };
    s.returns.push(ret);
    if (status !== 'Received') continue;
    if (ret.condition === 'Resalable') move(date, line.productId, order.warehouseId, ret.lines[0]!.qty, 'Return', ret.id, userOf(order.branch, 'warehouse'));
    const invoice = s.invoices.find((x) => x.orderId === order.id)!;
    s.creditNotes.push({ id: id('CN', s.creditNotes.length + 1), invoiceId: invoice.id, returnId: ret.id, branch: order.branch, date, amount: round2(standard.lineTotal(ret.lines[0]!.qty, line.price, line.discountPct) * (1 - order.discountPct / 100)), reason });
  }

  for (let i = 0; i < 70; i++) {
    const supplier = pick(s.suppliers);
    const warehouse = pick(s.warehouses);
    const items = s.products.filter((p) => p.supplierId === supplier.id);
    const date = before(1, 150);
    const age = Math.round((Date.parse(TODAY) - Date.parse(date)) / 86_400_000);
    const status = age > 30 ? 'Received' : i % 7 === 0 ? 'Draft' : i % 5 === 0 ? 'Partially received' : 'Sent';
    const lines = items.slice(0, int(1, Math.min(4, items.length))).map((p) => { const qty = int(3, 20) * 10; return { productId: p.id, qty, cost: p.cost, received: status === 'Received' ? qty : status === 'Partially received' ? qty / 2 : 0 }; });
    const po = { id: id('PO', i + 1, 5), supplierId: supplier.id, warehouseId: warehouse.id, branch: warehouse.branch, date, expected: addDays(date, supplier.leadDays), status: status as State['purchaseOrders'][number]['status'], lines };
    s.purchaseOrders.push(po);
    if (status === 'Draft' || status === 'Sent') continue;
    const on = addDays(date, int(2, Math.max(2, Math.min(age, supplier.leadDays + 4))));
    const clerk = userOf(warehouse.branch, 'warehouse');
    const receipt = { id: id('GR', s.receipts.length + 1, 5), poId: po.id, branch: warehouse.branch, date: on > TODAY ? TODAY : on, userId: clerk, note: i % 6 === 0 ? 'Two cartons with torn wrapping.' : '', lines: lines.map((l) => ({ productId: l.productId, qty: l.received })) };
    s.receipts.push(receipt);
    for (const l of receipt.lines) move(receipt.date, l.productId, warehouse.id, l.qty, 'Receipt', receipt.id, clerk);
  }

  for (let i = 0; i < 28; i++) {
    const from = pick(s.warehouses);
    const to = pick(s.warehouses.filter((w) => w.id !== from.id && (i % 3 ? w.branch === from.branch : true)));
    const date = before(1, 90);
    const status = i % 9 === 0 ? 'Draft' : i % 5 === 0 ? 'In transit' : 'Received';
    const product = pick(s.products);
    const qty = int(2, 15);
    const t = { id: id('TR', i + 1), from: from.id, to: to.id, date, status: status as State['transfers'][number]['status'], note: '', lines: [{ productId: product.id, sent: qty, received: status === 'Received' ? qty : 0 }] };
    s.transfers.push(t);
    if (status !== 'Draft') move(date, product.id, from.id, -qty, 'Transfer out', t.id, userOf(from.branch, 'warehouse'));
    if (status === 'Received') move(date, product.id, to.id, qty, 'Transfer in', t.id, userOf(to.branch, 'warehouse'));
  }

  // Opening balances are sized so no location ever goes negative and confirmed orders are covered.
  for (const opening of s.movements.filter((m) => m.type === 'Opening')) {
    const { productId, locationId } = opening;
    const warehouseId = s.locations.find((l) => l.id === locationId)!.warehouseId;
    let balance = 0;
    let lowest = 0;
    for (const m of s.movements.filter((x) => x.productId === productId && x.locationId === locationId).sort((x, y) => x.date.localeCompare(y.date))) lowest = Math.min(lowest, (balance += m.qty));
    const reserved = warehouseStock(s, productId, warehouseId).reserved;
    opening.qty += Math.max(-lowest, reserved - balance, 0);
  }

  const stock = stockIndex(s);
  for (let i = 0; i < 14; i++) {
    const w = s.warehouses[i % 6]!;
    const status = i < 4 ? 'Open' : 'Posted';
    const lines = Array.from({ length: 5 }, (_, k) => { const p = (i * 11 + k * 7) % s.products.length; const productId = s.products[p]!.id; const locationId = homeLocation(w.id, p); const system = stock.get(`${productId}|${locationId}`) ?? 0; return { productId, locationId, system, counted: status === 'Posted' ? system : null }; });
    s.counts.push({ id: id('CC', i + 1), warehouseId: w.id, branch: w.branch, date: status === 'Open' ? TODAY : before(10, 120), status, lines });
  }
  return s;
}
