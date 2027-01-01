import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export function trayCommand(platform) {
  const script = name => fileURLToPath(new URL('./tray/'+name,import.meta.url))
  if (platform === 'darwin') return ['/usr/bin/osascript','-l','JavaScript',script('mac.js')]
  if (platform === 'win32') return [join(process.env.SystemRoot || 'C:\\Windows','System32',
    'WindowsPowerShell','v1.0','powershell.exe'),'-NoProfile','-NonInteractive','-STA','-File',script('windows.ps1')]
  return ['/usr/bin/python3','-I',script('linux.py')]
}

export function startTray(url,agent,block) {
  const [program,...args] = trayCommand(process.platform)
  const child = spawn(program,args,{windowsHide:true,stdio:'ignore',env:{
    ...process.env, AW_PANEL_URL:url, AW_PANEL_LABEL:agent+' · '+(block?'Blocking':'Monitoring')
  }})
  let closed = false
  function warn() {
    if (!closed) console.error('[ai-watcher] Tray unavailable. Use the private dashboard link above.')
  }
  child.on('error',warn)
  child.once('exit',code=>{ if (code !== 0) warn() })
  return () => {
    closed = true
    if (child.pid && child.exitCode === null) child.kill()
  }
}
