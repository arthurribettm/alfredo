# From nothing to a routine

[Back to the README](../README.md)

| Step | What you need |
|---|---|
| 1. Get the folder | Git, or the ZIP from GitHub |
| 2. Install | Node.js 20.12 or newer, access to download packages and Chromium |
| 3. Try the example | Two terminals |
| 4. Point it at your system | The address of a test environment, a test account, permission to automate it |
| 5. Choose the screens | Your manual test script or the menu, and someone who knows the business rules |
| 6. Write the entries | An AI coding tool, or a text editor and the browser developer tools |
| 7. Run it on a schedule | A machine that reaches the system and is on at that time, with Task Scheduler, cron or CI |
| 8. Act on failures | Someone who reads them and reports the bugs |

I left durations out: I have not measured them. Longer explanations are in the [guide](../guide/README.md).

## How it reads a failure

| First try | Second try | Reported as |
|---|---|---|
| Passed | Not needed | Passed |
| Failed | Passed | Unstable: it passed on the retry, and stays flagged |
| Failed | Failed, the screen is wrong | Product defect, with a screenshot |
| Ambiguous failure | Failed again | Needs review, with evidence |
| Robot failure | Robot failure | Robot failure, counted separately from the product |

The rule for each case, and how the classifier did on 30 made-up failures: [how it works](how-it-works.md). There you also find the smaller robot, which tests public practice sites.
