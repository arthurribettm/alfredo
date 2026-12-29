# Part 1A: the Harborline system

A fictional wholesale ERP in `demo-app/`, built as a target that is hard to test. The robot is not part of this delivery.

```bash
npm run erp   # production 4.2 on :4101, staging 4.3 on :4102, development 4.4 on :4103
```

Sign in with `admin`, or `sales.east`, `warehouse.mid`, `purchasing.crest`, `finance.east` and so on. The password is `harbor123` (demo data only). Loopback only.

## Screens: 107

A screen counts when it has its own purpose. Records of the same screen, the five POST-only actions, sign-in and search do not count. The goal was 120 to 220; getting there would have meant padding, so it stops at 107.

About one in five are reports, which share one layout (filters and a table) and differ in columns, filters and calculation. Some others are small one-job forms (cancel an order, change a password, renew a licence). Read 107 with that in mind. The list is in `docs/harborline-spec.md`, section 5.

## Data and rules

A fixed-seed generator builds linked records: 3 branches, 96 customers, 24 suppliers, 160 products, 6 warehouses, 460 orders, 400 invoices and deliveries, 288 payments, 70 purchase orders and 2,351 stock movements.

Order totals, invoicing on shipment, stock as the sum of movements, credit limits, receivables ageing, returns, permissions and branch scope are described in the specification, the only source of expected results. State is kept in memory per session, `/_local/reset` restores it, and a JSON API applies the same rules as the screens.

## What the tests show

`npm run check` passes (82 tests) and `npm run eval` passes. The tests cover:

- the business rules and the main flows on the clean build;
- every screen rendering on the three environments;
- each planted change altering the behaviour promised in the answer key;
- server responses carrying no hint of planted behaviour.

## Screenshots

In `docs/assets/harborline/`, desktop (1366 px) and phone (390 px), taken from the clean build with no console errors or sideways scrolling on those pages.

## Before writing the robot

The model that writes it should get the specification and the running system only. It must not read `demo-app/src/`, `demo-app/tests/` or the answer key, which is outside the repository. The source is where the planted behaviour lives.

## Simplified

- Data lives in memory; there is no database, and restarting loses changes.
- The business date is fixed at 2026-03-02.
- One password for every seed user, plain session cookies, no lockout. It is a local test target, not a secure application.
- One currency, no taxes, no attachments, no e-mail.
- The three environments are one program with different settings, each on its own port.

## Not tested

- Only the main pages were looked at in a browser, in Chromium, as administrator. The other screens were checked for rendering by HTTP, not by eye.
- No Firefox or Safari, no screen reader or keyboard-only pass, no load test.
- Not every form has a test for every validation.
- The specification was not reviewed by a second person or model, so it may be ambiguous in places. A robot "failure" there may be a gap in the text.
