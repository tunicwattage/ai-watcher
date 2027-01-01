#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { policy } from './policy.mjs'
import { createWatcher } from './proxy.mjs'

import { auditFile } from './audit.mjs'
import { routes } from './upstream.mjs'
import { notifier } from './notify.mjs'

const usage = 'Usage: node watch.mjs [--notify] [--audit new.jsonl] (--allow domains.txt | --claude settings.json | --codex requirements.toml) -- command [args...]'
async function main(argv) {
  let desktop, path
  while (argv[0] === '--notify' || argv[0] === '--audit') {
    if (argv.shift() === '--notify') desktop = notifier()
    else {
      path = argv.shift()
      if (!path || path.startsWith('--')) throw Error(usage)
    }
  }
  const [source, file, separator, command, ...args] = argv
  if (source === '--help') return console.log(usage)
  if (!command || separator !== '--' || !['--allow','--claude','--codex'].includes(source))
    throw Error(usage)
  const approved = policy(source, readFileSync(file, 'utf8'))
  const route = routes(process.env)
  const audit = auditFile(path)
  const server = createWatcher(approved, event => {
    console.error('[ai-watcher] UNAPPROVED', JSON.stringify(event))
    desktop?.(event)
  }, route, audit.write)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const proxy = 'http://127.0.0.1:' + server.address().port
    const env = {...process.env}
    for (const key of Object.keys(env))
      if (/^(http|https|all|no)_proxy$/i.test(key)) delete env[key]
    Object.assign(env, {HTTP_PROXY: proxy, HTTPS_PROXY: proxy,
      http_proxy: proxy, https_proxy: proxy, NODE_USE_ENV_PROXY: '1'})
    console.error('[ai-watcher] Watching proxy traffic only. Direct connections are invisible.')
    const child = spawn(command, args, {env, stdio: 'inherit'})
    const forward = signal => child.kill(signal)
    process.on('SIGINT', forward)
    process.on('SIGTERM', forward)
    const [code, signal] = await once(child, 'exit')
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1)
  } finally {
    server.stop()
    audit.close()
  }
}
main(process.argv.slice(2)).catch(error => {
  console.error('[ai-watcher]', error instanceof SyntaxError ? 'Invalid settings JSON' : error.message)
  process.exitCode = 1
})
