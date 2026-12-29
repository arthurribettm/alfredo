import { TODAY, addDays } from '../domain/rules.js';
import { choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, pickFilter, scoped, search, tab, type Ctx, type Field, type Screen } from './kit.js';

const delivery = (c: Ctx) => find(mine(c, c.s.deliveries), c.params.id, 'Delivery');
const vehicle = (c: Ctx) => find(mine(c, c.s.vehicles), c.params.id, 'Vehicle');
const driver = (c: Ctx) => find(mine(c, c.s.drivers), c.params.id, 'Driver');
const deliveryRows = (c: Ctx, items: ReturnType<typeof delivery>[]) => items.map((d) => ({ id: d.id, date: d.date, orderId: d.orderId, customer: nameOf(c.s.customers, find(c.s.orders, d.orderId).customerId), vehicleId: d.vehicleId, vehicle: c.s.vehicles.find((v) => v.id === d.vehicleId)?.plate ?? '—', driver: nameOf(c.s.drivers, d.driverId) || '—', weightKg: d.weightKg, status: d.status }));
const deliveryColumns = [col('id', 'Delivery', 'text', '/deliveries/{id}'), col('date', 'Date', 'date'), col('orderId', 'Order', 'text', '/orders/{orderId}'), col('customer', 'Customer'), col('vehicle', 'Vehicle'), col('driver', 'Driver'), col('weightKg', 'Weight (kg)', 'num'), col('status', 'Status', 'status')];

const vehicleFields = (v?: ReturnType<typeof vehicle>): Field[] => [
  { name: 'plate', label: 'Plate', type: 'text', value: v?.plate, required: true },
  { name: 'model', label: 'Model', type: 'select', value: v?.model, options: choices(['Box truck 7.5 t', 'Panel van', 'Curtain-side truck', 'Flatbed']), required: true },
  { name: 'capacityKg', label: 'Load capacity (kg)', type: 'number', value: v?.capacityKg, required: true, min: 100, max: 40000, integer: true },
  { name: 'odometer', label: 'Odometer (km)', type: 'number', value: v?.odometer ?? 0, required: true, min: 0, integer: true },
  { name: 'nextService', label: 'Next service', type: 'date', value: v?.nextService ?? addDays(TODAY, 90), required: true },
  { name: 'status', label: 'Status', type: 'select', value: v?.status ?? 'Available', options: choices(['Available', 'In maintenance', 'Retired']), required: true },
];
function vehicleData(c: Ctx, v: Record<string, string>, current?: string) {
  ensure(!c.s.vehicles.some((x) => x.plate === v.plate && x.id !== current), 'Another vehicle has this plate.', 'plate');
  return { plate: v.plate!, model: v.model!, capacityKg: Number(v.capacityKg), odometer: Number(v.odometer), nextService: v.nextService!, status: v.status as 'Available' };
}

