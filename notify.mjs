import { execFile } from 'node:child_process'

const toast = `
$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
[Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
$manager = [Windows.UI.Notifications.ToastNotificationManager]
$xml = $manager::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$nodes = $xml.GetElementsByTagName('text')
$nodes.Item(0).InnerText = 'AI Watcher'
$nodes.Item(1).InnerText = $env:AI_WATCHER_MESSAGE
$id = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
$manager::CreateToastNotifier($id).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
`

export function notifier(platform = process.platform, run = execFile, now = Date.now, warn = console.error) {
  const recent = new Map()
  let busy = 0, failed = false
  return ({host, port, type, pending, change, agent}) => {
    const time = now()
    const key = change ? JSON.stringify([agent,change,host]) : host
    if (failed || busy >= 3 || time < recent.get(key)) return
    recent.delete(key)
    recent.set(key, time + 60000)
    if (recent.size > 512) recent.delete(recent.keys().next().value)
    const message = (change ? change+' ' : pending ? 'Approval requested for ' : type === 'TCP' ? 'Unlisted TCP peer ' : 'Unapproved destination ') + (host.includes(':') ? '['+host+']' : host) + ':' + port
    busy++
    deliver(platform,run,message,error => {
      busy--
      if (error && !failed) {
        failed = true
        warn('[ai-watcher] Desktop alerts unavailable. Continuing with terminal alerts.')
      }
    })
  }
}

function deliver(platform,run,message,done) {
  const options = {timeout:5000, windowsHide:true}
  let cmd, args
  if (platform === 'darwin') {
    cmd = '/usr/bin/osascript'
    args = ['-e','on run argv','-e','display notification (item 1 of argv) with title "AI Watcher"','-e','end run',message]
  } else if (platform === 'win32') {
    cmd = (process.env.SystemRoot || 'C:\\Windows') + '\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    args = ['-NoProfile','-NonInteractive','-Command',toast]
    options.env = {...process.env, AI_WATCHER_MESSAGE:message}
  } else {
    cmd = 'notify-send'
    args = ['--app-name=AI Watcher','AI Watcher',message]
  }
  run(cmd,args,options,done)
}

export function reportNotification(period,attention,platform=process.platform,run=execFile) {
  if (!['daily','weekly'].includes(period)) throw Error('Invalid report period')
  const message = 'Your '+period+' report is ready.'+(attention?' Check monitoring coverage.':'')
  return new Promise((resolve,reject)=>deliver(platform,run,message,error=>error ? reject(error) : resolve()))
}
