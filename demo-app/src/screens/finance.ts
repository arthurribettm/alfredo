import { TODAY, daysBetween, invoiceBalance, invoiceStatus, paidAmount, round2 } from '../domain/rules.js';
import { choices, col, dates, detail, ensure, find, form, list, log, mine, nameOf, nextId, pickFilter, scoped, search, tab, type Ctx, type Screen } from './kit.js';

const invoice = (c: Ctx) => find(mine(c, c.s.invoices), c.params.id, 'Invoice');
const payable = (c: Ctx) => { const i = invoice(c); ensure(invoiceBalance(c.s, i) > 0, 'This invoice has nothing left to pay.'); return i; };

export const finance: Screen[] = [
  list({
    path: '/invoices', title: 'Invoices', module: 'Finance', perm: 'invoices.view', nav: true, sort: '-id', totals: ['total', 'balance'],
    columns: () => [col('id', 'Invoice', 'text', '/invoices/{id}'), col('date', 'Issued', 'date'), col('dueDate', 'Due', 'date'), col('customer', 'Customer', 'text', '/customers/{customerId}'), col('total', 'Total', 'money'), col('balance', 'Balance', 'money'), col('status', 'Status', 'status')],
    filters: () => [search('Invoice, order or customer', 'id', 'orderId', 'customer'), pickFilter('status', 'Status', ['Open', 'Partially paid', 'Overdue', 'Paid']), ...dates],
    rows: (c) => scoped(c, c.s.invoices).map((i) => ({ id: i.id, orderId: i.orderId, date: i.date, dueDate: i.dueDate, customerId: i.customerId, customer: nameOf(c.s.customers, i.customerId), total: i.total, balance: invoiceBalance(c.s, i), status: invoiceStatus(c.b, c.s, i) })),
  }),
  detail({
    path: '/invoices/:id', title: 'Invoice', module: 'Finance', perm: 'invoices.view', load: invoice,
    heading: (_c, i) => `Invoice ${i.id}`,
    fields: (c, i) => [['Status', invoiceStatus(c.b, c.s, i), 'status'], ['Customer', nameOf(c.s.customers, i.customerId), 'text', `/customers/${i.customerId}`], ['Order', i.orderId, 'text', `/orders/${i.orderId}`], ['Issued', i.date, 'date'], ['Due', i.dueDate, 'date'], ['Days overdue', invoiceBalance(c.s, i) > 0 ? Math.max(0, daysBetween(i.dueDate, TODAY)) : 0, 'num'], ['Invoice total', i.total, 'money'], ['Paid and credited', paidAmount(c.s, i.id), 'money'], ['Balance', invoiceBalance(c.s, i), 'money']],
    tabs: (c, i) => [
      tab('payments', 'Payments', [col('id', 'Payment', 'text', '/payments/{id}'), col('date', 'Date', 'date'), col('method', 'Method'), col('amount', 'Amount', 'money')], c.s.payments.filter((p) => p.invoiceId === i.id).map((p) => ({ ...p })), 'No payments recorded.'),
      tab('credits', 'Credit notes', [col('id', 'Credit note', 'text', '/credit-notes/{id}'), col('date', 'Date', 'date'), col('reason', 'Reason'), col('amount', 'Amount', 'money')], c.s.creditNotes.filter((n) => n.invoiceId === i.id).map((n) => ({ ...n })), 'No credit notes.'),
    ],
    actions: (c, i) => [invoiceBalance(c.s, i) > 0 && { label: 'Record payment', href: `/invoices/${i.id}/pay`, perm: 'payments.record' }],
  }),
  form({
    path: '/invoices/:id/pay', title: 'Record payment', module: 'Finance', perm: 'payments.record',
    intro: (c) => { const i = payable(c); return `${i.id} · balance ${invoiceBalance(c.s, i).toFixed(2)}`; },
    fields: (c) => { payable(c); return [{ name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01 }, { name: 'method', label: 'Method', type: 'select', options: choices(['Bank transfer', 'Card', 'Cheque', 'Cash']), required: true }, { name: 'date', label: 'Payment date', type: 'date', value: TODAY, required: true }, { name: 'reference', label: 'Reference', type: 'text', required: true }]; },
    submit: (c, v) => {
      const i = payable(c);
      const amount = Number(v.amount);
      ensure(round2(amount) === amount, 'Use at most two decimal places.', 'amount');
      ensure(amount <= invoiceBalance(c.s, i), 'The amount is larger than the invoice balance.', 'amount');
      ensure(v.date! >= i.date && v.date! <= TODAY, 'Payment date must be between the invoice date and today.', 'date');
      const id = nextId(c.s.payments, 'PAY');
      c.s.payments.push({ id, invoiceId: i.id, branch: i.branch, date: v.date!, amount, method: v.method!, reference: v.reference!, userId: c.user.id });
      log(c, 'Payment recorded', 'Invoice', i.id, `${amount.toFixed(2)} ${id}`);
      return `/invoices/${i.id}`;
    },
  }),
  list({
    path: '/payments', title: 'Payments received', module: 'Finance', perm: 'payments.view', nav: true, sort: '-id', totals: ['amount'],
    columns: () => [col('id', 'Payment', 'text', '/payments/{id}'), col('date', 'Date', 'date'), col('invoiceId', 'Invoice', 'text', '/invoices/{invoiceId}'), col('customer', 'Customer'), col('method', 'Method'), col('reference', 'Reference'), col('amount', 'Amount', 'money')],
    filters: () => [search('Payment, reference or customer', 'id', 'reference', 'customer'), pickFilter('method', 'Method', ['Bank transfer', 'Card', 'Cheque', 'Cash']), ...dates],
    rows: (c) => scoped(c, c.s.payments).map((p) => ({ ...p, customer: nameOf(c.s.customers, find(c.s.invoices, p.invoiceId).customerId) })),
  }),
  detail({
    path: '/payments/:id', title: 'Payment', module: 'Finance', perm: 'payments.view', load: (c) => find(mine(c, c.s.payments), c.params.id, 'Payment'),
    heading: (_c, p) => `Payment ${p.id}`,
    fields: (c, p) => [['Invoice', p.invoiceId, 'text', `/invoices/${p.invoiceId}`], ['Date', p.date, 'date'], ['Amount', p.amount, 'money'], ['Method', p.method], ['Reference', p.reference], ['Recorded by', nameOf(c.s.users, p.userId)]],
  }),
  list({
    path: '/credit-notes', title: 'Credit notes', module: 'Finance', perm: 'invoices.view', nav: true, sort: '-date', totals: ['amount'],
    columns: () => [col('id', 'Credit note', 'text', '/credit-notes/{id}'), col('date', 'Date', 'date'), col('invoiceId', 'Invoice', 'text', '/invoices/{invoiceId}'), col('returnId', 'Return', 'text', '/returns/{returnId}'), col('reason', 'Reason'), col('amount', 'Amount', 'money')],
    filters: () => [search('Credit note or invoice', 'id', 'invoiceId'), ...dates],
    rows: (c) => scoped(c, c.s.creditNotes).map((n) => ({ ...n })),
  }),
  detail({
    path: '/credit-notes/:id', title: 'Credit note', module: 'Finance', perm: 'invoices.view', load: (c) => find(mine(c, c.s.creditNotes), c.params.id, 'Credit note'),
    heading: (_c, n) => `Credit note ${n.id}`,
    fields: (_c, n) => [['Invoice', n.invoiceId, 'text', `/invoices/${n.invoiceId}`], ['Return', n.returnId, 'text', `/returns/${n.returnId}`], ['Date', n.date, 'date'], ['Reason', n.reason], ['Amount', n.amount, 'money']],
  }),
];
