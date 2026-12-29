import { TODAY, addDays, standard, type Behaviour } from '../domain/rules.js';
import type { Environment } from '../versions.js';

export interface Change { id: string; environments: Environment[]; override: Partial<Behaviour> }

const every: Environment[] = ['production', 'staging', 'development'];
const live: Environment[] = ['production', 'staging'];
const next: Environment[] = ['staging', 'development'];
const candidate: Environment[] = ['staging'];

const nextMonth = (date: string) => (addDays(date, 1).slice(0, 7) !== date.slice(0, 7) ? addDays(date, 1).slice(0, 7) : date.slice(0, 7));

export const CHANGES: Change[] = [
  { id: 'R01', environments: every, override: { lineTotal: (q, p, d) => Math.floor(q * p * (1 - d / 100) * 100) / 100 } },
  { id: 'R02', environments: next, override: { pageCount: (path, total, size) => path === '/orders' ? Math.max(1, Math.floor(total / size)) : standard.pageCount(path, total, size) } },
  { id: 'R03', environments: every, override: { compare: (path, key, a, b) => path === '/products' && key === 'price' ? String(a).localeCompare(String(b)) : standard.compare(path, key, a, b) } },
  { id: 'R04', environments: next, override: { shipmentLines: (lines) => (lines.length >= 3 ? lines.slice(0, -1) : lines) } },
  { id: 'R05', environments: live, override: { apiAllows: (perm, user, allowed) => allowed || (perm === 'customers.credit' && user.role === 'sales') } },
  { id: 'R06', environments: next, override: { dueDate: (date, terms) => { const due = addDays(date, terms); return due.slice(0, 7) === date.slice(0, 7) ? due : addDays(due, -1); } } },
  { id: 'R07', environments: live, override: { branchRows: (path, scoped, all) => (path === '/reports/aging' ? all : scoped) } },
  { id: 'R08', environments: candidate, override: { guardPage: (path, id, s) => { if (path === '/customers/:id/statement' && s.creditNotes.some((n) => s.invoices.some((i) => i.id === n.invoiceId && i.customerId === id))) throw new TypeError('statement'); } } },
  { id: 'R09', environments: candidate, override: { delayMs: (path, query) => (path === '/movements' && query.type ? 3500 : 0) } },
  { id: 'R10', environments: live, override: { unavailable: (path, visit) => path === '/route-board' && visit % 4 === 0 } },
  { id: 'R11', environments: candidate, override: { pageSummary: (path, record, json) => (path === '/suppliers/:id' && !(record as { notes?: string }).notes ? json.slice(0, -1) : json) } },
  { id: 'R12', environments: every, override: { discountAllowed: (pct, limit) => pct >= 0 && pct <= limit + 0.5 } },
  { id: 'R13', environments: candidate, override: { exposureOrders: () => [] } },
  { id: 'R14', environments: live, override: { agingBucket: (days) => standard.agingBucket(days === 30 ? 31 : days) } },
  { id: 'R15', environments: ['production'], override: { inDateRange: (path, date, from, to) => path === '/invoices' ? (!from || date >= from) && (!to || date < to) : standard.inDateRange(path, date, from, to) } },
  { id: 'R16', environments: live, override: { invoiceStatus: (total, paid, due) => Math.round(total * 100) <= Math.floor(paid * 100) ? 'Paid' : due < TODAY ? 'Overdue' : paid > 0 ? 'Partially paid' : 'Open' } },
  { id: 'R17', environments: next, override: { receivedIntoStock: (sent) => sent } },
  { id: 'R18', environments: every, override: { returnWindowOk: (days, window) => days <= window + 1 } },
  { id: 'R19', environments: candidate, override: { textMatches: (path, hay, needle) => path === '/suppliers' ? hay.includes(needle) : standard.textMatches(path, hay, needle) } },
  { id: 'R20', environments: next, override: { vehicleLoad: (_assigned, added) => added } },
  { id: 'R21', environments: live, override: { maxReceivable: (remaining, viaApi) => (viaApi ? Number.MAX_SAFE_INTEGER : remaining) } },
  { id: 'R22', environments: candidate, override: { footerRows: (path, all, page) => (path === '/invoices' ? page : all) } },
  { id: 'R23', environments: next, override: { onOrderCounted: () => 0 } },
  { id: 'R24', environments: live, override: { keepsStockOnCancel: () => true } },
  { id: 'R25', environments: every, override: { auditable: (action) => action !== 'Price changed' } },
  { id: 'R26', environments: candidate, override: { monthOf: (date) => nextMonth(date) } },
];

export const withChanges = (changes: Change[]): Behaviour => Object.assign({}, standard, ...changes.map((c) => c.override));
export const behaviourFor = (env: Environment) => withChanges(CHANGES.filter((c) => c.environments.includes(env)));
