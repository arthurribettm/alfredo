# Prompt 01 · Inventory the screens

**When:** day 1, before you write any entry.
**Give Claude:** your manual regression script, a sitemap, a menu export, or a list of URLs. If you have a browser tool (for example Playwright MCP) mention it.

```text
I want to automate the regression of a web application with a config-driven robot
(see screens.config.json and guide/02-mapping-your-screens.md in this repository).

Input: <paste the manual regression script / list of URLs / menu structure here>

Task:
1. Produce a table of every screen the input mentions, with these columns:
   name (kebab-case), URL or click path, needs login (yes/no),
   what a user does there, business impact if broken (high/medium/low), tier (1/2/3).
2. Tier 1 = the business stops if it is broken. Tier 3 = nice to have.
3. Group screens that are the same template with different data (for example 20 report pages
   that share one layout) and say which single representative to automate first.
4. List what you could NOT determine and need from me (test accounts, test data, VPN, screens
   behind a feature flag).
5. Do not write catalog entries yet. Do not guess URLs that are not in the input.

Keep it to one table and a short list of questions.
```

**What good looks like:** 10 to 20 tier-1 rows, a short list of unknowns, no invented URLs.
