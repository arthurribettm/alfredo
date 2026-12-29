/** Plain words for the panel: what broke, and what each step does. run.json only has the rule and the raw requests. */

const PHRASES: Record<string, string> = {
  "F-7d6883ed": "Available credit on the customer page leaves out confirmed orders",
  "F-49611590": "An invoice has been paid more than was due",
  "F-924692d5": "A paid invoice still shows as Overdue",
  "F-6ada700f": "An invoice total is a few cents off its order",
  "F-6ad43613": "An order line total is 1 cent short",
  "F-97cc10fe": "An order total is 2 cents short",
  "F-ae401d26": "Creating a stock count leaves nothing in the audit log",
  "F-3d56e88b": "Cancelling an order leaves its stock reserved",
  "F-f4b24dce": "An order paid in full still shows Partially paid",
  "F-ce138012": "Confirming an order does not lower the customer's available credit",
  "F-54714ff7": "Changing a price leaves nothing in the audit log",
  "F-4cf16c56": "On order stays at 0 after a purchase is sent",
  "F-35ca1fbe": "A short transfer adds more stock than actually arrived",
  "F-5f932ad5": "A sales user is not refused when changing a credit limit",
  "F-d229c160": "The route board fails with a server error",
  "F-c4ac4dcc": "A customer statement does not open for a sales user",
  "F-711794dc": "An admin can give an order discount above 25%",
  "F-684d2281": "A sales user can give an order discount above 10%",
  "F-53807bf3": "An admin can give a line discount above 25%",
  "F-6b0a39ab": "A sales user can give a line discount above 10%",
  "F-4c197b01": "An order can be edited to ask for a date in the past",
  "F-9158a66f": "A receipt accepts more units than are outstanding",
  "F-dbe6e1b4": "A product shows 0 on order while a purchase is still outstanding",
  "F-60e20078": "The opening stock movements list takes several seconds to load",
  "F-78927893": "A one-day date range on invoices finds nothing",
  "F-55e7747e": "A filtered order list never gets past page 1",
  "F-f8bbdd3b": "A filtered invoice list totals only part of its matches",
  "F-983d45b5": "Supplier search misses a name typed in lower case",
  "F-f7b1b5b8": "Sorting products by price puts 103.31 before 11.18",
  "F-265af9b9": "Invoice totals change from one page to the next",
  "F-8ec65d60": "The ageing report shows too little in the 30-day column",
  "F-1c8fd386": "The ageing report puts money in the 60-day column that does not belong there",
  "F-4bc35167": "The credit exposure report leaves out confirmed orders",
  "F-fd301a03": "The credit exposure report shows more available credit than there is",
  "F-1aa57b03": "Sales by month counts too many orders",
  "F-c1ee56b4": "Sales by month reports too much revenue",
  "F-acfe1c6c": "Invoices with only a credit note show Partially paid, and the specification does not say if that is right",
};

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A finding without its own phrase (a new run) says what was seen, never only the rule it broke. */
export function headline(finding: { id: string; evidence: { screen: string; expected: string; observed: string }[] }): string {
  const e = finding.evidence[0]!;
  const screen = e.screen.charAt(0).toUpperCase() + e.screen.slice(1).replace(/-/g, " ");
  return PHRASES[finding.id] ?? `${screen}: expected ${clip(e.expected, 60)}, got ${clip(e.observed, 60)}`;
}

type Body = Record<string, unknown>;
const ACTIONS: [RegExp, (id: string, body: Body) => string][] = [
  [/^counts\/new$/, (_, b) => `Start a stock count in warehouse ${b.warehouseId}`],
  [/^orders\/new$/, (_, b) => `Create an order for customer ${b.customerId}`],
  [/^orders\/([^/]+)\/lines\/new$/, (id, b) => `Add ${b.qty} of product ${b.productId} to order ${id}${b.discountPct ? ` at ${b.discountPct}% off` : ""}`],
  [/^orders\/([^/]+)\/edit$/, (id, b) => `Edit order ${id}: requested date ${b.requestedDate}, discount ${b.discountPct}%`],
  [/^orders\/([^/]+)\/confirm$/, (id) => `Confirm order ${id}`],
  [/^orders\/([^/]+)\/cancel$/, (id) => `Cancel order ${id}`],
  [/^orders\/([^/]+)\/ship$/, (id, b) => `Ship order ${id} on ${b.shipDate}`],
  [/^orders\/([^/]+)\/return$/, (id, b) => `Ask to return ${b.qty} of product ${b.productId} from order ${id}`],
  [/^deliveries\/([^/]+)\/schedule$/, (id, b) => `Schedule delivery ${id} for ${b.date}`],
  [/^deliveries\/([^/]+)\/complete$/, (id) => `Mark delivery ${id} as delivered`],
  [/^returns\/([^/]+)\/receive$/, (id) => `Receive return ${id}`],
  [/^invoices\/([^/]+)\/pay$/, (id, b) => `Pay ${b.amount} on invoice ${id}`],
  [/^products\/([^/]+)\/price$/, (id, b) => `Change the price of product ${id} to ${b.price}`],
  [/^purchase-orders\/new$/, (_, b) => `Create a purchase order for supplier ${b.supplierId}`],
  [/^purchase-orders\/([^/]+)\/lines\/new$/, (id, b) => `Add ${b.qty} of product ${b.productId} to purchase order ${id}`],
  [/^purchase-orders\/([^/]+)\/send$/, (id) => `Send purchase order ${id} to the supplier`],
  [/^purchase-orders\/([^/]+)\/receive$/, (id, b) => `Receive ${Object.entries(b).filter(([k]) => k.startsWith("qty")).reduce((n, [, v]) => n + Number(v), 0)} units on purchase order ${id}`],
  [/^transfers\/new$/, (_, b) => `Create a transfer of ${b.qty} of product ${b.productId} from ${b.from} to ${b.to}`],
  [/^transfers\/([^/]+)\/dispatch$/, (id) => `Dispatch transfer ${id}`],
  [/^transfers\/([^/]+)\/receive$/, (id, b) => `Receive ${b.qty0} units of transfer ${id}`],
  [/^customers\/([^/]+)\/credit$/, (id) => `Try to change the credit limit of customer ${id}`],
];

/** `words` is what a person did; `call` is the raw request behind it, when there is one. */
export function step(raw: string): { words: string; call?: string } {
  const request = /^(?:GET|POST|PUT|DELETE) \/api\/(\S+)(?: (\{.*\}))?(?: -> HTTP (\d+))?/.exec(raw);
  if (!request) return { words: raw.charAt(0).toUpperCase() + raw.slice(1) };
  const [, path, json, status] = request;
  let words = `Send a request to /api/${path}`;
  for (const [pattern, say] of ACTIONS) {
    const match = pattern.exec(path!);
    if (match) {
      words = say(match[1] ?? "", json ? (JSON.parse(json) as Body) : {});
      break;
    }
  }
  return { words: status ? `${words} (the system refuses it)` : words, call: raw };
}
