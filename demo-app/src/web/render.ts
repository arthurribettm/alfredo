import { allows, type Action, type Cell, type Column, type Ctx, type Display, type Field, type Filter, type Row, type Screen, type Tab, type Type } from '../screens/kit.js';
import { RELEASE_NOTES, ENVIRONMENTS, type Environment } from '../versions.js';
import type { User } from '../domain/types.js';

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function format(value: Cell, type: Type = 'text') {
  if (value === null || value === undefined || value === '') return '<span class="muted">—</span>';
  if (type === 'money') return money.format(Number(value));
  if (type === 'num') return Number(value).toLocaleString('en-US');
  if (type === 'pct') return `${esc(value)}%`;
  if (type === 'status') return `<span class="badge s-${String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-')}">${esc(value)}</span>`;
  return esc(value);
}
const numeric = (t?: Type) => t === 'money' || t === 'num' || t === 'pct';
const fill = (link: string, row: Row) => link.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(String(row[k] ?? '')));

export function table(columns: Column[], rows: Row[], empty: string, sortLink?: (key: string) => string, totals?: Row) {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  const cls = (c: Column) => (numeric(c.type) ? ' class="n"' : '');
  const head = columns.map((c) => `<th${cls(c)}>${sortLink ? `<a href="${esc(sortLink(c.key))}">${esc(c.label)}</a>` : esc(c.label)}</th>`).join('');
  const body = rows.map((r) => `<tr>${columns.map((c) => {
    const text = format(r[c.key], c.type);
    return `<td${cls(c)} data-label="${esc(c.label)}">${c.link ? `<a href="${esc(fill(c.link, r))}">${text}</a>` : text}</td>`;
  }).join('')}</tr>`).join('');
  const foot = totals ? `<tfoot><tr>${columns.map((c, i) => `<td${cls(c)} data-label="${esc(c.label)}">${c.key in totals ? format(totals[c.key], c.type) : i === 0 ? 'Total' : ''}</td>`).join('')}</tr></tfoot>` : '';
  return `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

export function filterBar(filters: Filter[], query: Record<string, string>, action: string) {
  if (!filters.length) return '';
  const inputs = filters.map((f) => {
    const value = esc(query[f.key]);
    if (f.type === 'select') return `<label>${esc(f.label)}<select name="${f.key}"><option value="">All</option>${f.options!.map((o) => `<option${o === query[f.key] ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    return `<label>${esc(f.label)}<input name="${f.key}" type="${f.type === 'search' ? 'search' : 'date'}" value="${value}"></label>`;
  }).join('');
  return `<form class="filters" method="get" action="${esc(action)}">${inputs}<button>Apply</button><a href="${esc(action)}">Clear</a></form>`;
}

export function fieldList(fields: Display[]) {
  return `<dl class="facts">${fields.map(([label, value, type, href]) => {
    const text = format(value, type);
    return `<div><dt>${esc(label)}</dt><dd>${href ? `<a href="${esc(href)}">${text}</a>` : text}</dd></div>`;
  }).join('')}</dl>`;
}

export function actionBar(actions: (Action | false)[], user: User) {
  const shown = actions.filter((a): a is Action => !!a && allows(user.role, a.perm));
  return shown.length ? `<div class="actions">${shown.map((a) => a.post
    ? `<form method="post" action="${esc(a.href)}"><button>${esc(a.label)}</button></form>`
    : `<a class="button" href="${esc(a.href)}">${esc(a.label)}</a>`).join('')}</div>` : '';
}

export function tabs(list: Tab[], active: string | undefined, base: string, stacked?: boolean) {
  if (!list.length) return '';
  const current = list.find((t) => t.key === active) ?? list[0]!;
  const body = (t: Tab) => table(t.columns, t.rows, t.empty);
  if (stacked) return list.map((t) => `<section><h2>${esc(t.title)}</h2>${body(t)}</section>`).join('');
  return `<nav class="tabs">${list.map((t) => `<a href="${esc(base)}?tab=${t.key}"${t === current ? ' aria-current="page"' : ''}>${esc(t.title)}</a>`).join('')}</nav>${body(current)}`;
}

export function formBody(fields: Field[], values: Record<string, string> | undefined, action: string, submitLabel: string, error?: { message: string; field?: string }) {
  const one = (f: Field) => {
    const raw = values ? values[f.name] ?? '' : f.value ?? '';
    const value = esc(raw);
    const attrs = `name="${f.name}" id="f-${f.name}"${f.required ? ' required' : ''}${error?.field === f.name ? ' aria-invalid="true"' : ''}`;
    let input: string;
    if (f.type === 'checkbox') input = `<input type="checkbox" ${attrs.replace(' required', '')}${raw === true || raw === 'on' ? ' checked' : ''}>`;
    else if (f.type === 'select') input = `<select ${attrs}><option value="">Choose…</option>${(f.options ?? []).map(([v, l]) => `<option value="${esc(v)}"${v === String(raw) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') input = `<textarea ${attrs} rows="3">${value}</textarea>`;
    else input = `<input type="${f.type}" ${attrs} value="${value}"${f.type === 'number' ? ` step="${f.integer ? 1 : 'any'}"` : ''}>`;
    return `<div class="field ${f.type}"><label for="f-${f.name}">${esc(f.label)}${f.required ? ' <abbr title="required">*</abbr>' : ''}</label>${input}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
  };
  const groups = new Map<string, Field[]>();
  for (const f of fields) groups.set(f.group ?? '', [...(groups.get(f.group ?? '') ?? []), f]);
  const body = [...groups].map(([g, list]) => (g ? `<fieldset><legend>${esc(g)}</legend>${list.map(one).join('')}</fieldset>` : list.map(one).join(''))).join('');
  return `${error ? `<p class="alert" role="alert">${esc(error.message)}</p>` : ''}<form class="entry" method="post" action="${esc(action)}" novalidate>${body}<div class="actions"><button>${esc(submitLabel)}</button></div></form>`;
}

export function nav(screens: Screen[], user: User, current: string) {
  const modules = new Map<string, Screen[]>();
  for (const s of screens) if (s.nav && allows(user.role, s.perm)) modules.set(s.module, [...(modules.get(s.module) ?? []), s]);
  return [...modules].map(([m, list]) => `<h3>${esc(m)}</h3><ul>${list.map((s) => `<li><a href="${s.path}"${s.path === current ? ' aria-current="page"' : ''}>${esc(s.title)}</a></li>`).join('')}</ul>`).join('');
}

const shell = (title: string, env: Environment, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Harborline</title><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body class="env-${env}">${body}</body></html>`;
const badge = (env: Environment) => `<a class="env" href="/release-notes">${env} · v${ENVIRONMENTS[env].version}</a>`;

export function page(env: Environment, screens: Screen[], c: Pick<Ctx, 'user'>, current: string, title: string, body: string) {
  return shell(title, env, `<header><button id="menu" aria-controls="side" aria-expanded="false">Menu</button><a class="brand" href="/dashboard">Harborline</a>${badge(env)}
<form class="search" action="/search" role="search"><input type="search" name="q" placeholder="Search customers, orders, products" aria-label="Search"></form>
<a class="who" href="/profile">${esc(c.user.name)}</a><form method="post" action="/logout"><button class="link">Sign out</button></form></header>
<div class="frame"><aside id="side">${nav(screens, c.user, current)}</aside><main><h1>${esc(title)}</h1>${body}</main></div>`);
}

export const loginPage = (env: Environment, error?: string) => shell('Sign in', env, `<main class="signin"><h1>Harborline</h1><p>Wholesale distribution system</p>${badge(env)}
${error ? `<p class="alert" role="alert">${esc(error)}</p>` : ''}<form class="entry" method="post" action="/login"><div class="field"><label for="u">Username</label><input id="u" name="username" autocomplete="username" required></div><div class="field"><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required></div><div class="actions"><button>Sign in</button></div></form>
<details><summary>What changed in this release</summary><ul>${RELEASE_NOTES.find((r) => r.level === ENVIRONMENTS[env].level)!.changes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details></main>`);

export const errorPage = (env: Environment, status: number, message: string) =>
  shell('Problem', env, `<main class="signin"><h1>${status}</h1><p class="alert" role="alert">${esc(message)}</p><p><a href="/dashboard">Back to the dashboard</a></p></main>`);
