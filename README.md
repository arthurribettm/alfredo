[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Alfredo mascot">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

A Playwright and TypeScript test robot that answers one question before a release: can it ship? This public version was made from scratch, with AI writing much of the code, to show the ideas behind the robot I built and run at work.

![The dashboard entrance: Alfredo says version 4.3 cannot ship and offers three choices](docs/assets/dashboard-v3/entry-en-desktop.png)

It runs against Harborline, a wholesale system with 108 screens in three environments, then publishes a dashboard, in English and Portuguese, with what broke, what was expected, what it got and a screenshot.

**In a blind run it found 20 of 26 planted defects.** It also found 4 real problems nobody planted, and raised no false alarm on a build without the planted ones; it did raise one question about the specification, marked for review. It missed 6, and the dashboard says why.

Read that with care: Harborline is fictional and made with AI. One session built it and hid the defects, another session of the same model wrote the robot with the [specification](docs/harborline-spec.md) and the running system to explore, without seeing the code or the list of defects. Planted defects do not show how it would do on a real system.

```bash
npm ci
npx playwright install chromium
npm run harborline   # starts the three environments, runs the robot, shuts them down
npm run dashboard    # builds site/index.html
npm run score        # scores the frozen blind run against the answer key
```

The blind run is kept unchanged in [`results-blind/`](results-blind/README.md). To score a new one: `npm run score -- --run results/harborline/run.json`. Details: [robot report](docs/part1b-report.md), [dashboard report](docs/part2-report.md), [run format](docs/run-format.md).

**[Open the live dashboard](https://arthurribettm.github.io/alfredo/)**, rebuilt by GitHub Actions.

![The problems page: the list of new problems beside the detail of one, with its screenshot](docs/assets/dashboard-v3/problems-en-desktop.png)

![The screens page: one square per screen, grouped by module, marked where there is a problem](docs/assets/dashboard-v3/screens-en-desktop.png)

## How it reads a failure

| First try | Second try | Reported as |
|---|---|---|
| Passed | Not needed | Passed |
| Failed | Passed | Unstable: it passed on the retry, and stays flagged |
| Failed | Failed, the screen is wrong | Product defect, with a screenshot |
| Ambiguous failure | Failed again | Needs review, with evidence |
| Robot failure | Robot failure | Robot failure, counted separately from the product |

The rule for each case, and how the classifier did on 30 made-up failures: [how it works](docs/how-it-works.md). There you also find the smaller robot, which tests public practice sites.

## Harborline, the test target

A fictional wholesale ERP, made to be tested: `npm run erp` opens it on its own. See the [specification](docs/harborline-spec.md) and the [report](docs/part1a-report.md).

![Harborline dashboard](docs/assets/harborline/dashboard.png)

## Where it comes from

At work I built a private robot that covers more than 400 screens in three environments. This one was made from scratch to show the same ideas, with no company code, data or screens.

It is a reference project, not a product to install and forget. To try it on your own system, start with the [guide](guide/README.md), use test accounts, and only automate what you are allowed to.
