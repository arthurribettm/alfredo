# Build your own Alfredo

A step-by-step guide to building an autonomous end-to-end QA robot: a catalog of screens, a Playwright runner, a scheduler, a dashboard, and Claude Code as your pair programmer.

Read it in order the first time. Every chapter ends with a link to the next.

| # | Chapter | You will learn |
|--:|---|---|
| 01 | [Why and when](01-why-and-when.md) | The ROI math, a calculator table, and when **not** to build one. |
| 02 | [Mapping your screens into the catalog](02-mapping-your-screens.md) | How to inventory screens and write catalog entries. Adding a screen = adding one entry. |
| 03 | [Setting up Playwright and the runner](03-setting-up-the-runner.md) | Install, first run, what the runner does for every screen. |
| 04 | [Assertions without flakiness](04-assertions-without-flakiness.md) | Checks that catch real regressions and keep people's trust. |
| 05 | [Scheduling](05-scheduling.md) | GitHub Actions cron, and Windows Task Scheduler for on-prem systems. |
| 06 | [The dashboard](06-the-dashboard.md) | What it shows, how it is built, how to read it every morning. |
| 07 | [Using Claude Code](07-using-claude-code.md) | Prompts to write and maintain entries and tests, with guardrails. |
| 08 | [Rolling it out in a company](08-rolling-it-out.md) | Buy-in, the first 10 screens, measuring hours saved. |

Prompt library: [`prompts/`](prompts/).

> The code in this repository is a from-scratch reference implementation written for this guide. It does not contain any code from the production system the story is based on.
