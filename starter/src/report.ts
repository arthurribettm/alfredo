import { changes, environmentDifferences } from "./compare.js";
import type { CheckResult, RunResult, ScreenResult } from "./types.js";

export const esc = (s: unknown): string =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function fmtDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toISOString().replace("T", " ").replace(/:\d\d\.\d+Z$/, " UTC");
}

const CSS = `
:root{--bg:#0d1117;--panel:#161b22;--panel2:#1c232c;--line:#2b3440;--text:#e6edf3;--muted:#8b98a8;--pass:#3fb950;--fail:#f85149;--warn:#d29922;--accent:#58a6ff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:1100px;margin:0 auto;padding:28px 20px 60px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px}
.brand{display:flex;align-items:center;gap:12px}
.logo{width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#58a6ff,#8957e5);display:grid;place-items:center;font-size:22px}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:34px 0 12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.sub{color:var(--muted);font-size:13px}
.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;font-weight:600;font-size:13px}
.badge.pass{background:rgba(63,185,80,.15);color:var(--pass)}.badge.fail{background:rgba(248,81,73,.15);color:var(--fail)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.card .n{font-size:28px;font-weight:700;line-height:1.1}.card .l{color:var(--muted);font-size:12px;margin-top:4px}
.n.pass{color:var(--pass)}.n.fail{color:var(--fail)}.n.warn{color:var(--warn)}
table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{padding:9px 14px;text-align:left;border-bottom:1px solid var(--line)}
th{background:var(--panel2);color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.05em}
tr:last-child td{border-bottom:0}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600}
.pill.pass{background:rgba(63,185,80,.15);color:var(--pass)}.pill.fail{background:rgba(248,81,73,.15);color:var(--fail)}
.pill.review{background:rgba(88,166,255,.18);color:#79c0ff}.legend{display:flex;gap:8px 16px;flex-wrap:wrap;margin:0 0 12px}.table-wrap{overflow-x:auto}table{min-width:min(600px,100%)}.body .mono{word-break:break-all}.scroll-hint{display:none;color:var(--muted);font-size:12px}@media(max-width:700px){.scroll-hint{display:block}}
.pill.flaky{background:rgba(210,153,34,.15);color:var(--warn)}.pill.none{background:var(--panel2);color:var(--muted)}
.screen-title{font-weight:600}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:var(--muted)}
.muted{color:var(--muted)}
details.fail{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--fail);border-radius:10px;margin-bottom:12px}
details.fail.review{border-left-color:var(--accent)}
details.fail>summary{cursor:pointer;padding:12px 16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;list-style:none}
details.fail>summary::-webkit-details-marker{display:none}
details.fail>summary::before{content:"▸";color:var(--muted)}details.fail[open]>summary::before{content:"▾"}
.body{padding:0 16px 16px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}
@media(max-width:800px){.body{grid-template-columns:1fr}}
.checks{list-style:none;margin:0;padding:0}.checks li{padding:5px 0;border-bottom:1px dashed var(--line);font-size:13px}
.checks .ok{color:var(--pass)}.checks .bad{color:var(--fail)}.checks .msg{display:block;color:var(--muted);margin-left:20px;word-break:break-word}
.shot{width:100%;border:1px solid var(--line);border-radius:8px;display:block}
.shot-wrap{max-height:420px;overflow:auto;border-radius:8px;border:1px solid var(--line)}.shot-wrap .shot{border:0}
.bars{display:flex;align-items:flex-end;gap:6px;height:90px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.bar{flex:1;min-width:8px;border-radius:3px 3px 0 0;background:var(--pass);position:relative;opacity:.9}
.bar.low{background:var(--warn)}.bar.bad{background:var(--fail)}.bar.current{outline:2px solid var(--accent)}
.empty{padding:26px;text-align:center;color:var(--muted);background:var(--panel);border:1px dashed var(--line);border-radius:10px}
footer{margin-top:40px;color:var(--muted);font-size:12px;text-align:center}
`;

function statusPill(r: ScreenResult | undefined): string {
  if (!r) return `<span class="pill none">n/a</span>`;
  if (r.status === "not-run") return `<span class="pill none">NOT RUN</span>`;
  if (r.status === "defect" || r.status === "robot-error" || r.status === "needs-review" || r.status === "fail") return `<span class="pill ${r.status === "needs-review" ? "review" : "fail"}">${r.status === "robot-error" ? "ROBOT ERROR" : r.status === "needs-review" ? "NEEDS REVIEW" : "DEFECT"}</span>`;
  if (r.flaky) return `<span class="pill flaky" title="Failed first, passed on retry">PASS · flaky</span>`;
  return `<span class="pill pass">PASSED</span>`;
}

function checksList(checks: CheckResult[]): string {
  return `<ul class="checks">${checks
    .map(
      (c) =>
        `<li><span class="${c.status === "pass" ? "ok" : "bad"}">${c.status === "pass" ? "✓" : "✗"}</span> ${esc(c.name)}${
          c.message ? `<span class="msg">${esc(c.message)}</span>` : ""
        }</li>`,
    )
    .join("")}</ul>`;
}

