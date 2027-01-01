import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";
import { parseCatalog } from "../starter/src/config.js";
import { classifyFailure, loginOnce, runScreen, type RunContext } from "../starter/src/runner.js";

/** A tiny local "system under test" so the robot is tested without touching the internet. */
const pages: Record<string, { status?: number; html: string }> = {
  "/ok": {
    html: `<h1 id="title">Hello</h1><img src="/a.png"><img src="/b.png"><button id="go">Go</button>`,
  },
  "/dup": { html: `<h1 id="title">Hello</h1><img src="/a.png"><img src="/a.png">` },
  "/console": { html: `<h1 id="title">Hello</h1><script>console.error("boom from the page")</script>` },
  "/broken-request": { html: `<h1 id="title">Hello</h1><script>fetch("/api/missing")</script>` },
  "/dropped-request": { html: `<h1 id="title" hidden>Hello</h1><script>fetch("/api/drop").catch(() => { document.querySelector("h1").hidden = false; })</script>` },
  "/404-page": { status: 404, html: "<h1>not found</h1>" },
  "/missing": { status: 500, html: "<h1>oops</h1>" },
  "/never-loads": { html: `<p>blank</p>` },
  "/login": { html: `<input id="u"><button id="in" onclick="document.cookie='s=1';location='/private'">in</button>` },
  "/private": { html: `<h1 id="secret">Private area</h1>` },
};
/** Pages whose answer changes between requests. */
let flakyHits = 0;
const dynamic: Record<string, () => { status?: number; html: string }> = {
  "/flaky": () => (++flakyHits === 1 ? { html: "<p>not yet</p>" } : { html: `<h1 id="title">ready</h1>` }),
};

let server: Server;
let baseUrl: string;
let browser: Browser;
let outDir: string;

