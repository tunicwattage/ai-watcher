import { detectAgent } from './agent.mjs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isIP } from 'node:net'
import { normalize } from './policy.mjs'

const run = promisify(execFile)
const options = {timeout:8000, maxBuffer:8388608, windowsHide:true}

export function family(root, output) {
  const children = new Map()
  for (const line of output.trim().split('\n')) {
    const [pid,parent] = line.trim().split(/\s+/).map(Number)
    if (!pid || !parent) continue
    if (!children.has(parent)) children.set(parent,[])
    children.get(parent).push(pid)
  }
  const owners = new Set([root])
  for (const pid of owners) for (const child of children.get(pid) ?? []) owners.add(child)
  return owners
}

export function peers(platform, output, owners, proxyPort) {
  const result = new Map()
  let pid
  for (const line of output.split(/\r?\n/)) {
    let address
    if (platform === 'linux') {
      pid = [...line.matchAll(/,pid=(\d+),/g)].map(m => Number(m[1])).find(id => owners.has(id))
      address = line.trim().split(/\s+/)[3]
    } else if (platform === 'darwin') {
      if (line.startsWith('p')) pid = Number(line.slice(1))
      if (line.startsWith('n')) address = line.split('->')[1]
    } else {
      const fields = line.trim().split(/\s+/)
      pid = Number(fields[0])
      address = fields[1]
    }
    if (!owners.has(pid) || !address) continue
    const i = address.lastIndexOf(':')
    const raw = address.slice(0,i).replace(/^\[|\]$/g,'').split('%')[0].replace(/^::ffff:(?=\d+\.)/i,'')
    const port = Number(address.slice(i+1))
    if (!isIP(raw) || !port || (raw === '127.0.0.1' && port === proxyPort)) continue
    const host = normalize(raw)
    result.set([pid,host,port].join('/'),{pid,host,port})
  }
  return result
}

export function deviceOwners(tree, all = false) {
  const parents = new Map(), labels = new Map()
  for (const line of tree.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/)
    if (!match) continue
    const pid = Number(match[1])
    parents.set(pid,Number(match[2]))
    const label = detectAgent(match[3])
    if (label !== 'Other command') labels.set(pid,label)
  }
  const owners = new Map()
  for (const pid of parents.keys()) {
    if (pid === process.pid) continue
    let ancestor = pid
    const seen = new Set()
    while (ancestor && !labels.has(ancestor) && !seen.has(ancestor)) {
      seen.add(ancestor)
      ancestor = parents.get(ancestor)
    }
    if (labels.has(ancestor)) owners.set(pid,labels.get(ancestor))
    else if (all) owners.set(pid,'Other process')
  }
  return owners
}

async function snapshot(root, port) {
  const device = typeof root === 'string'
  const select = tree => device ? deviceOwners(tree,root === 'all') : family(root,tree)
  function extract(data, owners) {
    const result = peers(platform,data,owners,port)
    if (device) for (const peer of result.values()) peer.agent = owners.get(peer.pid)
    return result
  }
  const platform = process.platform
  if (platform === 'win32') {
    const script = `
      $ErrorActionPreference = 'Stop'
      Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.Name)" }
      '---'
      Get-NetTCPConnection | Where-Object State -eq Established | ForEach-Object { "$($_.OwningProcess) $($_.RemoteAddress):$($_.RemotePort)" }
    `
    const {stdout} = await run(process.env.SystemRoot+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',script], options)
    const [tree,data] = stdout.split('---')
    return extract(data,select(tree))
  }
  const tree = await run('ps',['-A','-o',device ? 'pid=,ppid=,comm=' : 'pid=,ppid='],options)
  const owners = select(tree.stdout)
  if (!owners.size) return new Map()
  const mac = platform === 'darwin'
  const args = mac ? ['-nP',...(device ? [] : ['-a','-p',[...owners].join(',')]),'-iTCP','-sTCP:ESTABLISHED','-Fpn']
    : ['-Hntp','state','established']
  try {
    const {stdout} = await run(mac ? '/usr/sbin/lsof' : 'ss',args,options)
    return extract(stdout,owners)
  } catch (err) {
    if (mac && err.code === 1 && !err.stderr && !err.stdout) return new Map()
    throw err
  }
}

export function monitor(pid, port, emit, failed, sampled) {
  let stopped = false, timer, prior = new Map()
  async function poll() {
    let current
    try { current = await snapshot(pid,port) }
    catch {
      if (!stopped && failed) failed()
      else if (!stopped) console.error('[ai-watcher] TCP sampling unavailable. Check OS tools and permissions. Proxy monitoring continues.')
      return
    }
    if (stopped) return
    for (const [key,peer] of current) {
      if (!prior.has(key)) emit({...peer,type:'TCP',time:new Date().toISOString()})
    }
    sampled?.()
    prior = current
    timer = setTimeout(poll,1000)
  }
  poll()
  return () => { stopped = true; clearTimeout(timer) }
}
