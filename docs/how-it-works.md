# How Alfredo works

[Back to the README](../README.md)

The classifier uses the stage and evidence recorded by each check. A failed assertion or an unaccepted HTTP error is a defect; timeouts, navigation errors, missing controls, and unexpected exceptions need review because the cause may be the product or the automation. A closed or crashed browser or page, invalid selector, or invalid step configuration is a robot error. An explicitly accepted HTTP error passes only when the loaded marker appears; otherwise it needs review. This classification is a starting point, not a diagnosis.

## Evaluation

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

![Detail of a failed product list: every product shows the same photo](assets/failure-detail.png)

## The smaller robot, for public sites

The first version of the robot checks a catalog of screens on SauceDemo and the-internet.herokuapp.com. **The red results are deliberate:** SauceDemo plants defects in its `problem_user` account.

```bash
npm run robot
npm run dashboard:shop
```

Open `site/index.html`. Run a module, several modules, or selected screens:

```bash
npm run robot -- --module shopping
npm run robot -- --module shopping,checkout
npm run robot -- --screen login-page,cart
```

Set `ALFREDO_MODULE=shopping` to select a module through the environment. A full run is the default. Each run updates `results/YYYY-MM-DD.csv`; `npm run report:pdf` builds the dashboard and saves `reports/dashboard.pdf`. Set `ALFREDO_WEBHOOK_URL` to send the run summary as JSON. The code of the smaller robot is in [`starter/src/`](../starter/src/), the same you copy to [use it on your own system](../README.md#use-it-on-your-own-system).
