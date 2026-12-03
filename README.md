# Alfredo: build your own QA robot

[![Alfredo workflow](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg)](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-Playwright-3178c6)

**An autonomous end-to-end QA robot that walks through an application every day with nobody at the keyboard, checks every screen on two servers, and publishes the results to its own web dashboard. This repository is a from-scratch reference implementation and a step-by-step guide to build your own.**

[![Alfredo dashboard](docs/assets/dashboard.png)](docs/assets/dashboard-full.png)

*A real run against the public demo targets. 4 of 25 screen checks fail on purpose: "Server B" logs in as saucedemo's `problem_user`, which has bugs built in. [Live dashboard](https://arthurribettm.github.io/alfredo/) (published by the workflow once GitHub Pages is enabled).*

> [!IMPORTANT]
> **No code from the production system.** The production Alfredo is private and belongs to my employer, a B2G ERP software company. Everything in this repository was written from scratch for this guide, and it only tests public practice websites. The story below is what I built at work; the code is a clean-room reference of the same idea.

## The story

**The problem.** Before every release, QA repeated the same manual regression script: **3 to 4 hours per round**, by hand, on every screen that mattered. It was boring, it was easy to skip a step when tired, and it ate the time that should have gone to finding new bugs.

**The solution.** I built **Alfredo**, an autonomous end-to-end QA robot, with Claude Code and Playwright. Alfredo walks through **100+ screens** of the system, tests **2 servers every day** with no one at the keyboard, and publishes the results to **its own web dashboard**. Adding a screen is adding one entry to a catalog.

**The results.**

| | Before | After |
|---|---|---|
| Regression round | 3 to 4 hours, manual | Daily, automatic, nobody at the keyboard |
| Coverage | Whatever the tester had time for | 100+ screens, 2 servers, every day |
| Where results live | In someone's head | A web dashboard with screenshots |
| Time given back | n/a | **30+ hours a week** returned to the team |

In the same spirit I automated merge requests with Google Apps Script, backed by 50 automated tests.

## What this shows

For recruiters and hiring managers, this repository is evidence of:

- **QA automation that is maintainable**: a data-driven catalog where a new screen is one JSON entry, not new code.
- **Playwright and TypeScript** in a typed, tested codebase (schema validation, 30+ unit tests, strict compiler settings).
- **Flakiness discipline**: state-based waits, retries that mark flaky tests instead of hiding them, explicit and reviewed ignore lists.
- **Tests that catch real regressions**, not just "page loads": duplicated images, broken sorting, lost input, wrong navigation (see the table below).
- **CI/CD and scheduling**: a GitHub Actions workflow with a daily cron, manual trigger, artifacts and automatic deploy to GitHub Pages; plus a Windows Task Scheduler path for on-prem systems.
- **Observability**: a static dashboard with summary, per-screen status, failure screenshots and run history.
- **AI-ops**: Claude Code as a pair programmer (the actual prompts are in [`guide/prompts/`](guide/prompts/)) and an optional AI step that drafts bug reports from failures, with a deterministic fallback.
- **Technical communication**: an 8-chapter guide that teaches another team to do it, including the ROI math and how to get buy-in.
- **Judgement**: read-only by default, test accounts and secrets handled properly, light load on the targets, no confidential material.

## What the robot catches

