<#
.SYNOPSIS
  Runs the Alfredo robot and rebuilds the dashboard. Meant for Windows Task Scheduler (on-prem systems).

.DESCRIPTION
  1. restores nothing from the internet: history lives in .\results on this machine
  2. runs the robot (exit code 1 = some screens failed, which is normal news, not a crash)
  3. builds the dashboard into .\site
  4. optionally copies the dashboard to a shared folder or IIS site ($env:ALFREDO_PUBLISH_DIR)
  5. writes a log file under .\logs

.EXAMPLE
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\windows\run-alfredo.ps1
#>
$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $repo

New-Item -ItemType Directory -Force -Path logs | Out-Null
$log = Join-Path logs ("alfredo-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

# Keep the last 30 logs.
Get-ChildItem logs -Filter 'alfredo-*.log' | Sort-Object LastWriteTime -Descending | Select-Object -Skip 30 | Remove-Item -Force

Start-Transcript -Path $log | Out-Null
try {
  # Always npm.cmd / npx.cmd: PowerShell's execution policy blocks npm.ps1.
  & npm.cmd run robot
  $robotExit = $LASTEXITCODE
  if ($robotExit -eq 2) { throw "The robot itself could not run (exit code 2). See the log above." }

  & npm.cmd run dashboard
  if ($LASTEXITCODE -ne 0) { throw "Dashboard build failed." }

  if ($env:ALFREDO_PUBLISH_DIR) {
    New-Item -ItemType Directory -Force -Path $env:ALFREDO_PUBLISH_DIR | Out-Null
    & robocopy.exe site $env:ALFREDO_PUBLISH_DIR /MIR /NFL /NDL /NJH /NJS | Out-Null
    # robocopy exit codes below 8 mean success.
    if ($LASTEXITCODE -ge 8) { throw "Publishing the dashboard failed (robocopy exit code $LASTEXITCODE)." }
    Write-Host "Dashboard published to $env:ALFREDO_PUBLISH_DIR"
  }

  # Let Task Scheduler show "last run result" = number of failing runs, so you can alert on it.
  exit $robotExit
}
finally {
  Stop-Transcript | Out-Null
}
