# Schedules the run on Windows, weekdays. Edit the two lines below, then run this file once in PowerShell:
#   powershell -ExecutionPolicy Bypass -File schedule\windows-task.ps1
# To remove it: Unregister-ScheduledTask -TaskName "Alfredo"
$At = "07:00"      # EDIT: time of day
$Name = "Alfredo"  # EDIT: task name

$folder = Split-Path $PSScriptRoot
New-Item -ItemType Directory -Force "$folder\results" | Out-Null
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c npm.cmd run all >> results\schedule.log 2>&1" -WorkingDirectory $folder
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Settings $settings
