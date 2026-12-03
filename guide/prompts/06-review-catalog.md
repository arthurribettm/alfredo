# Prompt 06 · Review the catalog

**When:** once a month, and before presenting the dashboard to someone new.

```text
Review screens.config.json as a skeptical QA lead. Do not change anything: report only.

Look for:
1. Weak entries: screens with no "elements", or only elements that assert existence of a container
   and no business fact (a count, a value after an action, a relation, a destination).
2. Fragile selectors: positional (nth-child, long descendant chains), generated class names,
   text that marketing is likely to rewrite.
3. Slow or risky waits: "waitFor" selectors that appear early (page frame) instead of last (data).
4. Duplicates: entries that cover the same template and page with no extra value.
5. Settings smells: ignoreConsoleErrors / ignoreRequests / acceptStatus entries that are too broad,
   have no obvious reason, or no longer match anything in the last 10 runs in results/.
6. Coverage gaps: tier-1 screens from my inventory that are not in the catalog.
7. Environments: screens that only run in one environment without a reason.

Output: a table (entry, problem, suggested fix, effort S/M/L) sorted by impact, followed by the five
changes you would make first.
```

**What good looks like:** concrete entries named in the table, and no vague advice like "add more tests".
