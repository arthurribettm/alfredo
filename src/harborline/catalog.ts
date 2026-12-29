/**
 * Every screen of specification section 5, with the profiles section 3 lets open it.
 * Roles: s sales, w warehouse, p purchasing, f finance; the administrator always may.
 * A letter after "?" means the specification does not say: permission is not judged for it.
 * "{list?filter=x}" in a path is replaced by the first record the signed-in user sees there.
 */
import type { Profile } from "./config.js";
import type { Api } from "./api.js";

export interface CatalogScreen { id: string; module: string; profile: Profile; path: string; allowed: Profile[]; unclear: Profile[] }

const ROLE: Record<string, Profile> = { s: "sales", w: "warehouse", p: "purchasing", f: "finance" };
const PROFILE: Record<string, Profile> = { a: "admin", ...ROLE };

// module | id | profile that works on it | roles | path
const TABLE = `
home dashboard s swpf /dashboard
home my-profile s swpf /profile
home change-password s swpf /profile/password
home release-notes s swpf /release-notes
home search s swpf /search?q=al
administration user-list a - /users
administration user-new a - /users/new
administration user-record a - /users/{users}
administration user-edit a - /users/{users}/edit
administration role-list a - /roles
administration role-record a - /roles/sales
administration audit-list a - /audit
administration audit-entry a - /audit/{audit}
administration settings a - /settings
administration branches a - /branches
customers customer-list s sf /customers
customers customer-new s s /customers/new
customers customer-record s sf /customers/{customers}
customers customer-edit s s /customers/{customers}/edit
customers contact-new s s /customers/{customers}/contacts/new
customers customer-credit f f /customers/{customers}/credit
customers customer-statement s sf /customers/{customers}/statement
orders order-list s swf /orders
orders order-new s s /orders/new
orders order-record s swf /orders/{orders?status=Draft}
orders order-edit s s /orders/{orders?status=Draft}/edit
orders order-line-new s s /orders/{orders?status=Draft}/lines/new
orders order-line-edit s s /orders/{orders?status=Draft}/lines/0
orders order-cancel s s /orders/{orders?status=Draft}/cancel
orders order-picking w w?sf /orders/{orders?status=Confirmed}/picking
orders order-ship w w /orders/{orders?status=Confirmed}/ship
orders return-request s s /orders/{orders?status=Shipped}/return
returns return-list s swf /returns
returns return-record s swf /returns/{returns}
returns return-receive w w /returns/{returns?status=Requested}/receive
products product-list s swp /products
products product-new p p /products/new
products product-record s swp /products/{products}
products product-edit p p /products/{products}/edit
products product-price p p /products/{products}/price
products category-list p swp /categories
products category-record p swp /categories/{categories}
inventory stock-list w swp /stock
inventory movement-list w swp /movements
inventory stock-adjust w w /stock/adjust
inventory warehouse-list w swp /warehouses
inventory warehouse-record w swp /warehouses/{warehouses}
inventory location-record w swp /locations/{locations}
inventory transfer-list w w?sp /transfers
inventory transfer-new w w /transfers/new
inventory transfer-record w w?sp /transfers/{transfers}
inventory transfer-receive w w /transfers/{transfers?status=In+transit}/receive
inventory count-list w w?sp /counts
inventory count-new w w /counts/new
inventory count-record w w?sp /counts/{counts}
inventory count-enter w w /counts/{counts?status=Open}/enter
purchasing supplier-list p pf /suppliers
purchasing supplier-new p p /suppliers/new
purchasing supplier-record p pf /suppliers/{suppliers}
purchasing supplier-edit p p /suppliers/{suppliers}/edit
purchasing purchase-order-list p wp /purchase-orders
purchasing purchase-order-new p p /purchase-orders/new
purchasing purchase-order-record p wp /purchase-orders/{purchase-orders?status=Draft}
purchasing purchase-order-line-new p p /purchase-orders/{purchase-orders?status=Draft}/lines/new
purchasing purchase-order-receive w w /purchase-orders/{purchase-orders?status=Sent}/receive
purchasing receipt-list p wp /receipts
purchasing receipt-record p wp /receipts/{receipts}
purchasing reorder-list p wp /reorder
finance invoice-list f sf /invoices
finance invoice-record f sf /invoices/{invoices}
finance invoice-pay f f /invoices/{invoices?status=Open}/pay
finance payment-list f f /payments
finance payment-record f f /payments/{payments}
finance credit-note-list f f?s /credit-notes
finance credit-note-record f f?s /credit-notes/{credit-notes}
logistics delivery-list w sw /deliveries
logistics delivery-record w sw /deliveries/{deliveries}
logistics delivery-schedule w w /deliveries/{deliveries?status=Unscheduled}/schedule
logistics delivery-outcome w w /deliveries/{deliveries?status=Scheduled}/complete
logistics route-board w w?s /route-board
logistics vehicle-list w w?s /vehicles
logistics vehicle-new w w /vehicles/new
logistics vehicle-record w w?s /vehicles/{vehicles}
logistics vehicle-edit w w /vehicles/{vehicles}/edit
logistics vehicle-maintenance w w /vehicles/{vehicles}/maintenance
logistics driver-list w w?s /drivers
logistics driver-record w w?s /drivers/{drivers}
logistics driver-licence w w /drivers/{drivers}/licence
reports report-sales-by-month s sf /reports/sales-by-month
reports report-sales-by-customer s sf /reports/sales-by-customer
reports report-sales-by-rep s sf /reports/sales-by-rep
reports report-sales-by-branch s sf /reports/sales-by-branch
reports report-sales-by-product s sf /reports/sales-by-product
reports report-margin s sf /reports/margin
reports report-discounts s sf /reports/discounts
reports report-order-pipeline s sf /reports/order-status
reports report-returns s sf /reports/returns
reports report-receivables-ageing f f /reports/aging
reports report-overdue f f /reports/overdue
reports report-credit-exposure f f /reports/credit-exposure
reports report-payments-by-method f f /reports/payments-by-method
reports report-expected-receipts f f /reports/cash-forecast
reports report-stock-valuation w wp /reports/stock-valuation
reports report-slow-stock w wp /reports/slow-stock
reports report-transfer-shortages w wp /reports/transfer-losses
reports report-purchases-by-supplier p p?w /reports/purchases-by-supplier
reports report-supplier-delivery p p?w /reports/supplier-delivery
reports report-fleet-costs w wp /reports/fleet-costs
`;

