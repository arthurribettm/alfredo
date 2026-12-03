# 04 · Assertions that catch real regressions without flakiness

A QA robot lives or dies on trust. If it cries wolf twice, people stop reading the dashboard. If it stays green while the product is broken, it is worse than nothing. This chapter is about being right in both directions.

## Principle 1: wait for state, never for time

Do not write `sleep(3000)`. Every wait in the runner is **"until this is true, up to a limit"**:

- `waitFor` waits until the page's "I am ready" element is visible.
- Every key element waits for its first match to be visible before it is inspected.
- `expectUrl` waits for the URL to match, so slow redirects are not failures.

A fixed sleep is either too short (flaky) or too long (slow). A state-based wait is exactly as long as it needs to be.

## Principle 2: assert business facts, not decoration

A page can load and still be wrong. These are the checks that found real bugs in the demo target (all four are in `screens.config.json`, and the robot catches them on every run):

| Symptom | Assertion that catches it | Entry |
|---|---|---|
| Every product shows the same placeholder image | `"uniqueAttribute": "src"` on the product images | `inventory` |
| Sorting by price does not sort | After selecting `lohi`, the first price must be `$7.99` | `inventory-sort-price` |
| The last-name field loses what you type | After `fill`, the field's `value` must equal what was typed | `checkout-info` |
| Clicking a product opens a different product | `expectUrl` plus the product name on the next page | `product-link` |

None of these produce a console error or an HTTP 500. A robot that only checked "page loads" would have stayed green. That is why every screen gets automatic checks **and** its own business assertions.

Good business assertions:

- a **count**: "6 products", "at least 1 row"
- a **value after an action**: "the cart badge says 1"
- a **relation**: "images are unique", "first price is the lowest"
- the **destination** after a click: URL and heading

Bad ones: pixel positions, exact timestamps, text that marketing rewrites every week, the order of rows that have no defined order.

## Principle 3: console and network hygiene, with an explicit ignore list

Every screen automatically fails on:

- console errors and uncaught exceptions,
- network requests that fail or answer with HTTP 4xx/5xx.

Real sites also produce noise you cannot fix: analytics endpoints blocked in CI, a chat widget, a browser warning from a vendor script. The demo catalog has real examples:

```json
"ignoreConsoleErrors": ["Permissions policy violation: unload"],
"ignoreRequests": ["backtrace\\.io", "google-analytics\\.com", "optimizely\\.com"],
"acceptStatus": [404]
```

- `optimizely.com`: a third-party tracker on the-internet.herokuapp.com that cannot resolve inside some networks.
- `Permissions policy violation: unload`: a warning Chromium prints for a script on the demo site.
- `acceptStatus: [404]`: the demo shop is a single-page app on static hosting, so deep links answer 404 while the page renders perfectly. The `waitFor` selector is what proves the page works.

**Rules for the ignore list:**

1. Add an entry only after you have looked at the failure and decided it is not your product's problem.
2. Make the pattern as narrow as possible (a host, not `.*`).
3. Review the list every month. Delete what no longer applies.

## Principle 4: retries are a filter, and flaky is a label

`retries: 1` means a failing screen runs once more. If it passes on the second attempt it is reported as **PASS · flaky** (amber), not as a clean pass.

- Retries stop a one-second network glitch from waking someone up.
- The label keeps the glitch visible. A screen that is flaky three days in a row has a real problem: a race, a slow endpoint, a selector that matches two things.

Do not raise `retries` to make a flake go away. Fix it.

## Flake triage checklist

When a screen fails sometimes:

1. **Is the `waitFor` the last thing to appear?** Move it to the data, not the frame.
2. **Does an assertion depend on data that changes?** Use a stable record or assert a relation instead.
3. **Does the selector match more than one element?** The runner takes the first match; make the selector specific.
4. **Is a spinner or animation in the way?** Wait for the spinner to disappear by waiting for what comes after it.
5. **Is the server genuinely slow?** Look at `durationMs` in the run JSON. If it is slow every day, that is a finding, not noise.
6. **Is the test environment shared?** Another person's changes make robots flaky. Give the robot its own account and data.

## Principle 5: keep the robot read-only (mostly)

- Prefer screens and actions that do not change data. Logging in, opening, sorting, filtering and typing into a field are cheap and safe.
- When you must write (create an order, submit a form), use a dedicated test account and records the robot names itself, and clean up after.
- Never run a robot against production unless every step is read-only and you have agreed it with the system owner.

## Principle 6: be a polite visitor

Two screens at a time, one run a day, a real browser, no loops. Public practice sites exist for people to learn on; keep the load light.

## What the robot cannot see

It does not judge layout beauty, copy quality or "this feels slow". For visual regressions add screenshot comparison later, once the functional checks are solid. Start with correctness.

Next: [05 · Scheduling](05-scheduling.md)
