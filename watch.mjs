#!/usr/bin/env node
import { randomBytes } from 'node:crypto'
import { riskSettings } from './risk.mjs'
import { approvals } from './approvals.mjs'
import { readFileSync, watchFile } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { detectAgent, autoSource, runningAgents } from './agent.mjs'
import { openProfile } from './profile.mjs'
import { policy, managedPolicy } from './policy.mjs'
import { createWatcher } from './proxy.mjs'

import { dashboard } from './dashboard.mjs'
import { startTray } from './tray.mjs'
import { monitor } from './monitor.mjs'
import { journal, review, liveBaseline } from './journal.mjs'
import { auditFile } from './audit.mjs'
import { routes } from './upstream.mjs'
import { notifier } from './notify.mjs'

const usage = 'Usage: node watch.mjs [--risk settings.json] [--tray] [--notify] [--tcp] [--block | --ask] [--proxy-auth] [--dashboard | --manage] [--profile name.profile.json] [--rules edits.json] [--behavior] [--journal DIR [--journal-mb N] [--expire-days N] | --audit new.jsonl [--rotate-mb N [--keep N]]] (--auto | --allow domains.txt | --claude settings.json | --codex requirements.toml) -- command [args...]\n       node watch.mjs --review DIR-or-FILE... [--summary] [--allow FILE | --claude FILE | --codex FILE] [--since 24h | --since-last-review | --digest daily|weekly [--repeat]] [--alerts] [--agent NAME] [--limit N] [--json]\n       node watch.mjs --history file.jsonl [more files...]\n       node watch.mjs --detect\n       node watch.mjs --device [--dashboard] --allow domains.txt\n       node watch.mjs [--manage] --profile name.profile.json -- command [args...]'
async function main(argv) {
  if (argv[0] === '--review') return review(argv.slice(1))
  let risk
  if (argv[0] === '--risk') {
    argv.shift()
    if (!argv[0]) throw Error(usage)
    risk = riskSettings(JSON.parse(readFileSync(argv.shift(),'utf8')))
  }
  if (argv[0] === '--detect' && argv.length === 1) {
    const found = await runningAgents()
    console.log(JSON.stringify(found,null,2))
    console.error('[ai-watcher] Name matches only. Launch through the watcher to monitor traffic.')
    return
  }
  if (argv[0] === '--history') {
    if (argv.length < 2) throw Error(usage)
    await dashboard(argv.slice(1),false,null,'',null,risk)
    return
  }
  const flags = new Set()
  const options = {}
  while (['--behavior','--proxy-auth','--device','--device-all','--ask','--tray','--profile','--notify','--tcp','--dashboard','--manage','--rules','--block','--journal','--journal-mb','--expire-days','--audit','--rotate-mb','--keep'].includes(argv[0])) {
    const name = argv.shift()
    if (flags.has(name)) throw Error(usage)
    flags.add(name)
    if (['--profile','--journal','--journal-mb','--expire-days','--audit','--rules','--rotate-mb','--keep'].includes(name)) {
      const value = argv.shift()
      if (!value || value.startsWith('--')) throw Error(usage)
      if (['--rotate-mb','--keep'].includes(name) && !/^[1-9]\d{0,5}$/.test(value)) throw Error(usage)
      options[name] = value
    }
  }
  if ((flags.has('--journal') && flags.has('--audit')) || (flags.has('--keep') && !flags.has('--rotate-mb')) ||
      (flags.has('--rotate-mb') && !flags.has('--audit'))) throw Error(usage)
  if (flags.has('--behavior') && !options['--journal']) throw Error('--behavior requires --journal DIR')
  const retention = {}
  for (const [flag,field,min,max] of [['--journal-mb','mb',1,64],['--expire-days','days',0,3650]]) {
    if (!flags.has(flag)) continue
    const value = options[flag]
    if (!flags.has('--journal') || !/^\d+$/.test(value) || +value < min || +value > max) throw Error(usage)
    retention[field] = +value
  }
  const desktop = flags.has('--notify') ? notifier() : null
  const tcp = flags.has('--tcp')
  const ask = flags.has('--ask')
  if (ask && flags.has('--block')) throw Error('Choose --ask or --block')
  let block = ask || flags.has('--block')
  let stop
  const device = flags.has('--device') || flags.has('--device-all')
  if (device && (block || flags.has('--proxy-auth') || flags.has('--manage') || flags.has('--profile') ||
      (flags.has('--device') && flags.has('--device-all')) || argv.length !== 2 ||
      !['--allow','--codex','--claude'].includes(argv[0]))) throw Error('Device monitoring takes one explicit policy and is observation-only')
  if (device) argv.push('--','device')
  const profile = options['--profile']
  const resume = profile && argv[0] === '--'
  if (resume && options['--rules']) throw Error('Use --rules only when creating a profile')
  if (resume) argv.unshift('--allow','')
  const automatic = argv[0] === '--auto'
  if (automatic) argv.splice(1,0,'')
  let [source, file, separator, command, ...args] = argv
  if (source === '--help') return console.log(usage)
  if (!command || separator !== '--' || !['--auto','--allow','--claude','--codex'].includes(source))
    throw Error(usage)
  const agent = device ? (flags.has('--device-all') ? 'Visible TCP processes' : 'Detected agents') : detectAgent(command,args)
  if (automatic) [source,file] = autoSource(agent)
  console.error('[ai-watcher] Command label:',agent)
  const edits = options['--rules'] ? JSON.parse(readFileSync(options['--rules'],'utf8')) : []
  const rules = profile ? openProfile(profile,agent,resume ? null : {source,file,block,rules:edits}) :
    managedPolicy(policy(source,readFileSync(file,'utf8')),edits)
  if (rules.block) block = true
  const approved = rules.approved
  const route = device ? null : routes(process.env)
  const audit = options['--journal'] ? journal(options['--journal'],1048576,retention) : auditFile(options['--audit'], Number(options['--rotate-mb'] || 0)*1048576, Number(options['--keep'] || 0))
  const baseline = flags.has('--behavior') ?
    await liveBaseline(options['--journal'],approved,device ? undefined : agent) : null
  if (baseline) {
    for (const path of [rules.sourceFile || file,options['--rules']].filter(Boolean)) {
      watchFile(path,{persistent:false,interval:2000},()=>{
        console.error('[ai-watcher] POLICY FILE CHANGED. Review the file and restart to load changes. Active rules are unchanged.')
      })
    }
  }
  const alert = event => {
    console.error(event.type === 'TCP' ? '[ai-watcher] UNLISTED TCP PEER' : '[ai-watcher] UNAPPROVED', JSON.stringify(event))
    desktop?.(event)
  }
  const manage = flags.has('--manage')
  const prompts = ask ? approvals(rules,event=>{
    console.error('[ai-watcher] Approval requested in dashboard',event.type,event.host,event.port)
    desktop?.({...event,pending:true})
  }) : null
  const panel = ask || manage || flags.has('--dashboard') || flags.has('--tray') ?
    await dashboard([], block, manage ? rules : null, agent, prompts, risk) : null
  const closeTray = flags.has('--tray') ? startTray(panel.url,agent,block) : null
  function record(event) {
    event.agent ??= agent
    if (baseline) {
      const before = baseline.omitted
      for (const change of baseline.observe(event)) {
        console.error('[ai-watcher] '+change.toUpperCase(),JSON.stringify({agent:event.agent,host:event.host,port:event.port,type:event.type}))
        if (event.approved && !event.approval) desktop?.({...event,change})
      }
      if (!before && baseline.omitted) console.error('[ai-watcher] Baseline incomplete. New observations may be omitted.')
    }
    audit.write(event)
    panel?.add(event)
  }
  function observe(event) {
    event.approved = approved(event.host)
    record(event)
    if (!event.approved) alert(event)
  }
  if (device) {
    console.error('[ai-watcher] Sampling visible established TCP peers. No blocking. Ctrl+C to exit.')
    try {
      await new Promise((resolve,reject)=>{
        stop = monitor(flags.has('--device-all') ? 'all' : 'agents',0,observe,
          ()=>reject(Error('Device sampling failed. Check platform tools and process permissions.')),
          ()=>{
            if (audit.closed && process.listenerCount('ai-watcher:sample')) reject(Error('Journal stopped recording'))
            else process.emit('ai-watcher:sample')
          })
        process.once('SIGINT',resolve)
        process.once('SIGTERM',resolve)
      })
    } finally {
      stop?.()
      closeTray?.()
      panel?.close()
      audit.close()
    }
    return
  }
  const auth = (ask || route.credentialed || flags.has('--proxy-auth')) ?
    'watcher:'+randomBytes(24).toString('hex') : ''
  if (auth) console.error('[ai-watcher] Local proxy authentication required. Clients must support proxy URL credentials.')
  const server = createWatcher(approved, alert, route, record, block, prompts, auth)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const proxy = 'http://'+(auth ? auth+'@' : '')+'127.0.0.1:' + server.address().port
    const env = {...process.env}
    for (const key of Object.keys(env))
      if (/^(http|https|all|no)_proxy$/i.test(key)) delete env[key]
    Object.assign(env, {HTTP_PROXY: proxy, HTTPS_PROXY: proxy,
      http_proxy: proxy, https_proxy: proxy, NODE_USE_ENV_PROXY: '1'})
    if (block) console.error('[ai-watcher] Blocking unapproved proxy requests. Direct traffic remains outside enforcement.')
    console.error(tcp ? '[ai-watcher] Sampling established TCP peers by IP alongside proxy traffic.' : '[ai-watcher] Watching proxy traffic only. Direct connections are invisible.')
    const child = spawn(command, args, {env, stdio: 'inherit'})
    if (tcp && child.pid) stop = monitor(child.pid,server.address().port,observe)
    const forward = signal => child.kill(signal)
    process.on('SIGINT', forward)
    process.on('SIGTERM', forward)
    const [code, signal] = await once(child, 'exit')
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1)
  } finally {
    stop?.()
    server.stop()
    closeTray?.()
    panel?.close()
    audit.close()
  }
}
main(process.argv.slice(2)).catch(error => {
  console.error('[ai-watcher]', error instanceof SyntaxError ? 'Invalid settings JSON' : error.message)
  process.exitCode = 1
})
