import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync,
  unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { readAudit } from './audit.mjs'

const segment = /^events-(\d{12})\.jsonl$/
const marker = '.ai-watcher-journal-v1'
const lock = '.writer.lock'

function check(path, directory = false) {
  const s = lstatSync(path)
  if ((directory ? !s.isDirectory() : !s.isFile() || s.nlink !== 1) ||
      (process.platform !== 'win32' && (s.uid !== process.getuid() || (s.mode & 0o077))))
    throw Error('Use a private, owner-only journal without links.')
  return s
}

function segments(dir) {
  check(dir, true)
  check(join(dir,marker))
  const names = readdirSync(dir).filter(n => n !== lock && n !== marker).sort()
  if (names.length > 4 || names.some(n => !segment.test(n)))
    throw Error('Expected a dedicated AI Watcher journal directory.')
  return names.map(name => {
    const path = join(dir, name)
    return {path, index:Number(name.match(segment)[1]), stat:check(path)}
  })
}

// Keep the same active segment across launches, including short-lived commands.
export function journal(directory, limit = 1048576) {
  const dir = resolve(directory)
  try { mkdirSync(dir, {mode:0o700}) } catch (e) { if (e.code !== 'EEXIST') throw e }
  check(dir, true)
  const key = join(dir, lock)
  writeFileSync(key, String(process.pid), {flag:'wx', mode:0o600})
  let fd, size = 0, files, closed = false
  function close() {
    if (closed) return
    closed = true
    process.off('exit', close)
    try { if (fd !== undefined) closeSync(fd) } finally { unlinkSync(key) }
  }
  function rotate() {
    const id = (files.at(-1)?.index ?? 0) + 1
    if (id > 999999999999) throw Error('Journal full')
    const path = join(dir, 'events-' + String(id).padStart(12,'0') + '.jsonl')
    if (fd !== undefined) { closeSync(fd); fd = undefined }
    if (files.length === 4) {
      const old = files.shift()
      const now = check(old.path)
      if (now.ino !== old.stat.ino || now.dev !== old.stat.dev) throw Error('Segment replaced')
      unlinkSync(old.path)
    }
    fd = openSync(path, 'wx', 0o600)
    files.push({path,index:id,stat:fstatSync(fd)})
    size = 0
  }
  try {
    if (readdirSync(dir).length === 1)
      writeFileSync(join(dir,marker), '', {flag:'wx',mode:0o600})
    files = segments(dir)
    if (files.some(f => f.stat.size > limit)) throw Error('Oversized journal segment')
    const last = files.at(-1)
    if (last) {
      fd = openSync(last.path,'a+')
      size = fstatSync(fd).size
      const end = Buffer.alloc(1)
      if (size) readSync(fd,end,0,1,size-1)
      // Never join a truncated record from a crash to the next event.
      if (size && end[0] !== 10) size = limit
    }
    process.once('exit', close)
  } catch (e) { close(); throw e }
  return {close, write({time,type,host,port,approved,blocked,agent}) {
    if (closed) return
    try {
      const data = Buffer.from(JSON.stringify({time,type,host,port,approved,blocked,agent})+'\n')
      if (data.length > limit) throw Error('Oversized event')
      if (fd === undefined || size + data.length > limit) rotate()
      writeFileSync(fd,data)
      size += data.length
    } catch {
      close()
      console.error('[ai-watcher] Journal write failed. Continuing without logging.')
    }
  }}
}

export async function review(args) {
  const {values,positionals} = parseArgs({args,allowPositionals:true,options:{
    since:{type:'string'}, limit:{type:'string',default:'20'}, alerts:{type:'boolean'},
    json:{type:'boolean'}, agent:{type:'string'}
  }})
  const span = values.since?.match(/^([1-9]\d{0,4})([mhd])$/)
  if (!positionals.length || (values.since !== undefined && !span) || !/^(?:[1-9]\d{0,2}|1000)$/.test(values.limit))
    throw Error('Use --review DIR or FILE... [--since 30m|24h|7d] [--alerts] [--agent NAME] [--limit 1..1000] [--json]')
  const cutoff = span ? Date.now() - Number(span[1])*({m:60000,h:3600000,d:86400000}[span[2]]) : -Infinity
  const files = positionals.flatMap(p => lstatSync(p).isDirectory() ? segments(p).map(f=>f.path) : [p])
  const counts = {Approved:0,Warning:0,Blocked:0,Listed:0,Unlisted:0}
  const rows = []
  const skipped = await readAudit([...new Set(files.map(p=>resolve(p)))], row => {
    if (row.ms < cutoff || (values.agent !== undefined && row.agent !== values.agent) ||
        (values.alerts && ['Approved','Listed'].includes(row.decision))) return
    if (rows.length >= 100000) throw Error('Too many matches. Narrow the review window.')
    counts[row.decision]++
    const {time,agent,decision,type,host,port} = row
    rows.push({time:new Date(row.ms).toISOString(),agent,decision,type,host,port})
  })
  rows.sort((a,b)=>b.time.localeCompare(a.time))
  const events = rows.slice(0,Number(values.limit))
  if (values.json) return console.log(JSON.stringify({matched:rows.length,skipped,counts,events}))
  console.log('Matched',rows.length,'| Showing',events.length,'| Invalid records skipped',skipped)
  console.log(Object.entries(counts).map(([key,n])=>key+' '+n).join(' | '))
  const safe = s => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,'?')
  for (const e of events) console.log(e.time,e.decision,e.type,safe(e.host),'port',e.port,safe(e.agent))
}
