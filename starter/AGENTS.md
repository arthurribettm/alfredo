# Instructions for AI agents

A small robot that opens the screens of a web system in a real browser and checks them. You maintain the catalog of screens. You normally do not change the code.

People new to testing: start at [HANDOFF-FOR-TESTERS.md](HANDOFF-FOR-TESTERS.md) ([pt-BR](HANDOFF-FOR-TESTERS.pt-BR.md)).

## Structure

| Path | What it is | Edit it? |
|---|---|---|
| `screens.config.json` | The catalog: environments, login and one entry per screen | Yes, this is the work |
| `.env` | Passwords of the test accounts. Copy of `.env.example` | Only the person does |
| `src/types.ts` | Every field the catalog accepts | No |
| `src/runner.ts` | Opens one screen, runs its steps and checks, retries once | No |
| `src/run.ts` | Command line | No |
| `src/validate.ts`, `src/config.ts` | Reads and checks the catalog | No |
| `example/` | A tiny system to try the robot on | No |
| `results/` | Each run: JSON, daily CSV, screenshots of failures | Generated |
| `tasks/` | Step by step for the usual jobs | No |

## Commands

```bash
npm install && npx playwright install chromium
npm run example                   # in another terminal: the example system
npm run validate                  # checks the catalog, no browser
npm run screen -- order-list      # one screen
npm run module -- sales           # one module
npm run all                       # everything
npm run all -- --env test         # one environment (also works with screen and module)
npm run screen -- order-list --headed   # watch it
```

On Windows PowerShell, if scripts are blocked, use `npm.cmd` and `npx.cmd`.

Exit code: 0 all passed, 1 a screen has a defect or needs review, 2 the robot could not run.

## Rules

1. Run `npm run validate`, then the screen you touched, before saying it is done. Show the output.
2. A new check must be seen failing once: change the expected value, run, restore.
3. Every screen with steps needs `elements` or `expectUrl` that prove the result.
4. Prefer `data-testid`, ids and names. No positional or generated class selectors.
5. One module per entry, so people can run their part.

## Never

- Never put a password, token or real customer data in the catalog, the code or a commit. Use `env:NAME`.
- Never read or print the contents of `.env`.
- Never point the robot at production or at a system the person is not allowed to automate.
- Never add steps that create, delete, pay or send unless the person confirms the environment and data are disposable. A failed screen is tried twice, so the action can happen twice.
- Never make a failure pass by loosening a check or adding to `ignoreConsoleErrors`, `ignoreRequests` or `acceptStatus` without asking.
- Never guess a URL, a selector or a business rule. Ask.

## Tasks

- [Map the screens of a system](tasks/map-screens.md)
- [Add a screen](tasks/add-screen.md)
- [Write a detailed test from a recorded manual test](tasks/test-from-recording.md)
- [Find out why a screen failed](tasks/why-it-failed.md)
- [Update after a redesign](tasks/after-redesign.md)
