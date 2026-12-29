# 06 · The dashboard

The dashboard is what turns a robot into a team habit. If people have to dig through log files, they will not look. If the answer to "is everything OK this morning?" is one URL that loads instantly, they will.

![Dashboard](../docs/assets/dashboard.png)

## What it shows

- **Headline**: one badge, green or red, and the time of the run.
- **Summary cards**: screen checks, passed, defects, robot errors, not run, flaky, pass rate, individual checks passed.
- **Screens × environments matrix**: one row per screen, one column per server. Failed cells link to the failure details.
- **Failures**: for each, the failed checks with expected-versus-actual, the console errors and failed requests, and the **full-page screenshot** taken at the moment of failure.
- **History**: pass rate bars for the last N runs and a table of runs. Each bar and each row opens the full page of that run.

![A failure with its screenshot](../docs/assets/failure-detail.png)

The screenshot is the most valuable part. A developer can see the broken page in two seconds instead of reproducing it.

## How it is built

`npm run dashboard:shop` runs [`src/dashboard/build.ts`](../src/dashboard/build.ts):

```text
results/run-*.json  ─┐
results/screenshots ─┴─► site/
                          ├─ index.html           latest run
                          ├─ runs/<id>.html       one page per retained run
                          └─ history/             run JSON + screenshots (restored by the next build)
```

Design decisions worth copying:

- **Static HTML, no JavaScript framework, no server.** It can be hosted anywhere: GitHub Pages, IIS, a file share, an S3 bucket. Nothing to patch, nothing to keep alive.
- **Each run is a complete page.** A link to a failure from last Tuesday keeps working.
- **History travels with the site.** The build writes `history/` and the next pipeline run downloads it again ([chapter 05](05-scheduling.md)). On a persistent machine it is simply the `results/` folder.
- **All text is HTML-escaped.** Failure messages contain page content, and page content is untrusted.

The renderer is a single file, [`src/dashboard/render.ts`](../src/dashboard/render.ts). To change the look, edit the CSS string at the top. To add a section, add a function that returns an HTML string.

Create a PDF from the latest dashboard with `npm run report:pdf`; it writes `reports/dashboard.pdf`. The robot also writes a daily CSV at `results/YYYY-MM-DD.csv`, updating rows with the same screen and environment when you rerun it. For a chat integration, set `ALFREDO_WEBHOOK_URL`; the robot sends a JSON POST. Without a URL, it prints a dry-run summary.

## Reading it every morning (a 2-minute routine)

1. Open the dashboard. Green badge? Done.
2. Red? Open each failure. Decide in one minute: **product bug**, **robot problem** (selector, data) or **environment** (server down, deploy in progress).
3. Product bug: file it (chapter 07 shows how to draft it from the failure), link the run page.
4. Robot problem: fix the entry and run only that screen: `npm run robot -- --screen <name>`.
5. Amber (flaky) items: put them on the list of things to fix this week.

## Privacy

Screenshots show whatever the page shows. Use test accounts and test data. If your pages can show personal data, host the dashboard where only your team can read it (a private Pages site, an intranet folder, behind your company login), not on a public URL.

## Ideas to extend it

- A trend of `durationMs` per screen, to notice slowdowns before users do.
- A "first seen failing" column: compare against the previous run.
- A chat message with the headline and a link to the run page.
- Screenshot comparison for tier-1 screens, once functional checks are stable.

Next: [07 · Using Claude Code to write and maintain screen entries and tests](07-using-claude-code.md)
