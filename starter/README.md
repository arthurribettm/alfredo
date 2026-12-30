[English](README.md) · [Português](README.pt-BR.md)

# First steps

You need Node.js 20.12 or newer. In this folder:

```bash
npm install
npx playwright install chromium
cp .env.example .env    # test account
npm run example         # in another terminal: the example system
npm run all             # then open results/report.html
```

Something failed? `npm run doctor` says what to fix. On Windows PowerShell, if scripts are blocked, use `npm.cmd` and `npx.cmd`.

## Break a check on purpose

A check that never fails proves nothing. Open `http://localhost:4599/defect/on`, run `npm run all`, read the report, then open `/defect/off` and run `npm run failed`. For your own screens: change one expected value, see it fail, restore it.

## Take the password out of a recording

`npx playwright codegen <address>` writes down everything you type, **including the password**. Delete the login lines before you paste the code anywhere: the robot signs in by itself with the account in `.env`. Then give the recording to an AI tool with [tasks/test-from-recording.md](tasks/test-from-recording.md).

## Your system

Change `baseUrl`, `auth` and `screens` in `screens.config.json`. Use a test environment and a test account you are allowed to automate. Every command and field: [AGENTS.md](AGENTS.md). Delete `example/` when you no longer need it.
