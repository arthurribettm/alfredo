# Harborline ERP: specification

Harborline is an invented wholesale distributor with three branches. This document is what a tester may treat as **expected behaviour**.

## 1. Running it

`npm run erp` starts three copies on this machine only. Data lives in memory, one private copy per sign-in, and is the same on every start.

| Environment | Address | Version |
| --- | --- | --- |
| production | http://127.0.0.1:4101 | 4.2 |
| staging | http://127.0.0.1:4102 | 4.3 |
| development | http://127.0.0.1:4103 | 4.4 |

- The business date is fixed at **2026-03-02**.
- Sign in with a user from section 3 and the password `harbor123`.
- `POST /_local/reset` restores the original data.

## 2. General behaviour

- Lists show 20 rows per page. Pages = records ÷ 20, rounded up. Totals at the foot of a list cover every record that matches the filters, not only the page shown.
- Text search ignores letter case. Date ranges ("from", "to") include both ends.
- Number columns sort as numbers, dates as dates, text alphabetically.
- A rejected form stays on screen, explains why next to the field, and changes nothing.
- Every action that changes data is written to the audit log.
- A change made on one screen is seen at once on every screen that shows the same fact.
- No screen should fail, log a browser console error, or take noticeably longer than the others.
- Money is shown with two decimals and rounded half up.

## 3. Profiles and branches

Usernames are `<profile>.<branch>`, with branch `east` (BR-1), `mid` (BR-2) or `crest` (BR-3); for example `sales.east`. `admin` is the administrator. `sales.former` is inactive and cannot sign in.

| Profile | May see | May change |
| --- | --- | --- |
| sales | customers, orders, returns, products, stock, invoices, deliveries, sales reports | customers, orders, new returns |
| warehouse | products, stock, orders, returns, purchasing, deliveries, fleet, stock reports | stock, shipping orders, receiving returns and purchase orders, deliveries, fleet |
| purchasing | products, stock, suppliers, purchasing, stock and purchasing reports | products, suppliers, creating and sending purchase orders (not receiving them) |
| finance | customers, orders, returns, invoices, payments, suppliers, sales and finance reports | credit limit and hold, recording payments |
| admin | everything | everything, including users, settings, audit log and approving purchase orders |

- Permissions apply equally to screens and to the API. A forbidden action is not offered on screen and is refused (403) by the server.
- Everyone except the administrator sees and acts on **their own branch's** records only, in lists, record pages, reports and totals. Products, categories and suppliers are shared by all branches.

## 4. Business rules

### Orders
- Life cycle: Draft → Confirmed → Shipped → Delivered. A Draft or Confirmed order may be cancelled.
- Line total = quantity × price × (1 − line discount %), rounded to the cent.
- Order total = sum of line totals − order discount + freight. Freight is 85.00, or zero when the order has no lines or the discounted subtotal is 5,000.00 or more (both values are settings).
- Line and order discounts go from 0 up to **10 %** for sales (a setting) and 25 % for the administrator.
- Only draft orders can be edited. A product appears once per order. Quantity is a whole number from 1 to 10,000; entering 0 on an existing line removes it.
- The requested date cannot be in the past. The warehouse belongs to the customer's branch.
- Confirming requires at least one line, an account not on hold, no invoice more than 60 days overdue, a total within the available credit, and enough available stock. Confirming reserves the stock.
- Cancelling releases the reservation.
- Shipping (Confirmed orders only) requires the count to be ticked and a ship date between the order date and today. It takes every line out of stock, creates the invoice and creates an unscheduled delivery.

### Credit and receivables
- Exposure = unpaid invoice balances + totals of Confirmed orders. Available credit = credit limit − exposure.
- A new customer starts with a limit of 5,000.00. Limit: 0 to 500,000. Only finance and admin change limit or hold, with a reason.
- Due date = invoice date + the customer's payment terms (15, 30, 45 or 60 days).
- Balance = invoice total − payments − credit notes, never below zero.
- Status: **Paid** when the balance is zero; otherwise **Overdue** when the due date is before today; otherwise **Partially paid** if something was paid, else **Open**.
- Ageing columns by days past due: Current (not yet past), 1–30, 31–60, 61–90, over 90.
- A payment is greater than zero, has at most two decimals, does not exceed the balance, and is dated between the invoice date and today.

### Returns
- Accepted for Shipped or Delivered orders up to **30 days** after shipment (day 30 included; a setting).
- The quantity cannot exceed what was ordered minus what was already returned.
- Accepting a requested return puts the goods back into stock when resalable and issues a credit note for the returned value after the order discount. A rejected return changes neither.