function failureCard(r: ScreenResult, run: RunResult, assetBase: string): string {
  const env = run.environments.find((e) => e.name === r.environment);
  const failed = r.checks.filter((c) => c.status === "fail");
  return `<details class="fail${r.status === "needs-review" ? " review" : ""}" id="${esc(r.environment)}--${esc(r.screen)}"${failed.length ? "" : ""}>
  <summary><span class="pill ${r.status === "needs-review" ? "review" : "fail"}">${r.status === "robot-error" ? "ROBOT ERROR" : r.status === "needs-review" ? "NEEDS REVIEW" : "DEFECT"}</span><span class="screen-title">${esc(r.title)}</span><span class="muted">on ${esc(env?.label ?? r.environment)}</span><span class="mono">${failed.length} failed check(s)</span></summary>
  <div class="body">
    <div>
      <div class="mono" style="margin-bottom:8px"><a href="${esc(r.url)}">${esc(r.url)}</a></div>
      ${checksList(r.checks)}
      ${r.failedRequests.length > 1 ? `<p class="mono">All failed requests:<br>${r.failedRequests.slice(0, 5).map(esc).join("<br>")}</p>` : ""}
      ${r.consoleErrors.length > 1 ? `<p class="mono">All console errors:<br>${r.consoleErrors.slice(0, 5).map(esc).join("<br>")}</p>` : ""}
    </div>
    <div>${
      r.screenshot
        ? `<div class="shot-wrap"><a href="${assetBase}${esc(r.screenshot)}"><img class="shot" loading="lazy" alt="Screenshot of the failure: ${esc(r.title)}" src="${assetBase}${esc(r.screenshot)}"></a></div>`
        : `<div class="empty">No screenshot</div>`
    }</div>
  </div></details>`;
}

function changeSection(run: RunResult, history: RunResult[]): string {
  const earlier = history.filter((h) => h.id < run.id);
  if (!earlier.length) return `<div class="empty">First run: nothing to compare with yet.</div>`;
  const c = changes(run, earlier);
  const column = (title: string, cls: string, rows: ScreenResult[]) =>
    `<div class="card"><div class="n ${rows.length ? cls : ""}">${rows.length}</div><div class="l">${title}</div>${rows.map((r) => `<div>${esc(r.title)} <span class="mono">${esc(r.environment)}</span></div>`).join("")}</div>`;
  return `<div class="cards">${column("newly broken", "fail", c.newlyBroken)}${column("still broken", "warn", c.stillBroken)}${column("fixed", "pass", c.fixed)}</div>`;
}

function environmentSection(run: RunResult): string {
  if (run.environments.length < 2) return "";
  const label = (name: string) => esc(run.environments.find((e) => e.name === name)?.label ?? name);
  const rows = environmentDifferences(run).map((d) => `<li><b>${esc(run.results.find((r) => r.screen === d.screen)!.title)}</b> passes in ${d.passedIn.map(label).join(", ")} and fails in ${d.failedIn.map(label).join(", ")}</li>`);
  return `<h2>Differences between environments</h2>${rows.length ? `<ul>${rows.join("")}</ul>` : `<div class="empty">No screen passes in one environment and fails in another.</div>`}`;
}

function historyBars(history: RunResult[], currentId: string, pageBase: string | undefined): string {
  // Oldest to newest, left to right.
  const ordered = [...history].reverse();
  return `<div class="bars" role="img" aria-label="Pass rate of the last ${ordered.length} runs">${ordered
    .map((h) => {
      const rate = h.summary.passRate;
      const cls = rate >= 95 ? "" : rate >= 70 ? "low" : "bad";
      return `<a class="bar ${cls}${h.id === currentId ? " current" : ""}" style="height:${Math.max(rate, 4)}%" ${pageBase === undefined ? "" : `href="${pageBase}${esc(h.id)}.html"`} title="${esc(fmtDate(h.startedAt))}: ${rate}% passed"></a>`;
    })
    .join("")}</div>`;
}

export interface RenderOptions {
  run: RunResult;
  /** Newest first, includes `run`. */
  history: RunResult[];
  /** Prefix for screenshots relative to the page being rendered. */
  assetBase: string;
  /** Prefix for links to run pages. Left out when there is only this one page. */
  runsBase?: string;
  /** Link back to the latest run, on the page of an older one. */
  homeHref?: string;
  /** Image next to the title. */
  logo?: string;
  footer?: string;
}

