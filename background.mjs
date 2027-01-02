import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { randomUUID } from 'node:crypto'
import { heartbeat, health } from './health.mjs'
import { reportNotification } from './notify.mjs'
import { setup } from './setup.mjs'
import { policy } from './policy.mjs'

const script = fileURLToPath(import.meta.url)
const watcher = join(dirname(script),'watch.mjs')
const root = join(homedir(),'.ai-watcher-background')
const logs = join(root,'journal')
const config = join(root,'jobs.json')
const platform = process.platform
const usage = 'node background.mjs setup|health [--json]\nnode background.mjs plan|install --allow FILE [--reports daily|weekly|both|none] [--at HH:MM] [--notify-reports] [--journal-mb 4] [--expire-days 14]\nnode background.mjs status|remove\nnode background.mjs report daily|weekly'
const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const quote = s => '"'+s.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%').replaceAll('$',()=> '$$')+'"'

export function definitions({node,entry,at,reports},os) {
  if (/[\x00-\x1f]/.test(node+entry)) throw Error('Unsupported path')
  const [hour,minute] = at.split(':').map(Number)
  const files = {}
  const jobs = ['monitor',...['daily','weekly'].filter(p=>reports===p || reports==='both')]
  for (const job of jobs) {
    const monitor = job === 'monitor'
    const args = [node,entry,'worker',job]
    if (os === 'linux') {
      const name = 'ai-watcher-'+job
      files[name+'.service'] = `[Unit]
Description=AI Watcher ${job}
[Service]
Type=${monitor?'simple':'oneshot'}
ExecStart=${args.map(quote).join(' ')}
UMask=0077
StandardOutput=null
StandardError=null
${monitor?'Restart=on-failure\nRestartSec=30\n[Install]\nWantedBy=default.target\n':''}`
      if (!monitor) files[name+'.timer'] = `[Unit]
Description=AI Watcher ${job} report
[Timer]
OnCalendar=${job==='weekly'?'Mon ':''}*-*-* ${at}:00
Persistent=true
[Install]
WantedBy=timers.target
`
    } else if (os === 'darwin') {
      const label = 'org.ai-watcher.'+job
      files[label+'.plist'] = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array>${args.map(a=>'<string>'+xml(a)+'</string>').join('')}</array>
${monitor ? '<key>RunAtLoad</key><true/><key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict><key>ThrottleInterval</key><integer>30</integer>' :
`<key>StartCalendarInterval</key><dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer>${job==='weekly'?'<key>Weekday</key><integer>1</integer>':''}</dict>`}
</dict></plist>\n`
    }
  }
  return {jobs,files}
}

function privateDir(path) {
  if (!existsSync(path)) mkdirSync(path,{mode:0o700})
  const stat = lstatSync(path)
  if (!stat.isDirectory() || (platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077)))
    throw Error('Expected private user-owned directory: '+path)
}

function run(command,args,env=process.env) {
  return execFileSync(command,args,{env,encoding:'utf8',timeout:60000,windowsHide:true}).trim()
}

function windows(action,cfg,jobs) {
  const env = {...process.env,AW_ACTION:action,AW_NODE:cfg.node,AW_ENTRY:cfg.entry,
    AW_AT:cfg.at,AW_JOBS:jobs.join(','),AW_ID:cfg.id}
  return run(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-File',join(dirname(script),'background.ps1')],env)
}

function native(action,cfg) {
  const {jobs,files} = definitions(cfg,platform)
  if (platform === 'win32') return windows(action,cfg,jobs)
  const linux = platform === 'linux'
  const dir = cfg.dir
  const units = jobs.map(j=>'ai-watcher-'+j+(j==='monitor'?'.service':'.timer'))
  const domain = 'gui/'+process.getuid()
  const ctl = (...args)=>run('systemctl',['--user',...args])
  const launch = (...args)=>run('launchctl',args)
  if (action === 'status') {
    if (linux) return ctl('show','--property=Id,ActiveState,SubState,Result,UnitFileState,NextElapseUSecRealtime',...Object.keys(files))
    return jobs.map(j=>j+' '+launch('print',domain+'/org.ai-watcher.'+j).split('\n')
      .filter(line=>/state =|last exit code =/.test(line)).join(' ')).join('\n')
  }
  const names = Object.keys(files)
  if (action === 'install') {
    mkdirSync(dir,{recursive:true,mode:0o700})
    if (linux) ctl('show','--property=Version')
    const made = [], loaded = []
    try {
      for (const name of names) {
        writeFileSync(join(dir,name),files[name],{flag:'wx',mode:0o600})
        made.push(name)
      }
      if (linux) {
        ctl('daemon-reload')
        ctl('enable','--now',...units)
      } else for (const name of names) {
        launch('bootstrap',domain,join(dir,name))
        loaded.push(name)
      }
    } catch (error) {
      if (linux && made.length === names.length) {
        try { ctl('disable','--now',...units) } catch {}
      }
      for (const name of loaded) {
        try { launch('bootout',domain,join(dir,name)) } catch {}
      }
      for (const name of made) unlinkSync(join(dir,name))
      throw error
    }
  } else {
    for (const name of names) {
      const path = join(dir,name)
      if (existsSync(path) && (!lstatSync(path).isFile() || readFileSync(path,'utf8') !== files[name]))
        throw Error('Refusing to remove modified scheduler file: '+path)
    }
    if (linux) {
      ctl('disable','--now',...units)
      const activeReports = jobs.slice(1).map(j=>'ai-watcher-'+j+'.service')
      if (activeReports.length) ctl('stop',...activeReports)
    }
    else for (const name of names) {
      try { launch('bootout',domain,join(dir,name)) }
      catch (error) { if (error.status !== 3 && error.status !== 113) throw error }
    }
    for (const name of names) if (existsSync(join(dir,name))) unlinkSync(join(dir,name))
    if (linux) ctl('daemon-reload')
  }
}

async function saveReport(period,cfg) {
  const coverage = health(root,cfg.id,Date.now(),period==='daily'?86400000:7*86400000)
  const args = [watcher,'--review',logs,'--digest',period]
  let output, incomplete = false
  try { output = run(process.execPath,[...args,'--allow',cfg.allow]) }
  catch {
    // Still report observed decisions if the configured file is missing or invalid.
    incomplete = true
    output = 'Current policy comparison unavailable. Check the allowlist.\n'+run(process.execPath,args)
  }
  const path = join(root,period+'.txt')
  const temp = path+'.'+randomUUID()
  writeFileSync(temp,output+'\n\n'+coverage.text+'\n',{flag:'wx',mode:0o600})
  try { renameSync(temp,path) } catch (error) { unlinkSync(temp); throw error }
  if (cfg.notifyReports) {
    try { await reportNotification(period,incomplete || coverage.state !== 'healthy' || coverage.gaps.length > 0) }
    catch { console.error('Report saved but desktop notification failed.') }
  }
  return path
}

async function worker(job,cfg) {
  if (job !== 'monitor') {
    if (!['daily','weekly'].includes(job)) throw Error(usage)
    await saveReport(job,cfg)
    return
  }
  // A forced logout can interrupt the journal's exit handler.
  if (existsSync(logs)) {
    privateDir(logs)
    const key = join(logs,'.writer.lock')
    if (existsSync(key) && lstatSync(key).isFile()) {
      const pid = Number(readFileSync(key,'utf8'))
      if (Number.isSafeInteger(pid) && pid>0) {
        try { process.kill(pid,0) } catch (e) { if (e.code==='ESRCH') unlinkSync(key) }
      }
    }
  }
  const beat = heartbeat(root,cfg.id)
  process.on('ai-watcher:sample',()=>beat.sample())
  process.once('exit',()=>beat.stop())
  process.argv = [process.execPath,watcher,'--device','--journal',logs,'--journal-mb',cfg.mb,
    '--expire-days',cfg.days,'--allow',cfg.allow]
  await import('./watch.mjs')
}

async function main([action,...args]) {
  if (!['linux','win32','darwin'].includes(platform)) throw Error('Unsupported platform')
  if (action === 'setup' && !args.length) {
    if (existsSync(config)) throw Error('Already installed. Run status or remove before setup.')
    const choices = await setup(options=>main(['plan',...options]))
    if (!choices) return console.log('Cancelled. No jobs installed.')
    return main(['install',...choices])
  }
  if (action === 'install' || action === 'plan') {
    const {values:v} = parseArgs({args,options:{
      allow:{type:'string'},'notify-reports':{type:'boolean'},reports:{type:'string',default:'both'},at:{type:'string',default:'08:00'},
      'journal-mb':{type:'string',default:'4'},'expire-days':{type:'string',default:'14'}
    }})
    if (!v.allow || (v['notify-reports'] && v.reports==='none') || !['none','both','daily','weekly'].includes(v.reports) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.at) || !/^(?:[1-9]|[1-5]\d|6[0-4])$/.test(v['journal-mb']) ||
        !/^\d{1,4}$/.test(v['expire-days']) || Number(v['expire-days'])>3650) throw Error(usage)
    policy('--allow',readFileSync(v.allow,'utf8'))
    const cfg = {id:randomUUID(),node:process.execPath,entry:script,allow:resolve(v.allow),
      notifyReports:Boolean(v['notify-reports']),mb:v['journal-mb'],days:v['expire-days'],reports:v.reports,at:v.at,
      dir:platform==='darwin'?join(homedir(),'Library','LaunchAgents'):
        join(process.env.XDG_CONFIG_HOME || join(homedir(),'.config'),'systemd','user')}
    console.log('AI Watcher | user login | passive agent TCP sampling |',root)
    console.log(JSON.stringify({...cfg,...definitions(cfg,platform)},null,2))
    if (action === 'plan') return
    if (process.getuid?.() === 0) throw Error('Install under a regular desktop user account.')
    privateDir(root)
    writeFileSync(config,JSON.stringify(cfg),{flag:'wx',mode:0o600})
    try { native(action,cfg) } catch (error) { unlinkSync(config); throw error }
    console.log('Installed. Check with node background.mjs status')
    return
  }
  if (action === 'health' && (!args.length || (args.length===1 && args[0]==='--json'))) {
    if (!existsSync(config)) throw Error('Background jobs are not installed.')
    privateDir(root)
    const result = health(root,JSON.parse(readFileSync(config,'utf8')).id)
    console.log(args.length ? JSON.stringify(result) : result.text)
    if (result.state !== 'healthy') process.exitCode = 2
    return
  }
  if (!['status','remove','worker','report'].includes(action) ||
      args.length !== (['worker','report'].includes(action)?1:0)) throw Error(usage)
  if (!existsSync(config)) throw Error('Background jobs are not installed.')
  privateDir(root)
  const cfg = JSON.parse(readFileSync(config,'utf8'))
  if (action === 'worker') return worker(args[0],cfg)
  if (action === 'report') {
    if (!['daily','weekly'].includes(args[0])) throw Error(usage)
    return console.log(await saveReport(args[0],cfg))
  }
  if (action === 'status') console.log(health(root,cfg.id).text)
  console.log(root,native(action,cfg) || '')
  if (action === 'remove') {
    unlinkSync(config)
    console.log('Removed jobs. Journal and report files retained.')
  }
}
if (process.argv[1] && resolve(process.argv[1]) === script)
  main(process.argv.slice(2)).catch(error=>{console.error(error.message); process.exitCode=1})
