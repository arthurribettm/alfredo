# Prompt 02 · Add a screen entry

**When:** every new screen.
**Give Claude:** the screen name, path and whether it needs login. It reads `AGENTS.md` or `CLAUDE.md` for the rules, when there is one.

```text
Add one screen to screens.config.json.

Screen: <name>
Path: <path>
Needs login: <yes/no>
What matters on this screen for the business: <one or two sentences>

Follow guide/02-mapping-your-screens.md. Specifically:
1. Open the page (browser tool if available, otherwise ask me for the HTML) and look at the real DOM.
2. Pick a "waitFor" selector that appears LAST, preferring data-testid, stable ids, then semantic
   selectors. No positional or generated-class selectors.
3. Add 2 to 4 key elements that assert business facts (count, value after an action,
   uniqueness, destination URL). Add "steps" only if the fact needs an action.
4. Write ONE entry. Do not change code, settings or other entries.
5. Run it:  npm run screen -- <name>  (in the starter/ folder)  or  npm run robot -- --screen <name>
   on every environment it applies to, and show me the output.
6. Break it on purpose (change one expected value), run again, confirm it fails with a clear
   message, then restore it.
7. If a check fails on one environment and passes on another, do NOT weaken the assertion.
   Tell me what you think it is: real bug, selector problem, flake. Give the evidence.
8. Never add to ignoreConsoleErrors / ignoreRequests / acceptStatus without asking me first.

Finish with: the entry, the two runs, and one sentence on how confident you are.
```

**What good looks like:** one JSON entry, a passing run, a deliberately failing run, and no changes elsewhere.
