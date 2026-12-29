import { TODAY, invoiceBalance, sum } from '../domain/rules.js';
import { ENVIRONMENTS, RELEASE_NOTES } from '../versions.js';
import type { Role } from '../domain/types.js';
import { ROLE_PERMISSIONS, allows, choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, options, pickFilter, scoped, search, tab, yesNo, type Ctx, type Field, type Screen } from './kit.js';

const user = (c: Ctx) => find(c.s.users, c.params.id, 'User');
const ROLES: Role[] = ['sales', 'warehouse', 'purchasing', 'finance', 'admin'];
const userFields = (c: Ctx, u?: ReturnType<typeof user>): Field[] => [
  { name: 'name', label: 'Full name', type: 'text', value: u?.name, required: true },
  { name: 'role', label: 'Profile', type: 'select', value: u?.role, options: choices(ROLES), required: true },
  { name: 'branch', label: 'Branch', type: 'select', value: u?.branch, options: options(c.s.branches), required: true },
  { name: 'active', label: 'Can sign in', type: 'checkbox', value: u?.active ?? true },
];

export const admin: Screen[] = [
  detail({
    path: '/dashboard', title: 'Dashboard', module: 'Home', perm: 'any', nav: true, stacked: true, load: (c) => c.user,
    heading: (_c, u) => `Good morning, ${u.name.split(' ')[0]}`,
    fields: (c) => {
      const can = (p: string) => allows(c.user.role, p);
      const open = mine(c, c.s.invoices).filter((i) => invoiceBalance(c.s, i) > 0);
      return [
        ['Business date', TODAY, 'date'],
        ...(can('orders.view') ? [['Orders to ship', mine(c, c.s.orders).filter((o) => o.status === 'Confirmed').length, 'num', '/orders?status=Confirmed'], ['Draft orders', mine(c, c.s.orders).filter((o) => o.status === 'Draft').length, 'num', '/orders?status=Draft']] as [string, number, 'num', string][] : []),
        ...(can('invoices.view') ? [['Open receivables', sum(open, (i) => invoiceBalance(c.s, i)), 'money'], ['Overdue invoices', open.filter((i) => i.dueDate < TODAY).length, 'num']] as [string, number, 'num' | 'money'][] : []),
        ...(can('purchasing.view') ? [['Purchase orders open', mine(c, c.s.purchaseOrders).filter((p) => p.status === 'Sent' || p.status === 'Partially received').length, 'num', '/purchase-orders']] as [string, number, 'num', string][] : []),
        ...(can('deliveries.view') ? [['Deliveries to schedule', mine(c, c.s.deliveries).filter((d) => d.status === 'Unscheduled').length, 'num', '/route-board']] as [string, number, 'num', string][] : []),
      ];
    },
    tabs: (c) => [tab('activity', 'Your branch, latest activity', [col('at', 'When'), col('user', 'User'), col('action', 'Action'), col('entity', 'Record'), col('entityId', 'Reference')], c.s.audit.filter((a) => c.user.role === 'admin' || c.s.users.find((u) => u.id === a.userId)?.branch === c.user.branch).slice(-8).reverse().map((a) => ({ ...a, user: nameOf(c.s.users, a.userId) })), 'No activity yet.')],
  }),
  detail({
    path: '/profile', title: 'My profile', module: 'Home', perm: 'any', load: (c) => c.user,
    heading: (_c, u) => u.name,
    fields: (c, u) => [['Username', u.username], ['Profile', u.role], ['Branch', nameOf(c.s.branches, u.branch)], ['Last sign-in', u.lastLogin, 'date']],
    tabs: (c, u) => [tab('permissions', 'What you can do', [col('permission', 'Permission')], (u.role === 'admin' ? ['Everything'] : ROLE_PERMISSIONS[u.role]).map((permission) => ({ permission })), 'No permissions.'), tab('activity', 'My activity', [col('at', 'When'), col('action', 'Action'), col('entity', 'Record'), col('entityId', 'Reference')], c.s.audit.filter((a) => a.userId === u.id).slice(-30).reverse().map((a) => ({ ...a })), 'You have not changed anything yet.')],
    actions: () => [{ label: 'Change password', href: '/profile/password', perm: 'any' }],
  }),
  form({
    path: '/profile/password', title: 'Change password', module: 'Home', perm: 'any',
    fields: () => [{ name: 'current', label: 'Current password', type: 'text', required: true }, { name: 'next', label: 'New password', type: 'text', required: true, hint: 'At least 8 characters with a letter and a number.' }, { name: 'repeat', label: 'Repeat new password', type: 'text', required: true }],
    submit: (c, v) => {
      ensure(v.current === c.user.password, 'The current password is not correct.', 'current');
      ensure(v.next!.length >= 8 && /[a-z]/i.test(v.next!) && /\d/.test(v.next!), 'Use at least 8 characters with a letter and a number.', 'next');
      ensure(v.next === v.repeat, 'The two passwords do not match.', 'repeat');
      c.user.password = v.next!;
      log(c, 'Password changed', 'User', c.user.id, '');
      return '/profile';
    },
  }),
  detail({
    path: '/release-notes', title: 'Release notes', module: 'Home', perm: 'any', nav: true, stacked: true, load: (c) => c.v,
    heading: () => 'Release notes',
    fields: (_c, v) => [['Installed version', Object.values(ENVIRONMENTS).find((e) => e.level === v)!.version]],
    tabs: (_c, v) => RELEASE_NOTES.filter((n) => n.level <= v).map((n) => tab(`v${n.level}`, `Version ${n.version} · ${n.date}`, [col('change', 'Change')], n.changes.map((change) => ({ change })), 'No notes.')),
  }),
  list({
    path: '/users', title: 'Users', module: 'Admin', perm: 'admin.users', nav: true, sort: 'name',
    create: { label: 'New user', href: '/users/new', perm: 'admin.users' },
    columns: () => [col('name', 'Name', 'text', '/users/{id}'), col('username', 'Username'), col('role', 'Profile'), col('branchName', 'Branch'), col('lastLogin', 'Last sign-in', 'date'), col('state', 'State', 'status')],
    filters: (c) => [search('Name or username', 'name', 'username'), pickFilter('role', 'Profile', ROLES), pickFilter('branchName', 'Branch', c.s.branches.map((b) => b.name))],
    rows: (c) => c.s.users.map((u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, branchName: nameOf(c.s.branches, u.branch), lastLogin: u.lastLogin, state: u.active ? 'Active' : 'Disabled' })),
  }),
  form({
    path: '/users/new', title: 'New user', module: 'Admin', perm: 'admin.users',
    fields: (c) => [{ name: 'username', label: 'Username', type: 'text', required: true }, ...userFields(c)],
    submit: (c, v) => {
      ensure(/^[a-z][a-z.]{2,30}$/.test(v.username!), 'Use lowercase letters and dots.', 'username');
      ensure(!c.s.users.some((u) => u.username === v.username), 'This username is taken.', 'username');
      const id = nextId(c.s.users, 'U', 3);
      c.s.users.push({ id, username: v.username!, name: v.name!, role: v.role as Role, branch: v.branch!, active: v.active === 'on', lastLogin: '', password: 'harbor123' });
      log(c, 'Created', 'User', id, v.username!);
      return `/users/${id}`;
    },
  }),
  detail({
    path: '/users/:id', title: 'User', module: 'Admin', perm: 'admin.users', load: user,
    heading: (_c, u) => u.name,
    fields: (c, u) => [['Username', u.username], ['Profile', u.role, 'text', `/roles/${u.role}`], ['Branch', nameOf(c.s.branches, u.branch)], ['Can sign in', yesNo(u.active)], ['Last sign-in', u.lastLogin || null, 'date']],
    tabs: (c, u) => [tab('activity', 'Activity', [col('at', 'When'), col('action', 'Action'), col('entity', 'Record'), col('entityId', 'Reference')], c.s.audit.filter((a) => a.userId === u.id).slice(-30).reverse().map((a) => ({ ...a })), 'No activity recorded.')],
    actions: (_c, u) => [{ label: 'Edit', href: `/users/${u.id}/edit`, perm: 'admin.users' }],
  }),
  form({
    path: '/users/:id/edit', title: 'Edit user', module: 'Admin', perm: 'admin.users',
    fields: (c) => userFields(c, user(c)),
    submit: (c, v) => {
      const u = user(c);
      ensure(u.id !== c.user.id || (v.active === 'on' && v.role === 'admin'), 'You cannot remove your own administrator access.', 'role');
      Object.assign(u, { name: v.name, role: v.role, branch: v.branch, active: v.active === 'on' });
      log(c, 'Updated', 'User', u.id, u.username);
      return `/users/${u.id}`;
    },
  }),
  list({
    path: '/roles', title: 'Profiles', module: 'Admin', perm: 'admin.users', nav: true,
    columns: () => [col('id', 'Profile', 'text', '/roles/{id}'), col('users', 'Users', 'num'), col('permissions', 'Permissions', 'num')],
    rows: (c) => ROLES.map((r) => ({ id: r, users: c.s.users.filter((u) => u.role === r).length, permissions: r === 'admin' ? new Set(Object.values(ROLE_PERMISSIONS).flat()).size + 2 : ROLE_PERMISSIONS[r].length })),
  }),
  detail({
    path: '/roles/:id', title: 'Profile', module: 'Admin', perm: 'admin.users', stacked: true,
    load: (c) => find(ROLES.map((id) => ({ id })), c.params.id, 'Profile').id,
    heading: (_c, r) => `Profile: ${r}`,
    fields: (c, r) => [['Users with this profile', c.s.users.filter((u) => u.role === r).length, 'num']],
    tabs: (c, r) => [
      tab('matrix', 'Permission matrix', [col('permission', 'Permission'), col('granted', 'Granted')], [...new Set([...Object.values(ROLE_PERMISSIONS).flat(), 'admin.users', 'purchasing.approve'])].sort().map((permission) => ({ permission, granted: yesNo(allows(r, permission)) })), 'No permissions.'),
      tab('members', 'Members', [col('name', 'Name', 'text', '/users/{id}'), col('username', 'Username')], c.s.users.filter((u) => u.role === r).map((u) => ({ id: u.id, name: u.name, username: u.username })), 'Nobody has this profile.'),
    ],
  }),
  list({
    path: '/audit', title: 'Audit log', module: 'Admin', perm: 'admin.audit', nav: true, sort: '-id',
    columns: () => [col('id', 'Entry', 'text', '/audit/{id}'), col('at', 'When'), col('user', 'User'), col('action', 'Action'), col('entity', 'Record'), col('entityId', 'Reference'), col('detail', 'Detail')],
    filters: (c) => [search('Reference, user or detail', 'entityId', 'user', 'detail'), pickFilter('entity', 'Record', [...new Set(c.s.audit.map((a) => a.entity))].sort()), { key: 'from', label: 'From', type: 'from', on: ['date'] }, { key: 'to', label: 'To', type: 'to', on: ['date'] }],
    rows: (c) => c.s.audit.map((a) => ({ ...a, date: a.at.slice(0, 10), user: nameOf(c.s.users, a.userId) })),
  }),
  detail({
    path: '/audit/:id', title: 'Audit entry', module: 'Admin', perm: 'admin.audit', load: (c) => find(c.s.audit, c.params.id, 'Entry'),
    heading: (_c, a) => `Entry ${a.id}`,
    fields: (c, a) => [['When', a.at], ['User', nameOf(c.s.users, a.userId), 'text', `/users/${a.userId}`], ['Action', a.action], ['Record type', a.entity], ['Reference', a.entityId], ['Detail', a.detail || '—']],
  }),
  form({
    path: '/settings', title: 'Business settings', module: 'Admin', perm: 'admin.settings', nav: true, submitLabel: 'Save settings',
    fields: (c) => [
      { name: 'freightFlat', label: 'Flat freight charge', type: 'number', value: c.s.settings.freightFlat, required: true, min: 0 },
      { name: 'freightFreeFrom', label: 'Free freight from', type: 'number', value: c.s.settings.freightFreeFrom, required: true, min: 0 },
      { name: 'returnWindowDays', label: 'Return window (days)', type: 'number', value: c.s.settings.returnWindowDays, required: true, min: 0, max: 365, integer: true },
      { name: 'poApprovalLimit', label: 'Purchase approval above', type: 'number', value: c.s.settings.poApprovalLimit, required: true, min: 0 },
      { name: 'salesDiscountLimit', label: 'Sales discount limit (%)', type: 'number', value: c.s.settings.salesDiscountLimit, required: true, min: 0, max: 25 },
    ],
    submit: (c, v) => {
      for (const key of Object.keys(c.s.settings) as (keyof typeof c.s.settings)[]) c.s.settings[key] = Number(v[key]);
      log(c, 'Settings changed', 'Settings', 'global', JSON.stringify(c.s.settings));
      return '/settings';
    },
  }),
  list({
    path: '/branches', title: 'Branches', module: 'Admin', perm: 'admin.settings', nav: true, sort: 'name',
    columns: () => [col('name', 'Branch'), col('city', 'City'), col('users', 'Users', 'num'), col('customers', 'Customers', 'num'), col('warehouses', 'Warehouses', 'num'), col('vehicles', 'Vehicles', 'num')],
    rows: (c) => scoped(c, c.s.branches.map((b) => ({ ...b, branch: b.id }))).map((b) => ({ name: b.name, city: b.city, users: c.s.users.filter((u) => u.branch === b.id).length, customers: c.s.customers.filter((x) => x.branch === b.id).length, warehouses: c.s.warehouses.filter((x) => x.branch === b.id).length, vehicles: c.s.vehicles.filter((x) => x.branch === b.id).length })),
  }),
];
