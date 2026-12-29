<img src="docs/assets/alfredo-icon.png" width="96" alt="Alfredo mascot">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

A Playwright and TypeScript test robot that tells a product defect apart from its own failure.

It opens each screen, repeats the ones that fail, saves a screenshot as evidence, and publishes a dashboard. I wrote this public version from scratch, against practice sites, to show the ideas behind the robot I built and run at work.

![Dashboard](docs/assets/dashboard.png)

**[Open the live dashboard](https://arthurribettm.github.io/alfredo/)**, rebuilt by GitHub Actions on every run.

**The red results are deliberate:** SauceDemo plants defects in its `problem_user` account, and the robot is there to find them.

## How it reads a failure

| First try | Second try | Reported as |
|---|---|---|
| Passed | Not needed | Passed |
| Failed | Passed | Unstable: it passed on the retry, and stays flagged |
| Failed | Failed, the screen is wrong | Product defect, with a screenshot |
| Ambiguous failure | Failed again | Needs review, with evidence |
| Robot failure | Robot failure | Robot failure, counted separately from the product |

The classifier uses the stage and evidence recorded by each check. A failed assertion or an unaccepted HTTP error is a defect; timeouts, navigation errors, missing controls, and unexpected exceptions need review because the cause may be the product or the automation. A closed or crashed browser or page, invalid selector, or invalid step configuration is a robot error. An explicitly accepted HTTP error passes only when the loaded marker appears; otherwise it needs review. This classification is a starting point, not a diagnosis.

### Evaluation

`npm run eval` runs 30 end-to-end cases (`eval/cases.json`) through `runScreen` against a local HTTP server and compares the current classifier with the earlier keyword-matching rule:

| Classifier | Overall accuracy | Hidden defects (`defect` -> `robot-error`) | Defects kept visible (`defect` or `needs-review`) |
|---|---:|---:|---:|
| Current classifier | 25/30 (83.3%) | 0/13 | 13/13 |
| Legacy keyword rule | 20/30 (66.7%) | 5/13 | 8/13 |

The keyword rule had no `needs-review` state, so it could not match the three cases with that label. The hidden-defect column is the fairer comparison.

Expected labels were decided from each fixture's behavior before running the classifier (covering slow pages, removed buttons, error text containing "timeout", accepted 404 routes, console errors, flaky retries, invalid selectors, and closed/crashed browser tabs). The five remaining mismatches in the current classifier stay visible rather than tuned away: four missing-element/blank-screen timeouts route conservatively to `needs-review` (three defects and one stale selector), and one connection-refused navigation is promoted from `needs-review` to `defect` because the failed navigation also trips the network listener. CI runs `npm run eval` and fails if any baseline-passing case regresses or any hidden defect appears.

**Limit:** these 30 cases are synthetic fixtures built inside this repository; they catch regressions in the classification logic, not proof of accuracy on real production systems.

Playwright is used as a library so the runner can control browser sessions and reuse login state while keeping the screen catalog, retries, evidence, and reports in its own workflow. This also lets the same runner test multiple environments without requiring a separate Playwright test for every screen.

Each defect opens to the failed check beside its screenshot:

![Detail of a failed product list: every product shows the same photo](docs/assets/failure-detail.png)

## Run it

```bash
npm ci
npx playwright install chromium
npm run robot
npm run dashboard
```

Open `site/index.html`. The sample catalog uses SauceDemo and the-internet.herokuapp.com.

Run a module, several modules, or selected screens:

```bash
npm run robot -- --module shopping
npm run robot -- --module shopping,checkout
npm run robot -- --screen login-page,cart
```

Set `ALFREDO_MODULE=shopping` to select a module through the environment. A full run is the default. Each run updates `results/YYYY-MM-DD.csv`; `npm run report:pdf` builds the dashboard and saves `reports/dashboard.pdf`. Set `ALFREDO_WEBHOOK_URL` to send the run summary as JSON. Without it, the summary is printed to the console.

## Harborline, the test target

A fictional wholesale ERP to run the robot against: `npm run erp`. See the [specification](docs/harborline-spec.md) and the [report](docs/part1a-report.md). The robot does not test it yet.

![Harborline dashboard](docs/assets/harborline/dashboard.png)

## The production version

I built Alfredo at work to handle regression checks for a business application. A full run covers more than 400 screens across three environments.

It runs on Windows Task Scheduler on weekdays. Operators can run one module, several modules, a list of screens, or the full suite. Each failed screen is retried once. Reproduced application failures become product defects; robot failures get their own status and do not count against the product. "Not run" is separate from "failed."

Every defect has screenshot evidence. Each run produces an HTML report, a PDF, a team spreadsheet updated by matching column headers, and a chat summary. Re-running on the same day updates the same spreadsheet. The internal site and PDF use seasonal themes. Credentials stay in the operating system credential vault and never appear in logs. Releases are packaged from an explicit file list.

## Why I built this

I wanted a repeatable way to check screens people use every day and to give the team clear evidence when something broke. This public repo lets me explain the approach with code that anyone can run against practice sites.

## Limitations

This is a small reference project, not the production system. Its catalog covers a handful of public demo pages, and its reports and exports are intentionally simpler. Use test accounts, review screenshots before sharing them, and adapt the checks to a site you are allowed to automate.

## Guide

The [guide](guide/README.md) explains how to map screens, write checks, schedule runs, and read the dashboard.
