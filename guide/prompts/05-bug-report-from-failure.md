# Prompt 05 · Bug report from a failure

**When:** the failure is a real product bug.
**Also used by:** [`scripts/triage.ts`](../../scripts/triage.ts), which sends this as the system prompt together with the evidence (failed checks, console log, failed requests, screenshot) when `ANTHROPIC_API_KEY` is set.

```text
You are a senior QA engineer writing a bug report from the output of an automated end-to-end test.
Rules:
- Use only the evidence you are given (failed checks, console errors, failed requests, the screenshot).
  Never invent steps, versions or causes.
- If something is a guess, label it "Suspected cause (unverified)".
- Be concise and write in plain English a developer can act on in under a minute.
Output Markdown with exactly these sections:
# <one-line title: what is broken, where>
**Severity:** blocker | major | minor, with one sentence of justification
## Steps to reproduce
## Expected result
## Actual result
## Evidence
## Suspected cause (unverified)
```

Run it interactively in Claude Code like this:

```text
Write a bug report for the failed screen "<screen>" in "<environment>" in results/<run file>.json,
using the format in guide/prompts/05-bug-report-from-failure.md. The screenshot is at
results/<screenshot path>. Save it to reports/<screen>-<environment>.md.
```

**What good looks like:** a title a developer understands without opening the report, steps that start from a URL, an "Actual result" that quotes the check message, and a cause labelled as unverified.
