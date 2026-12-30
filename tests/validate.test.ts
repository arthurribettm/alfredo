import assert from "node:assert/strict";
import { test } from "node:test";
import { lintCatalog, loadCatalog, parseCatalog } from "../starter/src/config.js";

const screen = { name: "orders", path: "/orders", waitFor: "#orders" };
const catalog = (...screens: object[]) => ({ environments: [{ name: "test", baseUrl: "http://localhost" }], screens });

test("repeated screen id is refused", () => {
  assert.throws(() => parseCatalog(catalog(screen, screen)), /duplicate screen "orders"/);
});

test("missing address is refused", () => {
  assert.throws(() => parseCatalog(catalog({ name: "orders", waitFor: "#orders" })), /screens\.0\.path/);
  assert.throws(() => parseCatalog({ environments: [{ name: "test" }], screens: [screen] }), /environments\.0\.baseUrl/);
});

test("steps with nothing checked afterwards are reported", () => {
  const clicks = { ...screen, steps: [{ action: "click", selector: "#go" }] };
  assert.equal(lintCatalog(parseCatalog(catalog(clicks))).length, 1);
  assert.deepEqual(lintCatalog(parseCatalog(catalog({ ...clicks, expectUrl: "done" }))), []);
  assert.deepEqual(lintCatalog(parseCatalog(catalog({ ...clicks, elements: [{ selector: "#ok" }] }))), []);
});

test("the catalogs in the repository are clean", async () => {
  for (const file of ["screens.config.json", "starter/screens.config.json"]) {
    assert.deepEqual(lintCatalog(await loadCatalog(file)), [], file);
  }
});
