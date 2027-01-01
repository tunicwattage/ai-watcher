# Per-user Task Scheduler adapter for background.mjs
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$user = $identity.Name
$tag = "AI Watcher $($env:AW_ID)"
$jobs = $env:AW_JOBS.Split(',')
$prefix = "AI Watcher $($identity.User.Value) "
$created = @()
try {
    foreach ($job in $jobs) {
        if ($job -notin @('monitor','daily','weekly')) { throw 'Invalid job' }
        $name = $prefix + $job
        if ($env:AW_ACTION -eq 'install') {
            $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
            $argsText = '"' + $env:AW_ENTRY + '" worker ' + $job
            $action = New-ScheduledTaskAction -Execute $env:AW_NODE -Argument $argsText
            $opts = @{
                AllowStartIfOnBatteries = $true
                DontStopIfGoingOnBatteries = $true
                MultipleInstances = 'IgnoreNew'
                StartWhenAvailable = $true
            }
            if ($job -eq 'monitor') {
                $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
                $opts.ExecutionTimeLimit = [TimeSpan]::Zero
                $opts.RestartCount = 3
                $opts.RestartInterval = New-TimeSpan -Minutes 1
            } else {
                $at = [datetime]::ParseExact($env:AW_AT,'HH:mm',[cultureinfo]::InvariantCulture)
                if ($job -eq 'daily') {
                    $trigger = New-ScheduledTaskTrigger -Daily -At $at
                } else {
                    $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At $at
                }
            }
            $settings = New-ScheduledTaskSettingsSet @opts
            Register-ScheduledTask -TaskName $name -TaskPath '\' -Principal $principal -Trigger $trigger -Action $action -Settings $settings -Description $tag | Out-Null
            $created += $name
        } else {
            $task = Get-ScheduledTask -TaskName $name -TaskPath '\'
            if ($task.Description -ne $tag) { throw "Task ownership mismatch: $name" }
            if ($env:AW_ACTION -eq 'status') {
                $info = $task | Get-ScheduledTaskInfo
                Write-Output "$job $($task.State) last result $($info.LastTaskResult) next $($info.NextRunTime)"
            } elseif ($env:AW_ACTION -eq 'remove') {
                if ($task.State -eq 'Running') { $task | Stop-ScheduledTask }
                $task | Unregister-ScheduledTask -Confirm:$false
            } else { throw 'Invalid action' }
        }
    }
    if ($env:AW_ACTION -eq 'install') {
        Start-ScheduledTask -TaskName ($prefix + 'monitor') -TaskPath '\'
    }
} catch {
    foreach ($name in $created) {
        Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false -ErrorAction SilentlyContinue
    }
    throw
}
