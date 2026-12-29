export const ENVIRONMENTS = {
  production: { version: '4.2', level: 42, port: 4101 },
  staging: { version: '4.3', level: 43, port: 4102 },
  development: { version: '4.4', level: 44, port: 4103 },
} as const;
export type Environment = keyof typeof ENVIRONMENTS;

export const RELEASE_NOTES = [
  { level: 44, version: '4.4', date: '2026-03-02', changes: ['“Sales rep” is now called “Account manager” on customer screens.', 'The product list shows unit weight.'] },
  { level: 43, version: '4.3', date: '2026-02-16', changes: ['“Credit limit” is now called “Credit line” on the customer list and customer page.', 'The sales order list shows the requested date.', 'On the customer form, payment terms moved into a new “Billing” group.'] },
  { level: 42, version: '4.2', date: '2026-01-19', changes: ['Cycle counts, transfer shortages report and supplier delivery performance report.'] },
];