const roles = (letters: string): Profile[] => [...letters].flatMap((letter) => ROLE[letter] ?? []);

export const CATALOG: CatalogScreen[] = TABLE.trim().split("\n").map((line) => {
  const [module, id, profile, access, path] = line.split(" ") as [string, string, string, string, string];
  const [allowed = "", unclear = ""] = access.split("?");
  return { id, module, profile: PROFILE[profile]!, path, allowed: ["admin", ...roles(allowed)], unclear: roles(unclear) };
});

export function screenById(id: string): CatalogScreen {
  const found = CATALOG.find((screen) => screen.id === id);
  if (!found) throw new Error(`unknown screen ${id}`);
  return found;
}

/** Replaces the placeholders with records this user can see; undefined when there is none to use. */
export async function resolvePath(api: Api, path: string): Promise<string | undefined> {
  const found = /\{([^}]+)\}/.exec(path);
  if (!found) return path;
  const [list, query] = found[1]!.split("?");
  let id: unknown;
  if (list === "locations") {
    const warehouse = (await api.get(`/api/warehouses`)).rows[0];
    id = warehouse && (await api.record(`/warehouses/${warehouse.id}`)).tabs.locations?.[0]?.id;
  } else {
    id = (await api.get(`/api/${list}${query ? `?${query}` : ""}`)).rows[0]?.id;
  }
  return id === undefined ? undefined : path.replace(found[0], String(id));
}
