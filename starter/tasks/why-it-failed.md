# Find out why a screen failed

Follow [prompt 03](https://github.com/arthurribettm/alfredo/blob/main/guide/prompts/03-diagnose-failure.md). If you cannot open the link, ask the person to paste it.

In this folder: the run is the newest `results/run-*.json`. To see it happen: `npm run screen -- <name> --headed`.

What the status already tells you: `defect` a check on the screen failed twice; `flaky` it passed on the second try; `needs-review` the evidence is not clear; `robot-error` the browser or the configuration failed, not the system.
