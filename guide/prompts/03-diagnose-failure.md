# Prompt 03 · Diagnose a failure

**When:** the morning dashboard is red.
**Give Claude:** the run JSON (or the run page text) and the screenshot path.

```text
The robot reported failures in results/<run file>.json. Diagnose each failed screen.

For every failure:
1. Read the failed checks, the console errors, the failed requests, "attempts" and "flaky".
2. Open the screenshot (results/<screenshot path>) and describe what you see.
3. Classify it as exactly one of:
   - PRODUCT BUG: the page behaves wrongly for a user.
   - ROBOT PROBLEM: selector changed, wrong expected value, test data changed.
   - ENVIRONMENT: server down, deploy in progress, network.
   - FLAKE: race or timing, passes on retry.
4. Give the evidence for the classification in two or three lines (quote the check message).
5. Compare with the same screen in the other environment and with the previous run if it
   exists. Say whether this failure is new.
6. Suggest the smallest next step (file a bug, change the selector, re-run just this screen).

Rules: do not change any file. Do not loosen assertions. If the evidence is not enough to classify,
say "unclear" and say what I should check by hand.

Output: one short section per failed screen, then a three-line summary.
```

**What good looks like:** each failure has one class and quoted evidence; "unclear" is allowed and preferred over a guess.