export function renderRunPage(o: RenderOptions): string {
  const { run, history } = o;
  const s = run.summary;
  const failures = run.results.filter((r) => r.status === "defect" || r.status === "robot-error" || r.status === "needs-review" || r.status === "fail");
  const flaky = run.results.filter((r) => r.flaky);

  // Matrix: one row per screen, one column per environment.
  const screenNames = [...new Map(run.results.map((r) => [r.screen, r.title])).entries()];
  const lookup = new Map(run.results.map((r) => [`${r.environment}|${r.screen}`, r]));
  const matrix = `<table>
    <thead><tr><th>Screen</th>${run.environments.map((e) => `<th>${esc(e.label)}</th>`).join("")}</tr></thead>
    <tbody>${screenNames
      .map(([name, title]) => {
        return `<tr><td><span class="screen-title">${esc(title)}</span><br><span class="mono">${esc(name)}</span></td>${run.environments
          .map((e) => {
            const r = lookup.get(`${e.name}|${name}`);
            const cell = statusPill(r);
            const link = (r && ["fail", "defect", "robot-error", "needs-review"].includes(r.status)) ? `<a href="#${esc(e.name)}--${esc(name)}" onclick="document.getElementById('${esc(e.name)}--${esc(name)}').open=true">${cell}</a>` : cell;
            return `<td>${link}${r ? ` <span class="mono">${r.durationMs} ms</span>` : ""}</td>`;
          })
          .join("")}</tr>`;
      })
      .join("")}</tbody></table>`;

  const historyRows = history
    .map(
      (h) => `<tr><td>${o.runsBase === undefined ? esc(fmtDate(h.startedAt)) : `<a href="${o.runsBase}${esc(h.id)}.html">${esc(fmtDate(h.startedAt))}</a>`}${h.id === run.id ? ` <span class="mono">(this page)</span>` : ""}</td>
      <td><span class="pill ${h.summary.failed ? "fail" : "pass"}">${h.summary.failed ? `${h.summary.failed} failed` : "all passed"}</span></td>
      <td>${h.summary.passed}/${h.summary.total} (${h.summary.passRate}%)</td><td>${esc(fmtDuration(h.durationMs))}</td><td class="mono">${esc(h.trigger)}${h.commit ? ` · ${esc(h.commit)}` : ""}</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(run.project)} · test report</title><link rel="icon" href="${o.logo ?? "data:,"}"><style>${CSS}</style></head>
<body><div class="wrap">
<header>
  <div class="brand">${o.logo ? `<img class="logo" src="${o.logo}" alt="Alfredo">` : ""}<div><h1>${esc(run.project)} · test report</h1>
  <div class="sub">Run · ${esc(fmtDate(run.startedAt))} · took ${esc(fmtDuration(run.durationMs))} · triggered by ${esc(run.trigger)}${run.commit ? ` · ${esc(run.commit)}` : ""}${o.homeHref ? ` · <a href="${o.homeHref}">back to latest</a>` : ""}</div></div></div>
  <span class="badge ${s.failed ? "fail" : "pass"}">${s.failed ? `● ${s.failed} screen${s.failed > 1 ? "s" : ""} failing` : "● All screens passing"}</span>
</header>

<section class="cards">
  <div class="card"><div class="n">${s.total}</div><div class="l">screen checks (${run.environments.length} environments)</div></div>
  <div class="card"><div class="n pass">${s.passed}</div><div class="l">passed</div></div>
  <div class="card"><div class="n ${s.failed ? "fail" : ""}">${s.failed}</div><div class="l">failed</div></div>
  <div class="card"><div class="n ${flaky.length ? "warn" : ""}">${flaky.length}</div><div class="l">flaky (passed on retry)</div></div>
  <div class="card"><div class="n">${s.passRate}%</div><div class="l">pass rate</div></div>
  <div class="card"><div class="n">${s.checksPassed}/${s.checks}</div><div class="l">individual checks passed</div></div>
</section>

<h2>Since the last run</h2>
${changeSection(run, history)}
${environmentSection(run)}

<h2>Screens × environments</h2>
<div class="legend" aria-label="Status legend"><span class="pill pass">PASSED</span><span class="pill fail">DEFECT / ROBOT ERROR</span><span class="pill review">NEEDS REVIEW</span><span class="pill flaky">FLAKY</span><span class="pill none">NOT RUN</span></div>
<p class="scroll-hint">Scroll sideways to see all environments.</p>
<div class="table-wrap">${matrix}</div>

<h2>Failures (${failures.length})</h2>
${failures.length ? failures.map((r) => failureCard(r, run, o.assetBase)).join("") : `<div class="empty">No failures in this run. 🎉</div>`}

<h2>Pass rate, last ${history.length} run${history.length === 1 ? "" : "s"}</h2>
${historyBars(history, run.id, o.runsBase)}
<h2>Run history</h2>
<div class="table-wrap"><table><thead><tr><th>Started</th><th>Result</th><th>Screens passed</th><th>Duration</th><th>Trigger</th></tr></thead><tbody>${historyRows}</tbody></table></div>

<footer>${esc(o.footer ?? "Generated by Alfredo")}</footer>
</div></body></html>`;
}
