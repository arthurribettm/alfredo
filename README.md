[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Alfredo mascot">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

A Playwright and TypeScript test robot that answers one question before a release: can it ship?

There are two robots here:

- **For your own system, use [`starter/`](starter/).** A small folder you copy and fill with your screens. [How](#use-it-on-your-own-system).
- **Harborline is the demo.** A robot written for one fictional system, with a dashboard. It shows what the idea can find; you do not copy it.

This public version was made from scratch, with AI writing much of the code, to show the ideas behind the robot I built and run at work.

## See it live

**[Open the live dashboard](https://arthurribettm.github.io/alfredo/)** of the demo, rebuilt by GitHub Actions.

![The dashboard entrance: Alfredo says version 4.3 cannot ship and offers three choices](docs/assets/dashboard-v3/entry-en-desktop.png)

![The problems page: the list of new problems beside the detail of one, with its screenshot](docs/assets/dashboard-v3/problems-en-desktop.png)

![The screens page: one square per screen, grouped by module, marked where there is a problem](docs/assets/dashboard-v3/screens-en-desktop.png)

## Run the demo

Harborline is a wholesale system with 108 screens in three environments. The robot runs against it and publishes a dashboard, in English and Portuguese, with what broke, what was expected, what it got and a screenshot.

```bash
npm ci
npx playwright install chromium
npm run harborline   # starts the three environments, runs the robot, shuts them down
npm run dashboard    # builds site/index.html
npm run score        # scores the frozen blind run against the answer key
```

**In a blind run it found 20 of 26 planted defects.** It also found 4 real problems nobody planted, and raised no false alarm on a build without the planted ones; it did raise one question about the specification, marked for review. It missed 6, and the dashboard says why.

Read that with care: Harborline is fictional and made with AI. One session built it and hid the defects, another session of the same model wrote the robot with the [specification](docs/harborline-spec.md) and the running system to explore, without seeing the code or the list of defects. Planted defects do not show how it would do on a real system.

The blind run is kept unchanged in [`results-blind/`](results-blind/README.md). To score a new one: `npm run score -- --run results/harborline/run.json`. Details: [robot report](docs/part1b-report.md), [dashboard report](docs/part2-report.md), [run format](docs/run-format.md).

### Harborline, the test target

A fictional wholesale ERP, made to be tested: `npm run erp` opens it on its own. See the [specification](docs/harborline-spec.md) and the [report](docs/part1a-report.md).

![Harborline dashboard](docs/assets/harborline/dashboard.png)

## Use it on your own system

Copy the [`starter/`](starter/) folder anywhere. It has a screen catalog with two examples, a tiny example system to try it on, and instructions for AI agents ([`AGENTS.md`](starter/AGENTS.md)). If someone on the team is new to testing, give them the [handoff for testers](starter/HANDOFF-FOR-TESTERS.md).

```bash
npm install
npx playwright install chromium
cp .env.example .env              # test account
npm run example                   # in another terminal: the example system
npm run screen -- order-list      # one screen
npm run module -- sales           # one module
npm run all                       # everything
npm run validate                  # checks the catalog without a browser
```

| Step | What you need |
|---|---|
| 1. Get the folder | Git, or the ZIP from GitHub |
| 2. Install | Node.js 20.12 or newer, access to download packages and Chromium |
| 3. Try the example | Two terminals |
| 4. Point it at your system | The address of a test environment, a test account, permission to automate it |
| 5. Choose the screens | Your manual test script or the menu, and someone who knows the business rules |
| 6. Write the entries | An AI coding tool, or a text editor and the browser developer tools |
| 7. Run it on a schedule | A machine that reaches the system and is on at that time, with Task Scheduler, cron or CI |
| 8. Act on failures | Someone who reads them and reports the bugs |

I left durations out: I have not measured them. Longer explanations are in the [guide](guide/README.md).

### How it reads a failure

| First try | Second try | Reported as |
|---|---|---|
| Passed | Not needed | Passed |
| Failed | Passed | Unstable: it passed on the retry, and stays flagged |
| Failed | Failed, the screen is wrong | Product defect, with a screenshot |
| Ambiguous failure | Failed again | Needs review, with evidence |
| Robot failure | Robot failure | Robot failure, counted separately from the product |

The rule for each case, and how the classifier did on 30 made-up failures: [how it works](docs/how-it-works.md). There you also find the smaller robot, which tests public practice sites.

## How I use it at work

At work I built a private robot that covers more than 400 screens in three environments. It runs on a schedule on weekdays, tries a failed screen again, and keeps product defects apart from failures of the robot itself. Most of the code was written with AI, under my direction.

Nothing here comes from there: no company code, data or screens.

## Limits

- It only checks what is written. A green run does not mean the system has no defects.
- It is for web systems in a browser. A sign in that needs a code from a phone or a captcha is not handled.
- A failed screen is tried twice, so steps that create or send something can happen twice. Use test environments and disposable data.
- The starter has no dashboard: it gives terminal output, JSON, a daily CSV and screenshots of failures.
- The blind run used a fictional system and planted defects. It does not show how it would do on a real one.
- It is a reference project, not a product to install and forget. Only automate what you are allowed to.