before(async () => {
  server = createServer((req, res) => {
    const url = (req.url ?? "/").split("?")[0]!;
    if (url === "/navigation-pending") return;
    if (url === "/api/drop") {
      res.destroy();
      return;
    }
    if (url.endsWith(".png")) {
      res.writeHead(200, { "content-type": "image/png" }).end(Buffer.from("iVBORw0KGgo=", "base64"));
      return;
    }
    const page = dynamic[url]?.() ?? pages[url];
    if (!page) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(page.status ?? 200, { "content-type": "text/html" }).end(page.html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch({ args: ["--no-proxy-server", "--host-resolver-rules=MAP alfredo-unreachable.invalid ~NOTFOUND"] });
  outDir = await mkdtemp(path.join(tmpdir(), "alfredo-test-"));
});

after(async () => {
  await browser.close();
  server.close();
  await rm(outDir, { recursive: true, force: true });
});

function setup(screen: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const catalog = parseCatalog({
    settings: { timeoutMs: 2500, retries: 0 },
    environments: [{ name: "local", baseUrl }],
    screens: [{ name: "s", waitFor: "#title", ...screen }],
    ...extra,
  });
  const ctx: RunContext = { browser, catalog, resultsDir: outDir, runId: "test-run" };
  return { ctx, env: catalog.environments[0]!, screen: catalog.screens[0]! };
}

test("failure classification separates product defects from robot timeouts", () => {
  assert.equal(classifyFailure([{ name: "element: title", status: "fail", message: "expected text \"A\", found \"B\"" }]), "defect");
  assert.equal(classifyFailure([{ name: "loaded: #title", status: "fail", message: "Timeout 2500ms exceeded" }]), "needs-review");
  assert.equal(classifyFailure([{ name: "element: selector", status: "fail", message: "expected text timeout" }]), "defect");
  assert.equal(classifyFailure([{ name: "step: click #gone", status: "fail", message: "Timeout" }]), "needs-review");
});

test("a healthy screen passes and takes no screenshot", async () => {
  const { ctx, env, screen } = setup({
    path: "/ok",
    elements: [
      { selector: "#title", text: "Hello" },
      { selector: "img", count: 2, uniqueAttribute: "src" },
    ],
    steps: [{ action: "click", selector: "#go" }],
  });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "passed", JSON.stringify(r.checks));
  assert.equal(r.screenshot, undefined);
  assert.ok(r.checks.length >= 6);
});

test("duplicated images are caught by uniqueAttribute and a screenshot is saved", async () => {
  const { ctx, env, screen } = setup({ path: "/dup", elements: [{ selector: "img", uniqueAttribute: "src" }] });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.match(r.checks.find((c) => c.status === "fail")!.message!, /not unique/);
  assert.ok(r.screenshot);
  assert.ok((await stat(path.join(outDir, r.screenshot!))).size > 0);
});

test("wrong text is reported with expected and actual", async () => {
  const { ctx, env, screen } = setup({ path: "/ok", elements: [{ selector: "#title", text: "Goodbye" }] });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.match(r.checks.find((c) => c.status === "fail")!.message!, /expected text "Goodbye", found "Hello"/);
});

test("console errors fail the screen", async () => {
  const { ctx, env, screen } = setup({ path: "/console" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.deepEqual(r.consoleErrors, ["boom from the page"]);
});

test("ignored console errors do not fail the screen", async () => {
  const { ctx, env, screen } = setup({ path: "/console" }, { settings: { timeoutMs: 2500, retries: 0, ignoreConsoleErrors: ["boom"] } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "passed");
});

test("failed network requests fail the screen", async () => {
  const { ctx, env, screen } = setup({ path: "/broken-request" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.match(r.failedRequests[0]!, /api\/missing \(HTTP 404\)/);
});

test("initial navigation to a stopped server needs review", async () => {
  const stopped = createServer();
  await new Promise<void>((resolve) => stopped.listen(0, "127.0.0.1", resolve));
  const { port } = stopped.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => stopped.close((error) => error ? reject(error) : resolve()));
  const { ctx, env, screen } = setup({ path: "/ok" }, {
    environments: [{ name: "local", baseUrl: `http://127.0.0.1:${port}` }],
  });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.match(r.checks.find((check) => check.name === "page opens")?.message ?? "", /ERR_CONNECTION_REFUSED/);
  assert.match(r.failedRequests[0] ?? "", /ERR_CONNECTION_REFUSED/);
  assert.equal(r.status, "needs-review");
});

test("initial navigation to a nonexistent DNS name needs review", async () => {
  const { ctx, env, screen } = setup({ path: "/ok" }, {
    environments: [{ name: "local", baseUrl: "http://alfredo-unreachable.invalid" }],
  });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.match(r.checks.find((check) => check.name === "page opens")?.message ?? "", /ERR_NAME_NOT_RESOLVED/);
  assert.match(r.failedRequests[0] ?? "", /ERR_NAME_NOT_RESOLVED/);
  assert.equal(r.status, "needs-review");
});

test("initial navigation timing out before a response needs review", async () => {
  const { ctx, env, screen } = setup({ path: "/navigation-pending" }, { settings: { timeoutMs: 500 } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.match(r.checks.find((check) => check.name === "page opens")?.message ?? "", /Timeout 500ms exceeded/);
  assert.equal(r.status, "needs-review");
  assert.equal(r.checks.find((check) => check.name === "no failed requests")?.status, "skipped");
});

test("an internal transport failure after initial navigation is a defect", async () => {
  const { ctx, env, screen } = setup({ path: "/dropped-request" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.checks.find((check) => check.name === "page opens")?.status, "pass");
  assert.equal(r.status, "defect");
  assert.match(r.failedRequests[0] ?? "", /\/api\/drop \(net::ERR_EMPTY_RESPONSE\)/);
});

test("an HTTP error on navigation fails the screen", async () => {
  const { ctx, env, screen } = setup({ path: "/missing", waitFor: "h1" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.equal(r.checks[0]!.name, "page opens");
  assert.match(r.checks[0]!.message!, /HTTP 500/);
});

test("an unaccepted 404 is a defect", async () => {
  const { ctx, env, screen } = setup({ path: "/404-page", waitFor: "h1" }, { settings: { timeoutMs: 500 } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "defect");
  assert.equal(r.checks[0]!.status, "fail");
  assert.match(r.checks[0]!.message!, /HTTP 404/);
});

test("accepted 404 passes when its loaded marker appears", async () => {
  const { ctx, env, screen } = setup({ path: "/404-page", waitFor: "h1" }, { settings: { timeoutMs: 500, acceptStatus: [404] } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "passed", JSON.stringify(r.checks));
  assert.equal(r.checks[0]!.message, "HTTP 404 accepted by configuration; loaded marker verified");
});

test("accepted 404 without its marker needs review", async () => {
  const { ctx, env, screen } = setup({ path: "/404-page", waitFor: "#missing" }, { settings: { timeoutMs: 500, acceptStatus: [404] } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "needs-review");
  assert.match(r.checks[0]!.message!, /marker not verified/);
});

test("a missing button remains visible for review", async () => {
  const { ctx, env, screen } = setup({ path: "/ok", steps: [{ action: "click", selector: "#gone" }] }, { settings: { timeoutMs: 500 } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "needs-review");
});

test("a disconnected browser is a robot error", async () => {
  const closed = await chromium.launch();
  await closed.close();
  const { ctx, env, screen } = setup({ path: "/ok" });
  const r = await runScreen({ ...ctx, browser: closed }, env, screen, undefined);
  assert.equal(r.status, "robot-error", JSON.stringify(r.checks));
});

test("a closed page is a robot error", async () => {
  const isolated = await chromium.launch();
  const newContext = isolated.newContext.bind(isolated);
  isolated.newContext = async (...args) => {
    const context = await newContext(...args);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      await page.close();
      return page;
    };
    return context;
  };
  try {
    const { ctx, env, screen } = setup({ path: "/ok" });
    const r = await runScreen({ ...ctx, browser: isolated }, env, screen, undefined);
    assert.equal(r.status, "robot-error", JSON.stringify(r.checks));
  } finally { await isolated.close(); }
});

test("a crashed page is a robot error", async () => {
  const isolated = await chromium.launch();
  const newContext = isolated.newContext.bind(isolated);
  isolated.newContext = async (...args) => {
    const context = await newContext(...args);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      const goto = page.goto.bind(page);
      page.goto = async (...gotoArgs) => {
        const cdp = await context.newCDPSession(page);
        const response = await goto(...gotoArgs);
        setTimeout(() => { void cdp.send("Page.crash").catch(() => {}); }, 100);
        return response;
      };
      return page;
    };
    return context;
  };
  try {
    const { ctx, env, screen } = setup({ path: "/ok", waitFor: "#missing" }, { settings: { timeoutMs: 3000 } });
    const r = await runScreen({ ...ctx, browser: isolated }, env, screen, undefined);
    assert.equal(r.status, "robot-error", JSON.stringify(r.checks));
  } finally { await isolated.close(); }
});

test("invalid selector syntax is a robot error", async () => {
  const { ctx, env, screen } = setup({ path: "/ok", waitFor: "css=[" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "robot-error", JSON.stringify(r.checks));
  assert.equal(r.checks[0]!.name, "selector configuration");
});

test("invalid step configuration is a robot error", async () => {
  const { ctx, env, screen } = setup({ path: "/ok" });
  screen.steps = [{ action: "fly", selector: "#go" } as never];
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "robot-error", JSON.stringify(r.checks));
});

test("a screen that never shows its wait-for selector fails", async () => {
  const { ctx, env, screen } = setup({ path: "/never-loads" });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "needs-review");
  assert.ok(r.checks.some((c) => c.name.startsWith("loaded:") && c.status === "fail"));
});

test("login runs once and screens reuse the session", async () => {
  const { ctx, env, screen } = setup(
    { path: "/private", waitFor: "#secret", login: true },
    {
      auth: {
        path: "/login",
        steps: [{ action: "fill", selector: "#u", value: "{{username}}" }, { action: "click", selector: "#in" }],
        waitFor: "#secret",
      },
      environments: [{ name: "local", baseUrl, credentials: { username: "x", password: "y" } }],
    },
  );
  const state = await loginOnce(browser, ctx.catalog, env);
  assert.ok(state.cookies.some((c) => c.name === "s"));
  const r = await runScreen(ctx, env, screen, state);
  assert.equal(r.status, "passed", JSON.stringify(r.checks));
});

test("retries mark a screen that fails once and then passes as flaky", async () => {
  const { ctx, env, screen } = setup({ path: "/flaky" }, { settings: { timeoutMs: 1500, retries: 1 } });
  const r = await runScreen(ctx, env, screen, undefined);
  assert.equal(r.status, "flaky");
  assert.equal(r.flaky, true);
  assert.equal(r.attempts, 2);
});
