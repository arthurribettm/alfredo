# Handoff for testers

[Português](HANDOFF-FOR-TESTERS.pt-BR.md)

For someone in their first weeks of testing. You do not need to know how to program.

## What the robot does

It opens each screen in the list in a real browser, signs in, does the actions you described and checks what you said must be there. If something fails it tries once more, saves a picture and tells you which check failed.

It only checks what is written in the list. A green result does not mean the screen is correct, it means those checks passed. You still test by hand.

| Word | Meaning |
|---|---|
| Screen | One entry in `screens.config.json` |
| Module | A group of screens, such as `sales` |
| Environment | One installation of the system, such as test or staging |
| Selector | The address of a button or field inside the page |

## First day

1. Ask your lead for: the address of the test environment, a test account, and which module is yours.
2. Install [Node.js](https://nodejs.org) (20.12 or newer) and an AI coding tool that your company allows.
3. Open a terminal in this folder and run:
   ```bash
   npm install
   npx playwright install chromium
   ```
   On Windows, if PowerShell refuses, write `npm.cmd` and `npx.cmd`.
4. Copy `.env.example` to `.env`.
5. Try it on the example, to see it working before touching the real system. In one terminal: `npm run example`. In another: `npm run all`. You should see 2 passed.
6. Open `screens.config.json` next to the example and find where "3 orders listed" comes from. On the same line, change `"count": 3` to `"count": 4` (the description text does not change the test), run `npm run screen -- order-list`, read the failure, change it back.

## Record a manual test and turn it into a script

1. Write the test first: where it starts, what you do, what must be true at the end.
2. Do it once by hand. If it does not work by hand, report that and stop.
3. Run `npx playwright codegen <address of the test system>`, do the test again, copy the code it wrote.
4. **Remove the password from that code.** It records everything you type.
5. Give your AI tool the code and the expected result, and say: "follow tasks/test-from-recording.md".
6. Watch it run: `npm run screen -- <name> --headed`.
7. Read the entry it wrote. If you cannot explain a line, ask the AI. Then ask a person.

## Checklist before delivering

- [ ] `npm run validate` says the catalog is OK.
- [ ] The screen passes 5 times in a row.
- [ ] I broke a check on purpose and saw it fail with a message I understand.
- [ ] The checks prove the result, not only that the page opened.
- [ ] No password, token or real customer data in the files.
- [ ] The test can run again without cleaning anything by hand.
- [ ] I wrote down what the test does not cover.

## When a screen fails

1. Open the picture in `results/screenshots/`.
2. Do the same thing by hand.
3. Broken by hand too: it is a bug. Report it with the steps, what you expected, what happened and the picture.
4. Works by hand: the test is probably out of date. Follow [tasks/why-it-failed.md](tasks/why-it-failed.md).

Do not make a red test green by deleting the check.

## When to call someone

- Sign-in fails and your password works by hand elsewhere.
- Many screens fail at the same time.
- The test would create, delete, pay or send something and you are not sure the data is disposable.
- You are not sure whether what you see is a bug or the rule of the business.
- The only address you have is production, or you do not know if you may automate that system.
- The AI wants to change files in `src/`.
- You tried for 30 minutes and still do not understand. Bring what you tried.

Screenshots and results can show real data. Do not paste them into a tool your company has not approved.
