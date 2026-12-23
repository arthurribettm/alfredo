# 08 · Rolling it out in a company

The technical part is a weekend. The part that decides whether the robot survives is people. This chapter is a plan for the first 30 days.

## Getting buy-in

### Who you need

- **QA lead or the person who runs the manual script.** They know which screens matter. Make them the owner of the catalog, not the audience of a demo.
- **A developer** willing to add `data-testid` attributes and fix a real bug the robot finds.
- **A manager** who cares about release speed or risk. They only need one number (below).
- **Whoever owns the test environment.** Agree on the robot's account, schedule and data before the first run, not after the first incident.

### The pitch (use this structure)

> Every release, we spend **X hours** repeating the same checks by hand. I want to automate the first **10 screens** this month. A robot will run them every morning on both servers and publish a dashboard. If it works, we get X hours a week back and we find regressions the next day instead of the next release. Cost: about **a week** of my time and no new licences. If it does not work, we have lost a week and keep the manual script.

Key points: it is **small** (10 screens), **cheap** (open source, one week), **safe** (read-only, test environment) and **reversible**.

### Objections you will hear

| Objection | Answer |
|---|---|
| "Automation is brittle." | True when badly built. Chapter 04: waits on state, narrow selectors, retries with a flaky label, an explicit ignore list. |
| "It will replace QA." | It replaces the repetitive script, so QA spends time on exploratory testing. QA owns the catalog. |
| "We have no time." | The robot starts paying back after about 2 to 10 weeks (chapter 01). Start with the screens that cost the most time. |
| "What about security?" | A dedicated low-privilege test account, secrets in the secret store, nothing in the repository, test data only. |
| "We tried test automation once and it died." | It usually dies from nobody owning it and no visible results. The dashboard and the owner are the answer. |

## The first 30 days

| Week | Goal | Done when |
|---|---|---|
| 0 | Agree scope, environment, account, owner. Run the robot on a demo target to learn it. | Written yes from the environment owner. |
| 1 | **10 tier-1 screens** in the catalog, one environment. Login working. | `npm run robot` runs green 5 days in a row. |
| 2 | Second environment. Scheduled daily. Dashboard published where the team can reach it. | The team opens the dashboard on their own. |
| 3 | Add business assertions. Break things on purpose to prove the robot catches them. Fix flakes. | Zero flaky screens. |
| 4 | Find and report real bugs. Measure hours saved. Show the result. | One-page report delivered. |

Then grow: 10 more screens per sprint, ordered by tier, following [chapter 02](02-mapping-your-screens.md).

## Measuring hours saved

Measure **before** you automate. A number nobody recorded is a number nobody believes.

1. **Baseline.** For the next two release rounds, ask the person running the manual script to time it, and note how many times a week it runs (including hotfixes and quick checks).
2. **Coverage.** Which of those manual steps are now covered by the robot? Hours saved is only the covered share, not the whole round.
3. **Compute.**

```bash
npm run roi -- --hours 3.5 --runs 2        # hours per manual run x runs per week
```

4. **Keep a running log** with the date, what ran, how long the human would have taken, and anything the robot caught that a human might have missed.

A simple tracking table:

| Month | Manual rounds avoided | Hours per round | Hours given back | Regressions caught early |
|---|---:|---:|---:|---:|
| Month 1 | 8 | 3.5 | 28 | 3 |
| Month 2 | 6 | 3.5 | 21 | 2 |

(The numbers are examples. Use yours.)

Also track **what the robot found**: a bug caught the morning after a deploy instead of at the next release is worth more than the hours. Write each one down in a sentence. Those sentences are what convince a skeptical manager.

## The one-page report (for the end of month 1)

1. **Problem**: manual regression, X hours per round, N rounds per week.
2. **What we built**: N screens, 2 servers, daily, dashboard link.
3. **Result**: hours given back, regressions caught, pass rate trend (a screenshot of the dashboard).
4. **What it cost**: person-days, licences (none).
5. **Next**: the next 10 screens, owner, date.

## Keeping it alive

- **One named owner**, and a backup.
- **Treat a red dashboard as a team problem**, not QA's.
- **A fix budget**: a few hours per sprint for selectors and flakes. Without it, the robot decays.
- **Review the ignore list and the catalog monthly** (prompt 06).
- **Add a screen to the catalog as part of the definition of done** for new features.

That is the whole loop: map, automate, schedule, publish, measure, repeat.
