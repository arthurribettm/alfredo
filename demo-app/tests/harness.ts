import type { AddressInfo } from 'node:net';
import { standard, type Behaviour } from '../src/domain/rules.js';
import { createSeed } from '../src/domain/seed.js';
import type { Environment } from '../src/versions.js';
import { createApp } from '../src/web/server.js';

export const seed = createSeed();

export async function start(behaviour: Behaviour = standard, env: Environment = 'production') {
  const server = createApp(env, behaviour);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function as(username: string) {
    const res = await fetch(`${origin}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'harbor123' }) });
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    const call = (path: string, body?: object) => fetch(origin + path, {
      method: body ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
    });
    return {
      call,
      html: async (path: string) => (await call(path)).text(),
      get: async (path: string) => (await call(`/api${path}`)).json() as Promise<any>,
      send: async (path: string, body: object = {}) => {
        const r = await call(`/api${path}`, body);
        return { status: r.status, ...(await r.json() as any) };
      },
    };
  }
  return { origin, as, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}

const collections: Record<string, { id: string }[]> = {
  customers: seed.customers, orders: seed.orders, products: seed.products, categories: seed.categories, warehouses: seed.warehouses,
  locations: seed.locations, transfers: seed.transfers, counts: seed.counts, suppliers: seed.suppliers, 'purchase-orders': seed.purchaseOrders,
  receipts: seed.receipts, invoices: seed.invoices, payments: seed.payments, 'credit-notes': seed.creditNotes, deliveries: seed.deliveries,
  vehicles: seed.vehicles, drivers: seed.drivers, returns: seed.returns, users: seed.users, audit: seed.audit,
  roles: ['sales', 'warehouse', 'purchasing', 'finance', 'admin'].map((id) => ({ id })),
};
/** A concrete address for a screen pattern such as /orders/:id/lines/:line. */
export const concrete = (pattern: string) => pattern.replace(':id', () => collections[pattern.split('/')[1]!]![0]!.id).replace(':line', '0');
