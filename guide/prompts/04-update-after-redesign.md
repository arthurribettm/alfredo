# Prompt 04 · Update entries after a redesign

**When:** the application's UI changed and many entries fail at once.
**Give Claude:** a description of what changed (a release note, a PR link, or "the header and the buttons were redesigned").

```text
The UI changed: <what changed>. Many catalog entries now fail.

1. Run:  npm run all  (in the starter/ folder)  or  npm run robot -- --exit-zero
   and list the failing screens grouped by the failed check (selector missing, text changed, URL changed).
2. For each group, look at the real pages (browser tool if available) and find what replaced the old
   selector or text.
3. Change ONLY screens.config.json. Fix selectors and expected texts.
4. For each fix, tell me if it is a pure rename (same behaviour) or a behaviour change.
   Behaviour changes are NOT yours to adapt silently: list them for me and leave those entries failing.
5. Prefer selectors that survive the next redesign (data-testid, ids, roles). If the page has none,
   list the elements where we should ask developers to add data-testid.
6. Re-run until every pure-rename fix passes. Show me the final run summary.

Rules: never loosen an assertion to make it pass, never touch ignore lists, never edit src/.
```

**What good looks like:** a diff limited to `screens.config.json`, a list of behaviour changes for a human, and a list of `data-testid` requests for developers.
