# Write a detailed test from a recorded manual test

The person does the test by hand once, with the browser recording. You turn the recording into a catalog entry.

## Record (the person)

```bash
npx playwright codegen http://localhost:4599
```

Use the address of your test system. Do the test slowly, then copy the code from the recorder window. Also write in one or two sentences what must be true at the end.

**The recording contains everything you typed, including the password.** Delete it from the code before pasting it anywhere.

## Convert (the AI)

Ask for the recording and the expected result if you do not have both. Then:

1. Drop the login lines: `auth` already signs in, set `"login": true`.
2. The first page after login becomes `path`. Pick a `waitFor` that shows up when it has loaded.
3. Each action becomes a step: `click`, `fill`, `select`, `press` or `check` (a checkbox), with a CSS or Playwright selector such as `#id`, `[data-testid=x]` or `role=button[name="Save"]`. `getByRole('button', { name: 'Save' })` in the recording is `role=button[name="Save"]`.
4. The expected result becomes `expect` and `expectNone` steps, `elements` and `expectUrl`. A recording only has actions: without this the test proves nothing.
5. Something that must be true in the middle of the flow is an `expect` step right there. `elements` are checked after all steps.
6. If the flow creates, deletes, pays or sends something, stop and confirm that the environment and data are disposable. A failed screen is tried twice.
   If it creates a record, replace the name the person typed with `{{mark}}` (also inside selectors) and add `cleanup`, the steps that delete it. Its first click must have `{{mark}}` in the selector. See `customer-record` in `screens.config.json`.
7. Run `npm run validate` and `npm run screen -- <name>`. Then change one expected value, see it fail, restore it.

Finish by saying which parts of the manual test the entry does **not** check.