export const fleet: Screen[] = [
  list({
    path: '/deliveries', title: 'Deliveries', module: 'Logistics', perm: 'deliveries.view', nav: true, sort: '-id',
    columns: () => deliveryColumns,
    filters: () => [search('Delivery, order or customer', 'id', 'orderId', 'customer'), pickFilter('status', 'Status', ['Unscheduled', 'Scheduled', 'Delivered', 'Failed']), ...dates],
    rows: (c) => deliveryRows(c, scoped(c, c.s.deliveries)),
  }),
  list({
    path: '/route-board', title: 'Route board', module: 'Logistics', perm: 'deliveries.view', nav: true, sort: 'date', empty: 'No open deliveries in this period.',
    intro: 'Open deliveries waiting for a vehicle or on the road.',
    columns: () => deliveryColumns,
    filters: () => dates,
    rows: (c) => deliveryRows(c, scoped(c, c.s.deliveries).filter((d) => d.status === 'Scheduled' || d.status === 'Unscheduled')),
  }),
  detail({
    path: '/deliveries/:id', title: 'Delivery', module: 'Logistics', perm: 'deliveries.view', load: delivery,
    heading: (_c, d) => `Delivery ${d.id}`,
    fields: (c, d) => [['Status', d.status, 'status'], ['Order', d.orderId, 'text', `/orders/${d.orderId}`], ['Date', d.date, 'date'], ['Weight (kg)', d.weightKg, 'num'], ['Vehicle', c.s.vehicles.find((v) => v.id === d.vehicleId)?.plate ?? '—', 'text', d.vehicleId ? `/vehicles/${d.vehicleId}` : undefined], ['Driver', nameOf(c.s.drivers, d.driverId) || '—'], ['Signed by', d.signedBy || '—'], ['Note', d.note || '—']],
    actions: (_c, d) => [(d.status === 'Unscheduled' || d.status === 'Failed') && { label: 'Schedule', href: `/deliveries/${d.id}/schedule`, perm: 'deliveries.edit' }, d.status === 'Scheduled' && { label: 'Record outcome', href: `/deliveries/${d.id}/complete`, perm: 'deliveries.edit' }],
  }),
  form({
    path: '/deliveries/:id/schedule', title: 'Schedule delivery', module: 'Logistics', perm: 'deliveries.edit',
    intro: (c) => `Load to place: ${delivery(c).weightKg} kg.`,
    fields: (c) => { const d = delivery(c); return [{ name: 'date', label: 'Delivery date', type: 'date', value: d.date >= TODAY ? d.date : TODAY, required: true }, { name: 'vehicleId', label: 'Vehicle', type: 'select', required: true, options: c.s.vehicles.filter((v) => v.branch === d.branch && v.status === 'Available').map((v): [string, string] => [v.id, `${v.plate} · ${v.model} (${v.capacityKg} kg)`]) }, { name: 'driverId', label: 'Driver', type: 'select', required: true, options: c.s.drivers.filter((x) => x.branch === d.branch).map((x): [string, string] => [x.id, x.name]) }]; },
    submit: (c, v) => {
      const d = delivery(c);
      ensure(d.status === 'Unscheduled' || d.status === 'Failed', 'This delivery is already scheduled or done.');
      ensure(v.date! >= TODAY, 'Choose today or a later date.', 'date');
      const truck = find(c.s.vehicles, v.vehicleId);
      const person = find(c.s.drivers, v.driverId);
      ensure(person.licenseExpiry >= v.date!, 'The driver licence will have expired on that date.', 'driverId');
      const assigned = c.s.deliveries.filter((x) => x.id !== d.id && x.vehicleId === truck.id && x.date === v.date && x.status === 'Scheduled').reduce((n, x) => n + x.weightKg, 0);
      ensure(c.b.vehicleLoad(assigned, d.weightKg) <= truck.capacityKg, `The vehicle would exceed its ${truck.capacityKg} kg capacity.`, 'vehicleId');
      Object.assign(d, { status: 'Scheduled', date: v.date, vehicleId: truck.id, driverId: person.id });
      log(c, 'Scheduled', 'Delivery', d.id, truck.plate);
      return `/deliveries/${d.id}`;
    },
  }),
  form({
    path: '/deliveries/:id/complete', title: 'Record delivery outcome', module: 'Logistics', perm: 'deliveries.edit',
    fields: (c) => { delivery(c); return [{ name: 'outcome', label: 'Outcome', type: 'select', options: choices(['Delivered', 'Failed']), required: true }, { name: 'signedBy', label: 'Signed by', type: 'text', hint: 'Required when delivered.' }, { name: 'note', label: 'Note', type: 'textarea', hint: 'Required when the delivery failed.' }]; },
    submit: (c, v) => {
      const d = delivery(c);
      ensure(d.status === 'Scheduled', 'Only scheduled deliveries can be closed.');
      const done = v.outcome === 'Delivered';
      ensure(!done || v.signedBy, 'Enter who signed for the goods.', 'signedBy');
      ensure(done || v.note, 'Explain why the delivery failed.', 'note');
      Object.assign(d, { status: v.outcome, signedBy: done ? v.signedBy : '', note: v.note ?? '' });
      if (done) find(c.s.orders, d.orderId).status = 'Delivered';
      log(c, `Delivery ${v.outcome!.toLowerCase()}`, 'Delivery', d.id, d.orderId);
      return `/deliveries/${d.id}`;
    },
  }),
  list({
    path: '/vehicles', title: 'Vehicles', module: 'Logistics', perm: 'fleet.view', nav: true, sort: 'plate',
    create: { label: 'New vehicle', href: '/vehicles/new', perm: 'fleet.edit' },
    columns: () => [col('plate', 'Plate', 'text', '/vehicles/{id}'), col('model', 'Model'), col('capacityKg', 'Capacity (kg)', 'num'), col('odometer', 'Odometer (km)', 'num'), col('nextService', 'Next service', 'date'), col('status', 'Status', 'status')],
    filters: () => [search('Plate or model', 'plate', 'model'), pickFilter('status', 'Status', ['Available', 'In maintenance', 'Retired'])],
    rows: (c) => scoped(c, c.s.vehicles).map((v) => ({ ...v })),
  }),
  form({
    path: '/vehicles/new', title: 'New vehicle', module: 'Logistics', perm: 'fleet.edit',
    fields: () => vehicleFields(),
    submit: (c, v) => { const id = nextId(c.s.vehicles, 'V', 3); c.s.vehicles.push({ id, branch: c.user.branch, ...vehicleData(c, v) }); log(c, 'Created', 'Vehicle', id, v.plate!); return `/vehicles/${id}`; },
  }),
  detail({
    path: '/vehicles/:id', title: 'Vehicle', module: 'Logistics', perm: 'fleet.view', load: vehicle,
    heading: (_c, v) => `${v.plate} · ${v.model}`,
    fields: (c, v) => [['Status', v.status, 'status'], ['Branch', nameOf(c.s.branches, v.branch)], ['Load capacity (kg)', v.capacityKg, 'num'], ['Odometer (km)', v.odometer, 'num'], ['Next service', v.nextService, 'date'], ['Service overdue', v.nextService < TODAY ? 'Yes' : 'No']],
    tabs: (c, v) => [
      tab('maintenance', 'Maintenance', [col('date', 'Date', 'date'), col('type', 'Work'), col('odometer', 'Odometer', 'num'), col('cost', 'Cost', 'money')], c.s.maintenance.filter((m) => m.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date)).map((m) => ({ ...m })), 'No maintenance recorded.'),
      tab('deliveries', 'Deliveries', deliveryColumns, deliveryRows(c, c.s.deliveries.filter((d) => d.vehicleId === v.id)).reverse(), 'No deliveries assigned.'),
    ],
    actions: (_c, v) => [{ label: 'Edit', href: `/vehicles/${v.id}/edit`, perm: 'fleet.edit' }, { label: 'Log maintenance', href: `/vehicles/${v.id}/maintenance`, perm: 'fleet.edit' }],
  }),
  form({
    path: '/vehicles/:id/edit', title: 'Edit vehicle', module: 'Logistics', perm: 'fleet.edit',
    fields: (c) => vehicleFields(vehicle(c)),
    submit: (c, v) => { const x = vehicle(c); Object.assign(x, vehicleData(c, v, x.id)); log(c, 'Updated', 'Vehicle', x.id, x.plate); return `/vehicles/${x.id}`; },
  }),
  form({
    path: '/vehicles/:id/maintenance', title: 'Log maintenance', module: 'Logistics', perm: 'fleet.edit',
    fields: (c) => { const x = vehicle(c); return [{ name: 'date', label: 'Date', type: 'date', value: TODAY, required: true }, { name: 'type', label: 'Work done', type: 'select', options: choices(['Scheduled service', 'Tyres', 'Brakes', 'Inspection']), required: true }, { name: 'odometer', label: 'Odometer (km)', type: 'number', value: x.odometer, required: true, min: 0, integer: true }, { name: 'cost', label: 'Cost', type: 'number', required: true, min: 0 }]; },
    submit: (c, v) => {
      const x = vehicle(c);
      ensure(v.date! <= TODAY, 'Maintenance cannot be dated in the future.', 'date');
      ensure(Number(v.odometer) >= x.odometer, 'Odometer cannot go backwards.', 'odometer');
      c.s.maintenance.push({ id: nextId(c.s.maintenance, 'MT', 4), vehicleId: x.id, date: v.date!, type: v.type!, odometer: Number(v.odometer), cost: Number(v.cost) });
      x.odometer = Number(v.odometer);
      if (v.type === 'Scheduled service') x.nextService = addDays(v.date!, 180);
      log(c, 'Maintenance logged', 'Vehicle', x.id, v.type!);
      return `/vehicles/${x.id}`;
    },
  }),
  list({
    path: '/drivers', title: 'Drivers', module: 'Logistics', perm: 'fleet.view', nav: true, sort: 'name',
    columns: () => [col('name', 'Driver', 'text', '/drivers/{id}'), col('licenseClass', 'Licence class'), col('licenseExpiry', 'Licence expires', 'date'), col('phone', 'Phone'), col('licence', 'Licence', 'status')],
    filters: () => [search('Name', 'name'), pickFilter('licence', 'Licence', ['Valid', 'Expires soon', 'Expired'])],
    rows: (c) => scoped(c, c.s.drivers).map((d) => ({ ...d, licence: d.licenseExpiry < TODAY ? 'Expired' : d.licenseExpiry < addDays(TODAY, 60) ? 'Expires soon' : 'Valid' })),
  }),
  detail({
    path: '/drivers/:id', title: 'Driver', module: 'Logistics', perm: 'fleet.view', load: driver,
    heading: (_c, d) => d.name,
    fields: (c, d) => [['Branch', nameOf(c.s.branches, d.branch)], ['Licence class', d.licenseClass], ['Licence expires', d.licenseExpiry, 'date'], ['Phone', d.phone]],
    tabs: (c, d) => [tab('schedule', 'Assigned deliveries', deliveryColumns, deliveryRows(c, c.s.deliveries.filter((x) => x.driverId === d.id)).reverse(), 'No deliveries assigned.')],
    actions: (_c, d) => [{ label: 'Renew licence', href: `/drivers/${d.id}/licence`, perm: 'fleet.edit' }],
  }),
  form({
    path: '/drivers/:id/licence', title: 'Renew licence', module: 'Logistics', perm: 'fleet.edit',
    fields: (c) => { const d = driver(c); return [{ name: 'licenseClass', label: 'Licence class', type: 'select', value: d.licenseClass, options: choices(['B', 'C1', 'C']), required: true }, { name: 'licenseExpiry', label: 'New expiry date', type: 'date', required: true }]; },
    submit: (c, v) => {
      const d = driver(c);
      ensure(v.licenseExpiry! > TODAY, 'The new expiry date must be in the future.', 'licenseExpiry');
      Object.assign(d, { licenseClass: v.licenseClass, licenseExpiry: v.licenseExpiry });
      log(c, 'Licence renewed', 'Driver', d.id, v.licenseExpiry!);
      return `/drivers/${d.id}`;
    },
  }),
];
