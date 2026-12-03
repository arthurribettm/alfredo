# 07 · Using Claude Code to write and maintain screen entries and tests

The production Alfredo was built with Claude Code and Playwright. The reason it was feasible to cover 100+ screens is that **an entry in the catalog is small, regular and verifiable**, which is exactly the kind of work an AI coding agent does well, as long as you give it the right context and check its work.

This chapter shows the working method and the actual prompts. They are in [`prompts/`](prompts/) so you can copy them.

## The loop

```text
 Ask Claude Code to draft  ──►  run the robot  ──►  read the real failure  ──►  fix  ──┐
        ▲                                                                              │
        └──────────────────────────  you review the diff  ◄────────────────────────────┘
```

Claude Code is useful because it can **run the robot and read the result**, not because it guesses selectors. Always let it close that loop.

## Set it up in two minutes

1. Install Claude Code and open it in the repository folder.
2. Give Claude Code the project's setup commands, conventions and safety rules in its project memory (for example, a local `CLAUDE.md` that you keep out of a public reference repository). Describe **your** system: base URLs, test account names (never passwords), and known quirks.
3. Optional but powerful: give it a browser to look at your application. For example with the Playwright MCP server (`claude mcp add playwright -- npx @playwright/mcp@latest`). Then it can open a screen, read the real DOM and propose selectors from what it sees.

## The prompts

| Prompt | When to use it |
|---|---|
| [01 · Inventory screens](prompts/01-inventory-screens.md) | Day 1. Turn the manual regression script or a sitemap into a tiered list. |
| [02 · Add a screen entry](prompts/02-add-screen-entry.md) | Every new screen. Produces one catalog entry and proves it works. |
| [03 · Diagnose a failure](prompts/03-diagnose-failure.md) | The morning dashboard is red. Product bug, robot problem or flake? |
| [04 · Update after a redesign](prompts/04-update-after-redesign.md) | The UI changed and many entries broke at once. |
| [05 · Bug report from a failure](prompts/05-bug-report-from-failure.md) | The failure is real. This is the prompt `scripts/triage.ts` uses. |
| [06 · Review the catalog](prompts/06-review-catalog.md) | Monthly. Finds weak assertions, duplicates and stale ignore entries. |

## Example session: adding a screen

```text
You:    Add the screen "checkout-info" (path /checkout-step-one.html, needs login).
        Follow guide/prompts/02-add-screen-entry.md.

Claude: I opened the page, found #first-name as the "loaded" signal and wrote an entry that
        fills the three fields and asserts each value. Running it on both environments...
        server-a: pass. server-b: FAIL "expected value Robot, found empty" on #last-name.

        I opened server-b by hand: typing in last name does nothing. I believe this is a real
        bug, not a bad selector, because the field exists and is enabled. I left the assertion
        as is. Want me to draft the bug report?
```

Two things to notice: Claude **ran** the entry on both environments, and it **did not weaken the assertion to make it pass**. The second one must be a standing rule: see below.

## Guardrails (include them in your project instructions)

1. **Never loosen an assertion just to make a test pass.** If a check fails, the report is "real bug", "selector changed" or "flaky", with evidence.
2. **Never add to `ignoreConsoleErrors` or `ignoreRequests` without showing the evidence** and asking.
3. **Never put a password, token or personal data in the repository.** Credentials use `env:NAME`.
4. **Never point the robot at production**, and never add steps that write or delete data unless asked.
5. **Always run the entry before saying it works**, on every environment it applies to.
6. **Review every diff.** The agent proposes, a human merges.

## What works well, what does not

Works well:

- drafting entries from a list of URLs, once it can see the pages,
- adding the same assertion across 30 entries,
- repairing selectors after a redesign (prompt 04), since it can re-run and verify,
- turning a failure plus a screenshot into a readable bug report,
- reviewing the catalog for weak spots.

Needs a human:

- deciding **which** screens and facts matter to the business,
- deciding if a failure is a product bug,
- anything involving real data, money or production access.

## AI inside the pipeline (optional)

`scripts/triage.ts` is the same idea in the nightly run. When `ANTHROPIC_API_KEY` is set it sends each failure (failed checks, console log, failed requests, screenshot) to the Claude API and writes a bug report draft to `reports/triage/<run>/`. Without the key it writes a template-based draft. In both cases it is a convenience: it never fails the run, and a human reads the draft before filing it.

```bash
npm run triage                                    # latest run
npm run triage -- --run results/run-<id>.json     # a specific run
```

Set `ANTHROPIC_MODEL` to choose the model.

Next: [08 · Rolling it out in a company](08-rolling-it-out.md)
