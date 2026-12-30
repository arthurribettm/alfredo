import assert from "node:assert/strict";
import { test } from "node:test";
import { fillTemplate, parseCatalog, resolveSecret, resolveUrl, screensFor, loadCatalog, selectScreens } from "../starter/src/config.js";

const base = {
  environments: [{ name: "a", baseUrl: "https://example.com" }],
  screens: [{ name: "home", path: "/", waitFor: "body" }],
};

test("the shipped catalog is valid", async () => {
  const catalog = await loadCatalog("screens.config.json");
  assert.equal(catalog.environments.length, 2);
  assert.ok(catalog.screens.length >= 10);
});

test("defaults are applied", () => {
  const c = parseCatalog(base);
  assert.equal(c.settings.timeoutMs, 15_000);
  assert.equal(c.screens[0]!.login, false);
  assert.deepEqual(c.screens[0]!.elements, []);
});

test("rejects duplicate screens, unknown environments and login without auth", () => {
  assert.throws(() => parseCatalog({ ...base, screens: [base.screens[0], base.screens[0]] }), /duplicate screen "home"/);
  assert.throws(
    () => parseCatalog({ ...base, screens: [{ ...base.screens[0], environments: ["nope"] }] }),
    /unknown environment "nope"/,
  );
  assert.throws(() => parseCatalog({ ...base, screens: [{ ...base.screens[0], login: true }] }), /"auth" is not defined/);
});

test("reports schema errors with their path", () => {
  assert.throws(() => parseCatalog({ ...base, screens: [{ name: "Bad Name", path: "/", waitFor: "body" }] }), /screens\.0\.name/);
});

test("rejects invalid regular expressions in settings", () => {
  assert.throws(() => parseCatalog({ ...base, settings: { ignoreRequests: ["("] } }), /invalid regular expression/);
});

test("resolveUrl handles relative and absolute paths", () => {
  const env = { name: "a", baseUrl: "https://example.com/app" };
  assert.equal(resolveUrl(env, "/x?y=1"), "https://example.com/x?y=1");
  assert.equal(resolveUrl(env, "https://other.test/z"), "https://other.test/z");
});

test("screensFor filters by environment", () => {
  const c = parseCatalog({
    environments: [
      { name: "a", baseUrl: "https://a.test" },
      { name: "b", baseUrl: "https://b.test" },
    ],
    screens: [
      { name: "all", path: "/", waitFor: "body" },
      { name: "only-b", path: "/b", waitFor: "body", environments: ["b"] },
    ],
  });
  assert.deepEqual(screensFor(c, c.environments[0]!).map((s) => s.name), ["all"]);
  assert.deepEqual(screensFor(c, c.environments[1]!).map((s) => s.name), ["all", "only-b"]);
});

test("selectScreens selects a module or an explicit screen list", () => {
  const c = parseCatalog({ ...base, screens: [
    { name: "home", path: "/", waitFor: "body", module: "shop" },
    { name: "cart", path: "/cart", waitFor: "body", module: "checkout" },
  ] });
  assert.deepEqual(selectScreens(c, { modules: ["checkout"] }).map((s) => s.name), ["cart"]);
  assert.deepEqual(selectScreens(c, { screens: ["home"] }).map((s) => s.name), ["home"]);
  assert.throws(() => selectScreens(c, { modules: ["missing"] }), /Unknown module/);
});

test("secrets can come from the environment", () => {
  assert.equal(resolveSecret("plain"), "plain");
  assert.equal(resolveSecret("env:MY_PW", { MY_PW: "s3" }), "s3");
  assert.throws(() => resolveSecret("env:MISSING_VAR", {}), /MISSING_VAR/);
});

test("fillTemplate substitutes credentials", () => {
  const env = { name: "a", baseUrl: "https://a.test", credentials: { username: "u", password: "p" } };
  assert.equal(fillTemplate("{{username}}/{{password}}", env), "u/p");
});
