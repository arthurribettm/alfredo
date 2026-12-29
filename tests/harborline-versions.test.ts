import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyCustomerLabelMismatch, customerLabel } from "../src/harborline/versions.js";

test("release notes change customer labels only in their specified versions and screens", () => {
  assert.equal(customerLabel("4.2", "list", "credit"), "Credit limit");
  assert.equal(customerLabel("4.3", "list", "credit"), "Credit line");
  assert.equal(customerLabel("4.4", "record", "credit"), "Credit line");
  assert.equal(customerLabel("4.3", "record", "representative"), "Sales rep");
  assert.equal(customerLabel("4.4", "record", "representative"), "Account manager");
  assert.equal(classifyCustomerLabelMismatch("4.3", "list", "credit", "Credit limit"), "robot-error");
  assert.equal(classifyCustomerLabelMismatch("4.3", "list", "credit", "Credit line"), "needs-review");
});