The demo has two "servers": Server A logs in as `standard_user`, Server B as `problem_user`, on the public [Sauce Demo](https://www.saucedemo.com). These four failures on Server B are real, produced by real assertions in [`screens.config.json`](screens.config.json) on every run:

| Screen | What the robot reports |
|---|---|
| Product list | `"src" is not unique`: every product shows the same placeholder image |
| Sort by price | expected first price `$7.99`, found `$29.99` |
| Checkout: your information | the last name field lost what was typed (expected `Robot`, found empty) |
| Open a product from the list | clicked product 4, landed on product 5 |

![Failure with screenshot](docs/assets/failure-detail.png)

## Quick start

Requirements: Node.js 20+.

```bash
git clone https://github.com/arthurribettm/alfredo.git
cd alfredo
npm ci
npx playwright install chromium

npm run demo          # runs the robot against the demo targets, then builds the dashboard
# open site/index.html
```

On Windows PowerShell use `npm.cmd` and `npx.cmd`.

A run takes about a minute (25 screen checks, 2 at a time). Other commands:

```bash
npm run robot -- --screen inventory --env server-b --headed   # debug one screen
npm run triage        # bug report drafts for the latest run (AI if ANTHROPIC_API_KEY is set)
npm run roi -- --hours 3.5 --runs 2                           # the ROI calculator from chapter 01
npm run check         # typecheck + unit tests
```

### Add a screen = add one entry

```json
{
  "name": "cart",
  "title": "Cart",
  "path": "/cart.html",
  "login": true,
  "waitFor": ".cart_list",
  "elements": [{ "selector": "#checkout" }, { "selector": "#continue-shopping" }]
}
```

No new code. For every environment the robot opens the page, checks that it loads, watches console errors and failed requests, verifies the key elements and takes a full-page screenshot on failure.

## Architecture

```mermaid
flowchart LR
  subgraph Triggers
    CRON["GitHub Actions cron<br/>(daily + manual)"]
    WTS["Windows Task Scheduler<br/>(on-prem)"]
  end
  CAT[("screens.config.json<br/>screens + environments")]
  CRON --> RUN
  WTS --> RUN
  CAT --> RUN
  RUN["Runner<br/>Playwright + TypeScript"]
  RUN -->|"every screen x every environment"| A["Server A"]
  RUN -->|"every screen x every environment"| B["Server B"]
  RUN --> JSON[("results/run-*.json<br/>+ failure screenshots")]
  JSON --> TRI["triage.ts<br/>bug report drafts<br/>(Claude API optional)"]
  JSON --> DASH["Dashboard builder<br/>static HTML"]
  HIST[("history of the last N runs")] <--> DASH
  DASH --> PAGES["GitHub Pages<br/>or an intranet folder"]
  PAGES --> TEAM(("The team"))
  TRI --> TEAM
```

For each screen and environment the runner opens a fresh browser context and checks: the page opens, the "loaded" selector shows, steps and URL expectation, key elements, no console errors, no failed requests. A failing screen is retried once; passing on retry marks it **flaky**. Full detail in [chapter 03](guide/03-setting-up-the-runner.md).

## The guide: build your own Alfredo

| # | Chapter |
|--:|---|
| 01 | [Why and when: the ROI math](guide/01-why-and-when.md) |
| 02 | [Mapping your screens into the catalog](guide/02-mapping-your-screens.md) |
| 03 | [Setting up Playwright and the runner](guide/03-setting-up-the-runner.md) |
| 04 | [Assertions that catch real regressions without flakiness](guide/04-assertions-without-flakiness.md) |
| 05 | [Scheduling: GitHub Actions and Windows Task Scheduler](guide/05-scheduling.md) |
| 06 | [The dashboard](guide/06-the-dashboard.md) |
| 07 | [Using Claude Code to write and maintain screen entries](guide/07-using-claude-code.md) ([prompts](guide/prompts/)) |
| 08 | [Rolling it out in a company](guide/08-rolling-it-out.md) |

## Project structure

```text
alfredo/
├── screens.config.json        the catalog: environments, login step, settings, screens
├── src/
│   ├── types.ts               catalog schema (zod) and result types
│   ├── config.ts              load and validate the catalog
│   ├── runner.ts              all per-screen checks, retries, screenshots
│   ├── run.ts                 CLI: runs everything, writes results/run-*.json
│   ├── summary.ts
│   └── dashboard/             static HTML dashboard (render.ts, build.ts)
├── scripts/
│   ├── triage.ts              failure -> bug report draft (Claude API or template)
│   ├── restore-history.ts     pulls previous runs from the live dashboard
│   ├── roi.ts                 ROI calculator
│   ├── screenshot-dashboard.ts  generates docs/assets/ screenshots
│   └── windows/run-alfredo.ps1  Task Scheduler entry point
├── tests/                     unit tests (local fixture server, no internet needed)
├── guide/                     8 chapters + prompts/
├── docs/assets/               dashboard screenshots from a real local run
└── .github/workflows/alfredo.yml   check + daily robot + Pages deploy
```

## Scheduled runs on GitHub

[`.github/workflows/alfredo.yml`](.github/workflows/alfredo.yml): a `check` job (typecheck + tests) on every push and pull request, and a `robot` job that runs daily at 09:00 UTC, on manual trigger and on pushes to `main`. It restores the history from the live dashboard, runs the robot, drafts bug reports, builds the dashboard, uploads `results/` and `reports/` as artifacts and deploys the dashboard to GitHub Pages. To enable it: **Settings → Pages → Source: GitHub Actions**.

The optional secret `ANTHROPIC_API_KEY` turns on AI bug report drafts. Without it the same step writes template-based drafts. It is never required for the run to pass.

## Design notes and limits

- **Demo targets only.** [saucedemo.com](https://www.saucedemo.com) (public demo credentials) and a few pages of [the-internet.herokuapp.com](https://the-internet.herokuapp.com). Load is light: 25 page loads a run, 2 at a time, once a day.
- **"Two servers" are simulated** with two accounts on one site, because the point is the dashboard showing real failures. In real use they would be two base URLs.
- **The demo run exits 0 on purpose** (`--exit-zero`): its target is broken by design. A real system should let a failing robot fail the job.
- **Read-only checks.** The robot logs in, opens pages, sorts, clicks and types into fields. It never submits an order.
- Not covered here, by design: visual regression, API tests, cross-browser runs. They are good next steps once functional checks are solid.

## License

[MIT](LICENSE) © Arthur Ribett Magalhães
