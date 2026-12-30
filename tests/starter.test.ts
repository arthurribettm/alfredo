// The starter used the way a person uses it: its own catalog against its own example system.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadRuns, changes, environmentDifferences } from "../starter/src/compare.js";
import { parseCatalog } from "../starter/src/config.js";
import { withLock } from "../starter/src/runner.js";

const root = path.resolve("starter");
const tsx = path.resolve("node_modules/tsx/dist/cli.mjs");
const PORT = 4711; // staging is PORT - 1
const env = { ...process.env, APP_USER: "demo", APP_PASSWORD: "demo", ALFREDO_WEBHOOK_URL: "" };

function cli(script: string, args: string[], extra: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [tsx, `src/${script}.ts`, ...args], { cwd: root, env: { ...env, ...extra } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code: code ?? -1, out }));
  });
}

test("example system: record flow, cleanup after a failure, comparisons, only what failed, doctor", { timeout: 240_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "alfredo-"));
  const config = path.join(dir, "screens.config.json");
  await writeFile(config, (await readFile(path.join(root, "screens.config.json"), "utf8")).replace(/localhost:4599/g, `localhost:${PORT}`).replace(/localhost:4598/g, `localhost:${PORT - 1}`).replace(/^\{/, `{ "settings": { "timeoutMs": 5000 },`));
  const server: ChildProcess = spawn(process.execPath, [tsx, "example/server.ts"], { cwd: root, env: { ...env, PORT: String(PORT) } });
  const out = path.join(dir, "results");
  const sent: string[] = [];
  const hook = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => { sent.push(body); res.end(); });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => hook.once("listening", r));
  const webhook = { ALFREDO_WEBHOOK_URL: `http://127.0.0.1:${(hook.address() as AddressInfo).port}` };
  const run = (...args: string[]) => cli("run", ["--config", config, "--out", out, ...args], webhook);
  const doctor = () => cli("doctor", [], { ALFREDO_CONFIG: config });
  const customers = async () => (await (await fetch(`http://localhost:${PORT}/customers`)).text()).match(/<li>/g)!.length;
  // Run ids have one-second resolution.
  const tick = () => new Promise((r) => setTimeout(r, 1100));
  try {
    await new Promise<void>((resolve) => server.stdout!.on("data", (d) => String(d).includes("staging") && resolve()));

    const healthy = await doctor();
    assert.equal(healthy.code, 0, healthy.out);
    assert.match(healthy.out, /login works[\s\S]*Ready to run/);

    const first = await run();
    assert.equal(first.code, 0, first.out);
    assert.match(first.out, /3 passed/);
    assert.equal(await customers(), 3, "the flow deletes its own record");
    assert.equal(JSON.parse(sent[0]!).summary.passed, 3, "the summary reaches the webhook");

    await fetch(`http://localhost:${PORT}/defect/on`);
    await tick();
    const broken = await run("--env", "test,staging");
    assert.equal(broken.code, 1, broken.out);
    assert.match(broken.out, /2 newly broken|4 newly broken/);
    assert.match(broken.out, /Differs: order-list passes in staging and fails in test/);
    assert.equal(await customers(), 3, "cleanup removes the record even though the flow failed");
    const [latest, ...earlier] = await loadRuns(out);
    assert.deepEqual(changes(latest!, earlier).newlyBroken.map((r) => r.screen).sort(), ["customer-record", "order-list"]);
    assert.deepEqual(environmentDifferences(latest!).map((d) => d.screen).sort(), ["customer-record", "order-list"]);
    const report = await readFile(path.join(out, "report.html"), "utf8");
    for (const wanted of ["newly broken", "expected text &quot;450&quot;, found &quot;440&quot;", "Differences between environments", "src=\"screenshots/"]) assert.ok(report.includes(wanted), wanted);

    await fetch(`http://localhost:${PORT}/defect/off`);
    await tick();
    const again = await run("--failed");
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /2 passed/);
    assert.match(again.out, /0 newly broken, 0 still broken, 2 fixed/);
    assert.match((await run("--failed")).out, /Nothing failed the last time/);

    server.kill();
    await new Promise((r) => server.once("close", r));
    const down = await doctor();
    assert.equal(down.code, 1, down.out);
    assert.match(down.out, /does not answer\. Is the system up/);
  } finally {
    server.kill();
    hook.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("a lock keeps two screens from running together", async () => {
  const events: string[] = [];
  const work = (n: number) => async () => {
    events.push(`in ${n}`);
    await new Promise((r) => setTimeout(r, 20));
    events.push(`out ${n}`);
  };
  await Promise.all([withLock("a", work(1)), withLock("a", work(2))]);
  assert.deepEqual(events, ["in 1", "out 1", "in 2", "out 2"]);
});

test("a cleanup that could delete someone else's record is refused", () => {
  const screen = {
    name: "s", path: "/", waitFor: "body",
    steps: [{ action: "fill", selector: "#n", value: "{{mark}}" }],
    cleanup: [{ action: "click", selector: "text=Delete" }],
  };
  assert.throws(() => parseCatalog({ environments: [{ name: "t", baseUrl: "http://x.test" }], screens: [screen] }), /first click of "cleanup"/);
});
