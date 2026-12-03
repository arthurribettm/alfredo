# 01 · Why and when: the ROI math

An end-to-end QA robot is worth building when a human repeats the same regression script often enough that the repetition costs more than the robot. This chapter gives you the formula, a table to plug your numbers into, and the cases where you should not build one.

## The formula

```text
hours given back per week = hours per manual run × manual runs per week
hours given back per year = hours per week × working weeks (46 is a safe default)
payback (weeks)           = hours to build the first version ÷ hours given back per week
```

"Manual run" means one full pass of the regression script: every release candidate, every hotfix, every "can someone quickly check that nothing broke on server B?".

Count the runs you really do, not the ones the process says you do. Hotfix rounds and "quick checks" are usually where the hours hide.

## Calculator table

Assumes **40 hours to build and stabilise the first version** (about one focused week), 46 working weeks per year.

| Hours per manual run | Runs per week | Hours back per week | Hours back per year | Payback |
|---:|---:|---:|---:|---:|
| 1.0 | 1 | 1.0 | 46 | 40 weeks |
| 2.0 | 2 | 4.0 | 184 | 10 weeks |
| 3.5 | 2 | 7.0 | 322 | 5.7 weeks |
| 3.5 | 5 | 17.5 | 805 | 2.3 weeks |
| 4.0 | 5 | 20.0 | 920 | 2.0 weeks |
| 3.5 | 9 | 31.5 | 1,449 | 1.3 weeks |

For scale: the production robot this guide is based on replaced a 3 to 4 hour manual round and gave back more than 30 hours a week to the team. At 3.5 hours per round, that is a bit more than eight rounds a week once you count every release, hotfix and server.

Run your own numbers:

```bash
npm run roi -- --hours 3.5 --runs 2
npm run roi -- --hours 3.5 --runs 2 --rate 25 --build 40   # adds money value and payback
```

## What the formula leaves out

The hours are the easy number to sell, but they undersell the robot:

- **Feedback time.** A manual round finds a regression days after the change. A daily robot finds it the next morning, when the diff is still small.
- **Consistency.** People skip steps when they are tired or rushed. The robot walks every screen, every time.
- **Coverage on both servers.** Checking two servers by hand usually means checking one carefully and the other "quickly". The robot treats them the same.
- **Evidence.** Every failure comes with a screenshot, the console log and the failed request. Fewer "works on my machine" conversations.
- **People time spent on better work.** Exploratory testing, edge cases, talking to users, the things only humans do well.

## When to build one

Build it when most of these are true:

- [ ] The same regression script is run by hand at least weekly.
- [ ] A round takes an hour or more.
- [ ] The application has a stable test environment (or two) with test accounts and test data you control.
- [ ] Most screens are reachable by URL, or by a short and predictable click path.
- [ ] A broken page is expensive: customers, audits, deadlines or a long fix-and-redeploy cycle.

## When not to build one

- **The UI is rewritten every few weeks.** You would spend the saved hours repairing selectors. Wait until it settles, or only cover the parts that do not move.
- **You have fewer than about 10 screens that rarely change.** A checklist is cheaper.
- **There is no safe environment.** A robot that clicks "delete" on production data is worse than no robot. Do not point it at production unless every step is read-only.
- **The real risk is in business logic, not the UI.** Then you need API and unit tests first. A UI robot is a safety net over the whole system, not a replacement for them.

## What the robot is not

It does not replace QA. It replaces the repetitive part of QA. In the first weeks you will spend time on the robot itself (selectors, test data, ignore lists). That time comes back, and chapter 08 shows how to measure it so you can prove it.

Next: [02 · Mapping your screens into the catalog](02-mapping-your-screens.md)