### Stock
- On hand at a location = the sum of its movements. It never goes below zero.
- Reserved = quantities on Confirmed orders of that warehouse. Available = on hand − reserved.
- Stock level on the stock list: Out (zero), Low (below the product's reorder point), OK.
- Adjustments are a non-zero quantity with a reason.
- Transfers: Draft → In transit → Received, between two different warehouses, limited to available stock. The sending branch dispatches (stock leaves the origin); the receiving branch records the quantity actually received, from 0 to the quantity sent, and **that** quantity enters the destination.
- Counts: posting a count adjusts each location to the counted quantity.

### Products
- SKU format `ABC-1234`, unique. List price must be higher than unit cost. A price change keeps the price of existing order lines.

### Purchasing
- Purchase orders: Draft → Sent → Partially received → Received. Above 10,000.00 (a setting), an order sent by anyone but the administrator becomes Awaiting approval until an administrator approves it. Draft or Sent orders may be cancelled.
- Lines come from the supplier's own active products, once each.
- Receiving never exceeds the outstanding quantity. Each receipt adds stock and creates a receipt record.
- "On order" = outstanding quantity on Sent and Partially received orders.
- Reorder suggestions list, per warehouse, active products whose available plus on-order quantity is below the reorder point; the suggested quantity is the product's reorder quantity.

### Deliveries and fleet
- Delivery: Unscheduled → Scheduled → Delivered or Failed. A failed delivery can be scheduled again.
- Scheduling needs today or a later date, an available vehicle of the branch, and a driver whose licence is still valid on that date.
- The weight of **all** deliveries scheduled on a vehicle for one day cannot exceed its capacity.
- Recording "Delivered" needs who signed, and marks the order Delivered. "Failed" needs a note.
- Licence: Expired (before today), Expires soon (within 60 days), Valid.
- Maintenance is not dated in the future and the odometer never goes backwards. A scheduled service sets the next one 180 days later.
- Vehicle capacity: 100 to 40,000 kg. Plates are unique.

### Users and settings
- Usernames use lowercase letters and dots, and are unique. New passwords need at least 8 characters with a letter and a number.
- Administrators cannot remove their own administrator access.
- Customer names are unique. Contacts need a valid email address and phone number.

## 5. Screens

| Area | Screens |
| --- | --- |
| Home | dashboard (branch figures and latest activity), my profile, change password, release notes, search |
| Administration | users (list, new, record, edit), profiles (list, record), audit log (list, entry), settings, branches |
| Customers | list, new, record, edit, new contact, credit, statement |
| Sales orders | list, new, record, edit, new line, edit line, cancel, picking list, ship, request return |
| Returns | list, record, receive |
| Products | list, new, record, edit, change price; categories (list, record) |
| Inventory | stock by location, movements, adjust; warehouses (list, record), location record; transfers (list, new, record, receive); counts (list, new, record, enter) |
| Purchasing | suppliers (list, new, record, edit); purchase orders (list, new, record, new line, receive); receipts (list, record); reorder suggestions |
| Finance | invoices (list, record, pay); payments (list, record); credit notes (list, record) |
| Logistics | deliveries (list, record, schedule, outcome), route board; vehicles (list, new, record, edit, maintenance); drivers (list, record, licence) |
| Reports, sales | by month, by customer, by representative, by branch, by product, margin by category, discounts, order pipeline, returns by reason |
| Reports, finance | receivables ageing, overdue invoices, credit exposure, payments by method, expected receipts |
| Reports, stock and purchasing | stock valuation, slow-moving stock, transfer shortages, purchases by supplier, supplier delivery performance, fleet maintenance cost |

What the reports count:

- Sales by month, customer, representative and branch: Shipped and Delivered orders, by shipment date, at order total (freight included).
- Sales by product and margin by category: net line revenue after the order discount, without freight; margin uses the current unit cost. Discounts: the same orders, those with an order discount.
- Order pipeline: every order, by status. Returns by reason: returns that were not rejected.
- Expected receipts: unpaid invoices not yet past due, by week counted from today. Stock valuation: on hand at current unit cost.
- Slow-moving stock: 20 units or fewer shipped in 90 days. Transfer shortages: received transfers.
- Purchases by supplier: every purchase order except Draft and Cancelled. A delivery is on time when received on or before the expected date.

## 6. API

The same paths as the screens, under `/api`, with the same rules and permissions.

- `POST /api/login` with `{ "username", "password" }`, then keep the session cookie. `GET /api/session`, `GET /api/version`, `GET /api/search?q=`.
- Lists answer `{ total, page, pages, rows, totals }`. Query parameters: `q`, one per filter, `from`, `to`, `sort` (`-field` for descending), `page`.
- Record pages answer `{ title, fields, tabs, actions }`; field names are the labels seen on screen.
- Actions are `POST` with a JSON body. Statuses: 401 not signed in, 403 forbidden, 404 not found, 422 rejected by a rule.

## 7. Release notes

Each version includes the changes of the ones before it. These changes are intentional.

**4.4 (2026-03-02), development**
- "Sales rep" is now called "Account manager" on customer screens.
- The product list shows unit weight.

**4.3 (2026-02-16), staging and development**
- "Credit limit" is now called "Credit line" on the customer list and customer page.
- The sales order list shows the requested date.
- On the customer form, payment terms moved into a new "Billing" group.

**4.2 (2026-01-19), all environments**
- Cycle counts, transfer shortages report and supplier delivery performance report.
