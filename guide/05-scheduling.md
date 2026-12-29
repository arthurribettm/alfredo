# 05 · Scheduling: GitHub Actions and Windows Task Scheduler

A robot that someone has to remember to run is a script. A robot that runs by itself every morning is a team member. Pick the scheduler that can reach your system.

| Your system is... | Use |
|---|---|
| Reachable from the internet (staging, SaaS, public site) | GitHub Actions |
| Only reachable inside the company network or over VPN | Windows Task Scheduler (or cron) on a machine inside the network |
| Both | Both, publishing to the same dashboard location |

## Option A: GitHub Actions

The workflow is [`.github/workflows/alfredo.yml`](../.github/workflows/alfredo.yml). It has two jobs.

**`check`** (every push and pull request): installs dependencies, runs the TypeScript check and the unit tests. These tests start a tiny local web server, so they need no internet.

**`robot`** (daily at 09:00 UTC, on manual trigger and on pushes to `main`):

```mermaid
flowchart LR
  A[Checkout and npm ci] --> B[Install Chromium]
  B --> C[Restore history from live dashboard]
  C --> D[Run the robot]
  D --> E[Triage: bug report drafts]
  E --> F[Build dashboard]
  F --> G[Upload artifacts]
  F --> H[Deploy to GitHub Pages]
```

Key details:

- **Cron** is `0 9 * * *`, in UTC. Convert to your timezone and choose a time before your team starts work, so the result is waiting for them.
- **Manual trigger** (`workflow_dispatch`): the "Run workflow" button in the Actions tab. Use it after a deploy.
This chapter describes the workflow of the smaller robot. The workflow in this repository now runs Harborline and publishes its panel, without run history.

- **History survives deploys.** GitHub Pages replaces the whole site on every deploy, so the workflow first downloads `history/` from the live dashboard (`scripts/restore-history.ts`), the build adds the new run and trims to `historyLimit`, and the deploy publishes it all again. The first run simply starts with empty history.
- **Artifacts**: `results/` (JSON and screenshots) and `reports/` (bug report drafts) are uploaded for 30 days for debugging.
- **Step summary**: the robot writes a short table of failures to the job's summary page.

### One-time setup

1. Push the repository to GitHub.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. Optional: add the repository secret `ANTHROPIC_API_KEY` for AI bug report drafts (chapter 07).
4. Run the workflow once with **Run workflow**. The dashboard appears at `https://<user>.github.io/<repo>/`.

### Make failures impossible to miss

The demo workflow uses `--exit-zero` because its target is broken on purpose. For a real system remove it. A failing robot then fails the job, and GitHub emails the people who watch the repository. To also ping chat, add a step that runs only on failure:

```yaml
- name: Notify chat
  if: failure()
  run: |
    curl -sS -X POST -H 'Content-Type: application/json' \
      -d '{"text":"Alfredo found failures: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}"}' \
      "${{ secrets.CHAT_WEBHOOK_URL }}"
```

### Things that bite

- Scheduled workflows are **paused after 60 days without repository activity** on public repositories. A commit, or enabling the workflow again, restarts it.
- Scheduled runs can start a few minutes late during busy periods. Do not schedule to the minute.
- Pushes to `main` also run the robot. If that is too frequent for your target, remove the `push` trigger from the `robot` job.

## Option B: Windows Task Scheduler (on-prem)

When the system lives behind a VPN or a firewall, run the robot on a machine inside the network (a small VM is enough). [`scripts/windows/run-alfredo.ps1`](../scripts/windows/run-alfredo.ps1) does everything:

1. runs the robot (history is kept in `results\` on that machine),
2. builds the dashboard into `site\`,
3. optionally publishes it to a shared folder or IIS site (`ALFREDO_PUBLISH_DIR`),
4. writes a log to `logs\` and keeps the last 30,
5. returns the robot's exit code, so "Last Run Result" shows failures.

### Set it up

On the machine, once:

```powershell
git clone <repo> C:\alfredo
cd C:\alfredo
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run robot      # try it by hand first
```

Then register a daily task (PowerShell as the user that will run it):

```powershell
$action  = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument '-NoProfile -ExecutionPolicy Bypass -File C:\alfredo\scripts\windows\run-alfredo.ps1' `
  -WorkingDirectory 'C:\alfredo'
$trigger = New-ScheduledTaskTrigger -Daily -At 6:30am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'Alfredo QA robot' -Action $action -Trigger $trigger -Settings $settings
```

Or the classic one-liner:

```bat
schtasks /Create /SC DAILY /ST 06:30 /TN "Alfredo QA robot" ^
  /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\alfredo\scripts\windows\run-alfredo.ps1"
```

Run it once on demand: `Start-ScheduledTask -TaskName 'Alfredo QA robot'`.

### Checklist for on-prem

- **Account**: a dedicated service account. In the task's properties choose "Run whether user is logged on or not" so it works when nobody is logged in.
- **Secrets**: machine-level environment variables (`setx /M SERVER_A_PASSWORD ...`) or your company's secret store. Never in the repository.
- **Time**: schedule it when the test environment is idle and after nightly jobs or backups.
- **Alerting**: the script exits with the robot's code (`0` ok, `1` screens failed, `2` robot broken). Add a second task triggered by the Task Scheduler event for a non-zero result, or have a monitoring tool read `logs\`.
- **Dashboard hosting**: point `ALFREDO_PUBLISH_DIR` at an IIS folder or a file share. The dashboard is static files, so there is nothing to run.
- **Disk**: screenshots are small, but `historyLimit` already keeps only the last runs on the dashboard. Clean old `results\` folders once a quarter.

Next: [06 · The dashboard](06-the-dashboard.md)
