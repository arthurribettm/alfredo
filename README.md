[English](README.md) · [Português](README.pt-BR.md)

<img src="docs/assets/alfredo-icon.png" width="96" alt="Alfredo mascot">

# Alfredo

![CI](https://github.com/arthurribettm/alfredo/actions/workflows/alfredo.yml/badge.svg) ![MIT](https://img.shields.io/badge/license-MIT-blue.svg)

A Playwright and TypeScript test robot that answers one question before a release: can it ship?

There are two robots here:

- **For your own system, use [`starter/`](starter/).** It checks the screens and flows you list in a JSON catalog. [How](#use-it-on-your-own-system).
- **Harborline is the demo.** It adds business rule checks written in TypeScript. Harborline found 20 of 26 planted defects in a blind run.

This public version was made from scratch, with AI writing much of the code, to show the ideas behind the robot I built and run at work.

## See it live

**[Open the live dashboard](https://arthurribettm.github.io/alfredo/)** of the demo, rebuilt by GitHub Actions.

![The dashboard entrance: Alfredo says version 4.3 cannot ship and offers three choices](docs/assets/dashboard-v3/entry-en-desktop.png)

The demo is Harborline, a fictional system with 108 screens. In a blind run the robot found 20 of 26 planted defects. [How to run it and what that means](docs/demo.md).

## Use it on your own system

Copy the [`starter/`](starter/) folder anywhere. With Node.js 20.12 or newer:

```bash
npm install
npx playwright install chromium
cp .env.example .env    # test account
npm run example         # in another terminal: the example system
npm run all             # everything, with a report in results/report.html
npm run doctor          # if something fails: says what to fix
```

Then change the address and the screens in `screens.config.json`. [First steps](starter/README.md) · [from nothing to a routine](docs/use-it.md).

## What it can do

![How it works: Alfredo opens each screen from your list, works like a user, tries again when it fails, and decides whether the fault is in the product, in the robot, or needs a person. Then it writes the report.](docs/assets/how-it-works-en.png)

- An HTML report: what broke, expected, got, the screenshot and what changed since the last run.
- Several environments in one run, with the differences between them.
- Flows that create, find, edit and delete their own record, with a unique mark and cleanup even when the test fails.
- Runs by screen, module, environment or only what failed; in parallel, with a lock for screens that cannot run together.
- A summary to a webhook and an exit code that can stop a release.
- Schedules ready to edit: GitHub Actions and Windows Task Scheduler.
- An AI tool writes the entries from a recorded test, following [`AGENTS.md`](starter/AGENTS.md).

All of it is optional: with nothing configured it just opens the screens and checks them.

## How I use it at work

At work I built a private robot that covers more than 400 screens in three environments. It runs on a schedule on weekdays, tries a failed screen again, and keeps product defects apart from failures of the robot itself. Most of the code was written with AI, under my direction.

Nothing here comes from there: no company code, data or screens.

## Limits

- It only checks what is written. A green run does not mean the system has no defects.
- It is for web systems in a browser. A sign in that needs a code from a phone or a captcha is not handled.
- A failed screen is tried twice, so steps that create or send something can happen twice. Use test environments and disposable data.
- Cleanup does not run if the process is killed halfway. A record left behind has a name starting with `alfredo-`.
- The blind run used a fictional system and planted defects. It does not show how it would do on a real one.
- It is a reference project, not a product to install and forget. Only automate what you are allowed to.
