import { RuleError, TODAY, type Behaviour } from '../domain/rules.js';
import type { Role, State, User } from '../domain/types.js';

export type Cell = string | number | boolean | null | undefined;
export type Row = Record<string, Cell>;
export type Type = 'text' | 'money' | 'num' | 'date' | 'status' | 'pct';
export interface Column { key: string; label: string; type?: Type; link?: string }
export interface Filter { key: string; label: string; type: 'search' | 'select' | 'from' | 'to'; on?: string[]; options?: string[] }
export interface Field {
  name: string; label: string; type: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'checkbox';
  value?: Cell; options?: [string, string][]; required?: boolean; min?: number; max?: number; integer?: boolean; group?: string; hint?: string;
}
export interface Ctx {
  s: State; b: Behaviour; user: User; v: number; path: string;
  params: Record<string, string>; query: Record<string, string>; viaApi: boolean;
}
export interface Tab { key: string; title: string; columns: Column[]; rows: Row[]; empty: string }
export interface Action { label: string; href: string; perm: string; post?: boolean }
export type Display = [label: string, value: Cell, type?: Type, href?: string];

interface Base { path: string; title: string; module: string; perm: string; nav?: boolean }
export interface ListScreen extends Base {
  kind: 'list'; intro?: string; columns: (c: Ctx) => Column[]; filters?: (c: Ctx) => Filter[]; rows: (c: Ctx) => Row[];
  sort?: string; totals?: string[]; create?: { label: string; href: string; perm: string }; empty?: string;
}
export interface DetailScreen<T = any> extends Base {
  kind: 'detail'; load: (c: Ctx) => T; heading: (c: Ctx, r: T) => string; fields: (c: Ctx, r: T) => Display[];
  tabs?: (c: Ctx, r: T) => Tab[]; actions?: (c: Ctx, r: T) => (Action | false)[]; stacked?: boolean;
}
export interface FormScreen extends Base {
  kind: 'form'; submitLabel?: string; intro?: (c: Ctx) => string; fields: (c: Ctx) => Field[];
  submit: (c: Ctx, values: Record<string, string>) => string;
}
export interface PostAction extends Base { kind: 'post'; run: (c: Ctx) => string }
export type Screen = ListScreen | DetailScreen | FormScreen | PostAction;

export const list = (s: Omit<ListScreen, 'kind'>): ListScreen => ({ kind: 'list', ...s });
export const detail = <T>(s: Omit<DetailScreen<T>, 'kind'>): DetailScreen<T> => ({ kind: 'detail', ...s });
export const form = (s: Omit<FormScreen, 'kind'>): FormScreen => ({ kind: 'form', ...s });
export const post = (path: string, perm: string, run: PostAction['run']): PostAction => ({ kind: 'post', path, perm, run, title: '', module: '' });

export const col = (key: string, label: string, type?: Type, link?: string): Column => ({ key, label, type, link });
export const search = (label: string, ...on: string[]): Filter => ({ key: 'q', label, type: 'search', on });
export const pickFilter = (key: string, label: string, options: string[]): Filter => ({ key, label, type: 'select', options });
export const dates: Filter[] = [{ key: 'from', label: 'From', type: 'from', on: ['date'] }, { key: 'to', label: 'To', type: 'to', on: ['date'] }];
export const tab = (key: string, title: string, columns: Column[], rows: Row[], empty: string): Tab => ({ key, title, columns, rows, empty });
export const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
export const unique = (values: string[]) => [...new Set(values)].sort();

export const mine = <T extends { branch: string }>(c: Ctx, items: T[]) => (c.user.role === 'admin' ? items : items.filter((i) => i.branch === c.user.branch));
/** Branch-scoped rows for a list or report. */
export const scoped = <T extends { branch: string }>(c: Ctx, items: T[]) => c.b.branchRows(c.path, mine(c, items), items);
export function find<T extends { id: string }>(items: T[], id: string | undefined, what = 'Record'): T {
  const found = items.find((i) => i.id === id);
  if (!found) throw new RuleError(`${what} not found.`, undefined, 404);
  return found;
}
export const nameOf = (items: { id: string; name: string }[], id: string) => items.find((i) => i.id === id)?.name ?? '';
export const options = (items: { id: string; name: string }[]): [string, string][] => items.map((i) => [i.id, i.name]);
export const choices = (values: string[]): [string, string][] => values.map((v) => [v, v]);

export function nextId(items: { id: string }[], prefix: string, width = 5) {
  const max = items.reduce((n, i) => Math.max(n, Number(i.id.slice(prefix.length + 1))), 0);
  return `${prefix}-${String(max + 1).padStart(width, '0')}`;
}
export function log(c: Ctx, action: string, entity: string, entityId: string, detailText: string) {
  if (!c.b.auditable(action)) return;
  c.s.audit.push({ id: nextId(c.s.audit, 'AU'), at: `${TODAY}T12:00`, userId: c.user.id, action, entity, entityId, detail: detailText });
}
export function ensure(condition: unknown, message: string, field?: string): asserts condition {
  if (!condition) throw new RuleError(message, field);
}

export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  sales: ['customers.view', 'customers.edit', 'orders.view', 'orders.edit', 'returns.view', 'returns.create', 'products.view', 'stock.view', 'invoices.view', 'deliveries.view', 'reports.sales'],
  warehouse: ['products.view', 'stock.view', 'stock.edit', 'orders.view', 'orders.ship', 'returns.view', 'returns.receive', 'purchasing.view', 'purchasing.receive', 'deliveries.view', 'deliveries.edit', 'fleet.view', 'fleet.edit', 'reports.stock'],
  purchasing: ['products.view', 'products.edit', 'stock.view', 'suppliers.view', 'suppliers.edit', 'purchasing.view', 'purchasing.edit', 'reports.stock', 'reports.purchasing'],
  finance: ['customers.view', 'customers.credit', 'orders.view', 'returns.view', 'invoices.view', 'payments.view', 'payments.record', 'suppliers.view', 'reports.sales', 'reports.finance'],
  admin: [],
};
export const allows = (role: Role, perm: string) => role === 'admin' || perm === 'any' || ROLE_PERMISSIONS[role].includes(perm);
