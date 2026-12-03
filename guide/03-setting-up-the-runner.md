# 03 · Setting up Playwright and the runner

Goal: from an empty machine to your first green (or informatively red) run in about 15 minutes.

## Requirements

- Node.js 20 or newer
- Git
- A test environment you are allowed to automate

## Install

```bash
git clone <this repository> my-alfredo
cd my-alfredo
npm ci                      # exact versions from package-lock.json
npx playwright install chromium
```

On Windows PowerShell, use `npm.cmd` and `npx.cmd` if your execution policy blocks `npm.ps1`.

On a fresh Linux machine or CI runner, add the system libraries too: `npx playwright install --with-deps chromium`.

## First run

```bash
npm run robot          # runs every screen in every environment
npm run dashboard      # builds site/index.html from results/
```

Open `site/index.html`. Or do both with `npm run demo` (it also keeps the exit code at 0, because the demo target has failures on purpose).

## What the runner does, step by step

For every `(environment, screen)` pair:

```mermaid
flowchart TD
  A[New isolated browser context] --> B[Open the URL]
  B -->|HTTP error or timeout| X[Record failure and stop this screen]
  B --> C[Wait for the waitFor selector]
  C -->|never visible| X
  C --> D[Run steps]
  D --> E[Check expectUrl]
  E --> F[Check key elements]
  F --> G[Console errors? Failed requests?]
  G --> H{Anything failed?}
  H -->|no| P[Pass]
  H -->|yes, retries left| A
  H -->|yes, no retries left| S[Full-page screenshot and fail]
```

- Every screen gets a **fresh browser context**, so one screen can never pollute another with cookies or state.
- Screens run **2 at a time** by default (`settings.concurrency`). Keep it low: the robot should not look like a load test.
- Every failed screen is retried once. If it passes on retry it is marked **flaky**, shown in amber in the dashboard. Chapter 04 explains how to fix flakes.
- The result is written to `results/run-<timestamp>.json`. Failure screenshots go to `results/screenshots/<run>/`.

## Command line

```text
npm run robot -- [options]

  --config <file>     Catalog file (default screens.config.json, or $ALFREDO_CONFIG)
  --env <names>       Comma-separated environments (default: all)
  --module <names>    Comma-separated modules (default: all)
  --screen <names>    Comma-separated screens (default: all)
  --out <dir>         Results directory (default: results)
  --headed            Show the browser (debugging)
  --exit-zero         Exit 0 even when screens fail
```

Exit codes: `0` all passed, `1` at least one screen failed, `2` the robot itself could not run (bad catalog, login failed, browser missing). Keep `1` and `2` separate in your alerting: "the product is broken" and "the robot is broken" are different pages for different people.

Screens can set a `module` in `screens.config.json`. Select one module, several modules, or named screens:

```bash
npm run robot -- --module shopping
npm run robot -- --module shopping,checkout
npm run robot -- --screen login-page,cart
```

`ALFREDO_MODULE=shopping` is the environment-variable form. With no selection, all screens run. Final statuses are `passed`, `flaky`, `defect`, `robot-error`, and `not-run`. A failed screen gets one retry by default. A pass on retry is `flaky`; a reproduced application failure is `defect`; selector, timeout, and setup failures are `robot-error`.

The runner upserts one row per screen and environment in `results/YYYY-MM-DD.csv`. Set `ALFREDO_WEBHOOK_URL` to POST the JSON summary; without it, the summary is printed as a dry run.

## Debugging one screen

```bash
npm run robot -- --screen checkout-info --env server-b --headed
```

Run one screen with the browser visible. If you need more, add `await page.pause()` temporarily in `src/runner.ts` or use Playwright's inspector with `PWDEBUG=1`.

## Settings reference

| Setting | Default | Notes |
|---|---:|---|
| `timeoutMs` | 15000 | Navigation, `waitFor` and each assertion. Raise for slow systems, do not raise to hide a flake. |
| `concurrency` | 2 | Parallel screens. |
| `viewport` | 1280×800 | Match what your users have. |
| `historyLimit` | 14 | Runs kept in the dashboard. |
| `ignoreConsoleErrors` | `[]` | Regexes. See chapter 04 before adding to it. |
| `ignoreRequests` | `[]` | Regexes for third-party noise (analytics, chat widgets). |
| `acceptStatus` | `[]` | Extra HTTP statuses accepted on page navigation. |

## Secrets

Never put passwords in the catalog for a real system. Use `"password": "env:SERVER_A_PASSWORD"` and set the variable:

- locally: `.env` is git-ignored; see [`.env.example`](../.env.example)
- GitHub Actions: repository secrets
- Windows Task Scheduler: a machine-level environment variable or a secret store your company already uses

## Keeping the robot healthy

```bash
npm run typecheck   # TypeScript
npm test            # unit tests, against a local fixture server (no internet needed)
```

Next: [04 · Assertions that catch real regressions without flakiness](04-assertions-without-flakiness.md)
