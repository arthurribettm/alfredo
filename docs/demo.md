# Run the demo

[Back to the README](../README.md)

Harborline is a wholesale system with 108 screens in three environments. The robot runs against it and publishes a dashboard, in English and Portuguese, with what broke, what was expected, what it got and a screenshot.

```bash
npm ci
npx playwright install chromium
npm run harborline   # starts the three environments, runs the robot, shuts them down
npm run dashboard    # builds site/index.html
npm run score        # scores the frozen blind run against the answer key
```

**In a blind run it found 20 of 26 planted defects.** It also found 4 real problems nobody planted, and raised no false alarm on a build without the planted ones; it did raise one question about the specification, marked for review. It missed 6, and the dashboard says why.

Read that with care: Harborline is fictional and made with AI. One session built it and hid the defects, another session of the same model wrote the robot with the [specification](harborline-spec.md) and the running system to explore, without seeing the code or the list of defects. Planted defects do not show how it would do on a real system.

The blind run is kept unchanged in [`results-blind/`](../results-blind/README.md). To score a new one: `npm run score -- --run results/harborline/run.json`. Details: [robot report](part1b-report.md), [dashboard report](part2-report.md), [run format](run-format.md).

## Harborline, the test target

A fictional wholesale ERP, made to be tested: `npm run erp` opens it on its own. See the [specification](harborline-spec.md) and the [report](part1a-report.md).

![Harborline dashboard](assets/harborline/dashboard.png)
