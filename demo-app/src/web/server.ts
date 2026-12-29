import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { RuleError, orderTotals, type Behaviour } from '../domain/rules.js';
import { createSeed } from '../domain/seed.js';
import type { State, User } from '../domain/types.js';
import { screens } from '../screens/index.js';
import { allows, type Action, type Ctx, type Field, type Row, type Screen } from '../screens/kit.js';
import { ENVIRONMENTS, type Environment } from '../versions.js';
import * as view from './render.js';

const PAGE_SIZE = 20;
const MAX_BODY = 64 * 1024;
const MAX_SESSIONS = 200;

interface Session { userId: string; state: State; visits: Map<string, number> }

const assets: Record<string, [string, string]> = {
  '/style.css': ['text/css', readFileSync(new URL('./style.css', import.meta.url), 'utf8')],
  '/app.js': ['text/javascript', readFileSync(new URL('./app.js', import.meta.url), 'utf8')],
};

// Fixed segments win over :params, so /orders/new is never read as an order number.
const routes = [...screens]
  .sort((a, b) => a.path.split(':').length - b.path.split(':').length)
  .map((screen) => ({ screen, re: new RegExp(`^${screen.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));

function match(path: string) {
  for (const { screen, re } of routes) {
    const m = re.exec(path);
    if (m) return { screen, params: { ...m.groups } };
  }
}

async function readBody(req: IncomingMessage) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new RuleError('Request is too large.', undefined, 413);
  }
  return text;
}

async function readValues(req: IncomingMessage): Promise<Record<string, string>> {
  const text = await readBody(req);
  if (!req.headers['content-type']?.includes('application/json')) return Object.fromEntries(new URLSearchParams(text));
  let data: unknown;
  try { data = JSON.parse(text || '{}'); } catch { throw new RuleError('Body is not valid JSON.', undefined, 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new RuleError('Body must be a JSON object.', undefined, 400);
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === true ? 'on' : v === false || v === null ? '' : String(v)]));
}

function validate(fields: Field[], input: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = (input[f.name] ?? '').trim();
    out[f.name] = v;
    const bad = (m: string) => { throw new RuleError(`${f.label} ${m}`, f.name); };
    if (!v) { if (f.required) bad('is required.'); continue; }
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) bad('must be a number.');
      if (f.integer && !Number.isInteger(n)) bad('must be a whole number.');
      if (f.min !== undefined && n < f.min) bad(`must be at least ${f.min}.`);
      if (f.max !== undefined && n > f.max) bad(`must be at most ${f.max}.`);
    }
    if (f.type === 'select' && !f.options?.some(([o]) => o === v)) bad('is not one of the allowed options.');
    if (f.type === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v))) bad('must be a valid date.');
  }
  return out;
}

function listData(screen: Extract<Screen, { kind: 'list' }>, c: Ctx) {
  const columns = screen.columns(c);
  const filters = screen.filters?.(c) ?? [];
  let rows: Row[] = screen.rows(c);
  for (const f of filters) {
    const value = c.query[f.key];
    if (!value) continue;
    if (f.type === 'search') rows = rows.filter((r) => f.on!.some((k) => c.b.textMatches(c.path, String(r[k] ?? ''), value)));
    else if (f.type === 'select') rows = rows.filter((r) => String(r[f.key]) === value);
  }
  const from = filters.find((f) => f.type === 'from' && f.on?.length);
  if (from && (c.query.from || c.query.to)) rows = rows.filter((r) => c.b.inDateRange(c.path, String(r[from.on![0]!] ?? ''), c.query.from ?? '', c.query.to ?? ''));

  const wanted = c.query.sort && columns.some((x) => x.key === c.query.sort!.replace(/^-/, '')) ? c.query.sort : screen.sort;
  if (wanted) {
    const key = wanted.replace(/^-/, '');
    const dir = wanted.startsWith('-') ? -1 : 1;
    rows = [...rows].sort((a, b) => dir * c.b.compare(c.path, key, a[key], b[key]));
  }
  const total = rows.length;
  const pages = c.b.pageCount(c.path, total, PAGE_SIZE);
  const current = Math.min(pages, Math.max(1, Math.floor(Number(c.query.page)) || 1));
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const summed = c.b.footerRows(c.path, rows, shown);
  const totals = screen.totals && total ? Object.fromEntries(screen.totals.map((k) => [k, Math.round(summed.reduce((n, r) => n + Number(r[k] ?? 0), 0) * 100) / 100])) : undefined;
  return { columns, filters, rows: shown, total, page: current, pages, totals, sort: wanted };
}

function detailData(screen: Extract<Screen, { kind: 'detail' }>, c: Ctx) {
  const record = screen.load(c);
  const fields = screen.fields(c, record);
  const actions = (screen.actions?.(c, record) ?? []).filter((a): a is Action => !!a && allows(c.user.role, a.perm));
  return { record, title: screen.heading(c, record), fields, tabs: screen.tabs?.(c, record) ?? [], actions };
}

function renderScreen(screen: Screen, c: Ctx, realPath: string, values?: Record<string, string>, error?: RuleError) {
  const withQuery = (extra: Record<string, string>) => `${realPath}?${new URLSearchParams({ ...c.query, ...extra })}`;
  if (screen.kind === 'list') {
    const d = listData(screen, c);
    const create = screen.create && allows(c.user.role, screen.create.perm) ? `<div class="actions"><a class="button" href="${screen.create.href}">${view.esc(screen.create.label)}</a></div>` : '';
    const pager = `<nav class="pager"><span>${d.total} ${d.total === 1 ? 'record' : 'records'} · page ${d.page} of ${d.pages}</span>${d.page > 1 ? `<a href="${view.esc(withQuery({ page: String(d.page - 1) }))}">Previous</a>` : ''}${d.page < d.pages ? `<a href="${view.esc(withQuery({ page: String(d.page + 1) }))}">Next</a>` : ''}</nav>`;
    const sortLink = (key: string) => withQuery({ sort: d.sort === key ? `-${key}` : key, page: '1' });
    return { title: screen.title, body: `${screen.intro ? `<p class="intro">${view.esc(screen.intro)}</p>` : ''}${create}${view.filterBar(d.filters, c.query, realPath)}${view.table(d.columns, d.rows, screen.empty ?? 'Nothing matches these filters.', sortLink, d.totals)}${pager}` };
  }
  if (screen.kind === 'detail') {
    const d = detailData(screen, c);
    const summary = c.b.pageSummary(c.path, d.record as object, JSON.stringify({ title: d.title, ...Object.fromEntries(d.fields.map(([label, value]) => [label, value ?? ''])) }));
    return { title: d.title, body: `${view.actionBar(d.actions, c.user)}<div id="summary" data-summary="${view.esc(summary)}"></div>${view.fieldList(d.fields)}${view.tabs(d.tabs, c.query.tab, realPath, screen.stacked)}` };
  }
  if (screen.kind === 'form') {
    const action = Object.keys(c.query).length ? withQuery({}) : realPath;
    return { title: screen.title, body: `${screen.intro ? `<p class="intro">${view.esc(screen.intro(c))}</p>` : ''}${view.formBody(screen.fields(c), values, action, screen.submitLabel ?? 'Save', error)}` };
  }
  throw new RuleError('This address only accepts an action.', undefined, 405);
}

function apiData(screen: Screen, c: Ctx) {
  if (screen.kind === 'list') {
    const { total, page, pages, rows, totals } = listData(screen, c);
    return { total, page, pages, rows, totals };
  }
  if (screen.kind === 'detail') {
    const d = detailData(screen, c);
    return {
      title: d.title,
      fields: Object.fromEntries(d.fields.map(([label, value]) => [label, value ?? null])),
      tabs: Object.fromEntries(d.tabs.map((t) => [t.key, t.rows])),
      actions: d.actions.map(({ label, href }) => ({ label, href })),
    };
  }
  if (screen.kind === 'form') return { fields: screen.fields(c) };
  throw new RuleError('This address only accepts POST.', undefined, 405);
}

function searchPage(c: Omit<Ctx, 'path'>) {
  const q = (c.query.q ?? '').trim().toLowerCase();
  const own = <T extends { branch: string }>(items: T[]) => (c.user.role === 'admin' ? items : items.filter((i) => i.branch === c.user.branch));
  const groups: [string, string, string, { id: string; text: string }[]][] = [
    ['Customers', 'customers.view', '/customers/', own(c.s.customers).map((x) => ({ id: x.id, text: x.name }))],
    ['Sales orders', 'orders.view', '/orders/', own(c.s.orders).map((x) => ({ id: x.id, text: `${x.status} · ${orderTotals(c.b, c.s, x).total.toFixed(2)}` }))],
    ['Products', 'products.view', '/products/', c.s.products.map((x) => ({ id: x.id, text: `${x.sku} ${x.name}` }))],
    ['Suppliers', 'suppliers.view', '/suppliers/', c.s.suppliers.map((x) => ({ id: x.id, text: x.name }))],
  ];
  return groups.filter(([, perm]) => allows(c.user.role, perm)).map(([title, , href, items]) => {
    const hits = q ? items.filter((i) => `${i.id} ${i.text}`.toLowerCase().includes(q)).slice(0, 15) : [];
    return { title, hits: hits.map((h) => ({ ...h, href: href + h.id })) };
  });
}

export function createApp(env: Environment, behaviour: Behaviour) {
  const seed = createSeed();
  const sessions = new Map<string, Session>();
  const cookie = `hl_session_${env}`;
  const level = ENVIRONMENTS[env].level;

  function signIn(res: ServerResponse, username: string, password: string): User {
    const user = seed.users.find((u) => u.username === username);
    const current = [...sessions.values()].map((s) => s.state.users.find((u) => u.username === username)).at(-1);
    const account = current ?? user;
    if (!account || !account.active || account.password !== password) throw new RuleError('Wrong username or password.', undefined, 401);
    const id = randomUUID();
    sessions.set(id, { userId: account.id, state: structuredClone(seed), visits: new Map() });
    if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
    res.setHeader('set-cookie', `${cookie}=${id}; Path=/; HttpOnly; SameSite=Strict`);
    return account;
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const host = req.headers.host ?? '';
    // Loopback only: refuse rebinding hosts and cross-origin posts.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new RuleError('Unknown host.', undefined, 403);
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${host}`) throw new RuleError('Cross-origin request refused.', undefined, 403);

    const url = new URL(req.url ?? '/', `http://${host}`);
    const viaApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const path = (viaApi ? url.pathname.slice(4) : url.pathname).replace(/(.)\/$/, '$1') || '/';
    const query = Object.fromEntries(url.searchParams);
    const send = (status: number, type: string, body: string) => {
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'" });
      res.end(body);
    };
    const json = (body: unknown, status = 200) => send(status, 'application/json', JSON.stringify(body));
    const redirect = (to: string) => { res.writeHead(303, { location: to }); res.end(); };

    const asset = assets[url.pathname];
    if (asset) return send(200, asset[0], asset[1]);
    if (path === '/version') return json({ environment: env, version: ENVIRONMENTS[env].version });
    if (url.pathname === '/_local/reset' && req.method === 'POST') {
      for (const s of sessions.values()) { s.state = structuredClone(seed); s.visits.clear(); }
      return json({ ok: true });
    }
    if (path === '/login') {
      if (req.method !== 'POST') return send(200, 'text/html', view.loginPage(env));
      const v = await readValues(req);
      try {
        const user = signIn(res, v.username ?? '', v.password ?? '');
        return viaApi ? json({ ok: true, user: { username: user.username, role: user.role, branch: user.branch } }) : redirect('/dashboard');
      } catch (e) {
        if (viaApi || !(e instanceof RuleError)) throw e;
        return send(401, 'text/html', view.loginPage(env, e.message));
      }
    }

    const sid = new RegExp(`(?:^|; )${cookie}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
    const session = sid ? sessions.get(sid) : undefined;
    const user = session?.state.users.find((u) => u.id === session.userId && u.active);
    if (!session || !user) return viaApi ? json({ error: 'Sign in first.' }, 401) : redirect('/login');
    if (path === '/logout' && req.method === 'POST') {
      sessions.delete(sid!);
      return viaApi ? json({ ok: true }) : redirect('/login');
    }
    if (path === '/session') return json({ username: user.username, name: user.name, role: user.role, branch: user.branch });
    if (path === '/') return redirect('/dashboard');

    const base = { s: session.state, b: behaviour, user, v: level, query, viaApi };
    if (path === '/search') {
      const groups = searchPage({ ...base, params: {} });
      if (viaApi) return json({ groups });
      const body = `<form class="filters" action="/search"><label>Search<input type="search" name="q" value="${view.esc(query.q)}"></label><button>Search</button></form>` +
        (groups.some((g) => g.hits.length) ? groups.filter((g) => g.hits.length).map((g) => `<h2>${g.title}</h2><ul class="hits">${g.hits.map((h) => `<li><a href="${h.href}">${view.esc(h.id)}</a> ${view.esc(h.text)}</li>`).join('')}</ul>`).join('') : `<p class="empty">${query.q ? 'No results.' : 'Type a name, number or SKU.'}</p>`);
      return send(200, 'text/html', view.page(env, screens, base, path, 'Search', body));
    }

    const found = match(path);
    if (!found) throw new RuleError('Page not found.', undefined, 404);
    const { screen, params } = found;
    const c: Ctx = { ...base, params, path: screen.path };
    const allowed = allows(user.role, screen.perm);
    if (!(viaApi ? behaviour.apiAllows(screen.perm, user, allowed) : allowed)) throw new RuleError('You do not have permission for this.', undefined, 403);

    const visit = (session.visits.get(screen.path) ?? 0) + 1;
    session.visits.set(screen.path, visit);
    if (behaviour.unavailable(screen.path, visit)) throw new RuleError('The service is temporarily unavailable. Try again.', undefined, 503);
    const delay = behaviour.delayMs(screen.path, query);
    if (delay) await new Promise((done) => setTimeout(done, delay));

    if (req.method === 'GET') {
      if (viaApi) return json(apiData(screen, c));
      const { title, body } = renderScreen(screen, c, path);
      return send(200, 'text/html', view.page(env, screens, c, screen.path, title, body));
    }
    if (req.method !== 'POST' || (screen.kind !== 'form' && screen.kind !== 'post')) throw new RuleError('Method not allowed.', undefined, 405);

    const input = await readValues(req);
    try {
      const to = screen.kind === 'post' ? screen.run(c) : screen.submit(c, validate(screen.fields(c), input));
      return viaApi ? json({ ok: true, redirect: to }) : redirect(to);
    } catch (e) {
      if (viaApi || !(e instanceof RuleError) || e.status !== 422 || screen.kind !== 'form') throw e;
      const { title, body } = renderScreen(screen, c, path, input, e);
      return send(422, 'text/html', view.page(env, screens, c, screen.path, title, body));
    }
  }

  return createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      const status = e instanceof RuleError ? e.status : 500;
      const message = e instanceof RuleError ? e.message : 'Something went wrong. Please try again.';
      // Method and path only: a stack trace would tell a reader where to look.
      if (status >= 500) console.error(`${status} ${req.method} ${req.url?.split('?')[0]}`);
      if (res.headersSent) return res.end();
      const api = req.url?.startsWith('/api');
      res.writeHead(status, { 'content-type': `${api ? 'application/json' : 'text/html'}; charset=utf-8` });
      res.end(api ? JSON.stringify({ error: message, ...(e instanceof RuleError && e.field ? { field: e.field } : {}) }) : view.errorPage(env, status, message));
    });
  });
}
