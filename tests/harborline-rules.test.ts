import assert from "node:assert/strict";
import { test } from "node:test";
import { ageingBucket, daysBetween, invoiceStatus, lineTotalCents, orderTotalCents, pagesFor, stockLevel } from "../src/harborline/rules.js";

test("order calculations round each line half up and apply the freight threshold after discount", () => {
  assert.equal(lineTotalCents({ quantity: 1, priceCents: 101, discountBasisPoints: 5000 }), 51);
  const line = { quantity: 1, priceCents: 500_000, discountBasisPoints: 0 };
  assert.equal(orderTotalCents([line], 0, 8500, 500_000), 500_000);
  assert.equal(orderTotalCents([line], 1, 8500, 500_000), 508_450);
  assert.equal(orderTotalCents([], 0, 8500, 500_000), 0);
  assert.throws(() => lineTotalCents({ ...line, discountBasisPoints: 10_001 }));
});

test("invoice status and ageing use inclusive due date and bucket boundaries", () => {
  const today = "2026-03-02";
  assert.equal(invoiceStatus(0, "2025-01-01", today, 100), "Paid");
  assert.equal(invoiceStatus(100, "2026-03-01", today, 1), "Overdue");
  assert.equal(invoiceStatus(100, today, today, 1), "Partially paid");
  assert.equal(invoiceStatus(100, today, today, 0), "Open");
  assert.deepEqual(["2026-03-02", "2026-03-01", "2026-01-31", "2026-01-30", "2026-01-01", "2025-12-31", "2025-12-02", "2025-12-01"].map((date) => ageingBucket(date, today)), ["current", "1-30", "1-30", "31-60", "31-60", "61-90", "61-90", "over-90"]);
  assert.throws(() => daysBetween("2026-02-30", today));
});

test("stock and pagination honor zero and exact boundaries", () => {
  assert.deepEqual([0, 1, 9, 10].map((n) => stockLevel(n, 10)), ["Out", "Low", "Low", "OK"]);
  assert.deepEqual([0, 1, 20, 21].map(pagesFor), [0, 1, 1, 2]);
});
