<img src="docs/assets/alfredo-icon.png" width="96" alt="Alfredo mascot">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

Alfredo is my reference Playwright robot. It checks public practice sites, retries failed screens, saves evidence, and builds a dashboard. I wrote this repo from scratch; it is a small example of the ideas behind my production version.

![Dashboard](docs/assets/dashboard.png)

[Live dashboard](https://arthurribettm.github.io/alfredo/), rebuilt by GitHub Actions on every run.

## Run it

```bash
npm ci
npx playwright install chromium
npm run robot
npm run dashboard
```

Open `site/index.html`. The sample catalog uses SauceDemo and the-internet.herokuapp.com. The `problem_user` account on SauceDemo is expected to produce defects.

Run a module, several modules, or selected screens:

```bash
npm run robot -- --module shopping
npm run robot -- --module shopping,checkout
npm run robot -- --screen login-page,cart
```

Set `ALFREDO_MODULE=shopping` to select a module through the environment. A full run is the default. Each run updates `results/YYYY-MM-DD.csv`; `npm run report:pdf` builds the dashboard and saves `reports/dashboard.pdf`. Set `ALFREDO_WEBHOOK_URL` to send the run summary as JSON. Without it, the summary is printed to the console.

## The production version

I built Alfredo at work to handle regression checks for a business application. A full run covers more than 100 screens in about 90 minutes, across four environments: three staging environments and one local environment. The codebase has about 11,000 lines of TypeScript, 34 test files, and five custom reporters.

It runs on Windows Task Scheduler on weekdays. Operators can run one module, several modules, a list of screens, or the full suite. Each failed screen is retried once. Reproduced application failures become product defects; robot failures get their own status and do not count against the product. "Not run" is separate from "failed."

Every defect has screenshot evidence. Each run produces an HTML report, a PDF, a team spreadsheet updated by matching column headers, and a chat summary. Re-running on the same day updates the same spreadsheet. The internal site and PDF use seasonal themes. Credentials stay in the operating system credential vault and never appear in logs. Releases are packaged from an explicit file list.

## Why I built this

I wanted a repeatable way to check screens people use every day and to give the team clear evidence when something broke. This public repo lets me explain the approach with code that anyone can run against practice sites.

## Limitations

This is a small reference project, not the production system. Its catalog covers a handful of public demo pages, and its reports and exports are intentionally simpler. Use test accounts, review screenshots before sharing them, and adapt the checks to a site you are allowed to automate.

## Guide

The [guide](guide/README.md) explains how to map screens, write checks, schedule runs, and read the dashboard.
