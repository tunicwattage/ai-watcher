import { behavior, describe } from './behavior.mjs'
import { policy } from './policy.mjs'
import { constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync,
  unlinkSync, writeFileSync, readFileSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { readAudit } from './audit.mjs'

const segment = /^events-(\d{12})\.jsonl$/
const marker = '.ai-watcher-journal-v1'
const lock = '.writer.lock'
const cursor = '.review-position'
const day = 86400000
const internal = new Set([lock,marker,cursor,marker+'.tmp',cursor+'.tmp','.expire.tmp','.review.lock'])

// Only clean reserved scratch files while holding their writer or review lock.
function discardScratch(path) {
  try { check(path) } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  unlinkSync(path)
}

function verifySegment(file,stat=check(file.path)) {
  if (stat.ino !== file.stat.ino || stat.dev !== file.stat.dev || stat.nlink !== 1)
    throw Error('Segment replaced')
}

function replace(path, data, temp = path+'.tmp') {
  writeFileSync(temp,data,{flag:'wx',mode:0o600})
  try { renameSync(temp,path) } catch (error) { unlinkSync(temp); throw error }
}

function settings(dir, changes = {}) {
  const path = join(dir,marker)
  check(path)
  const raw = readFileSync(path,'utf8')
  const {mb,days} = {mb:4,days:0,...JSON.parse(raw || '{}'),...changes}
  if (!Number.isInteger(mb) || mb < 1 || mb > 64 || !Number.isInteger(days) || days < 0 || days > 3650)
    throw Error('Invalid journal retention settings')
  return {mb,days}
}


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
  const names = readdirSync(dir).filter(n => !internal.has(n)).sort()
  // A crash between exclusive creation and eviction can leave one empty tail.
  if (names.some(n => !segment.test(n)) || names.length > 65 ||
      (names.length === 65 && check(join(dir,names.at(-1))).size !== 0))
    throw Error('Expected a dedicated AI Watcher journal directory.')
  return names.map(name => {
    const path = join(dir, name)
    return {path, index:Number(name.match(segment)[1]), stat:check(path)}
  })
}

// Keep the same active segment across launches, including short-lived commands.
export function journal(directory, limit = 1048576, changes = {}) {
  const dir = resolve(directory)
  try { mkdirSync(dir, {mode:0o700}) } catch (e) { if (e.code !== 'EEXIST') throw e }
  check(dir, true)
  const key = join(dir, lock)
  writeFileSync(key, String(process.pid), {flag:'wx', mode:0o600})
  let timer, mb, days, fd, size = 0, files, closed = false
  function close() {
    if (closed) return
    closed = true
    clearInterval(timer)
    process.off('exit', close)
    try { if (fd !== undefined) closeSync(fd) } finally { unlinkSync(key) }
  }
  function removeFirst() {
    const old = files[0]
    verifySegment(old)
    unlinkSync(old.path)
    files.shift()
  }
  function rotate() {
    const id = (files.at(-1)?.index ?? 0) + 1
    if (id > 999999999999) throw Error('Journal full')
    const path = join(dir, 'events-' + String(id).padStart(12,'0') + '.jsonl')
    if (fd !== undefined) { closeSync(fd); fd = undefined }
    fd = openSync(path, 'wx', 0o600)
    const fresh = {path,index:id,stat:fstatSync(fd)}
    if (files.length === mb) {
      try { removeFirst() } catch (error) {
        closeSync(fd)
        fd = undefined
        verifySegment(fresh)
        unlinkSync(path)
        throw error
      }
    }
    files.push(fresh)
    size = 0
  }
  function maintain() {
    if (fd !== undefined) { closeSync(fd); fd = undefined }
    if (days) {
      const cutoff = Date.now() - days*day
      for (const file of files) {
        verifySegment(file)
        const data = readFileSync(file.path,'utf8')
        // Preserve line positions so a checkpoint survives mixed-age segments.
        const fresh = data.split('\n').map(line => {
          if (!line) return ''
          try { if (Date.parse(JSON.parse(line).time) >= cutoff) return line } catch {}
          return ''
        }).join('\n')
        if (fresh !== data) {
          verifySegment(file)
          replace(file.path,fresh,join(dir,'.expire.tmp'))
          file.stat = check(file.path)
        }
      }
    }
    const last = files.at(-1)
    if (last) {
      verifySegment(last)
      fd = openSync(last.path,constants.O_RDWR | constants.O_APPEND | (constants.O_NOFOLLOW || 0))
      verifySegment(last,fstatSync(fd))
      size = fstatSync(fd).size
      const end = Buffer.alloc(1)
      if (size) readSync(fd,end,0,1,size-1)
      // Never join a truncated record from a crash to the next event.
      if (size && end[0] !== 10) size = limit
    }
  }
  try {
    if (readdirSync(dir).length === 1)
      writeFileSync(join(dir,marker), '', {flag:'wx',mode:0o600})
    files = segments(dir)
    if (files.some(f => f.stat.size > limit)) throw Error('Oversized journal segment')
    const config = settings(dir,changes)
    discardScratch(join(dir,marker+'.tmp'))
    discardScratch(join(dir,'.expire.tmp'))
    mb = config.mb
    days = config.days
    if (Object.keys(changes).length) replace(join(dir,marker),JSON.stringify(config))
    while (files.length > mb) removeFirst()
    maintain()
    if (days) timer = setInterval(() => {
      try { maintain() } catch {
        close()
        console.error('[ai-watcher] Expiration failed. Continuing without logging.')
      }
    },3600000).unref()
    process.once('exit', close)
  } catch (e) { close(); throw e }
  return {close, get closed() { return closed }, write({time,type,host,port,approved,blocked,agent,approval}) {
    if (closed) return
    try {
      const data = Buffer.from(JSON.stringify({time,type,host,port,approved,blocked,agent,approval})+'\n')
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

export async function liveBaseline(dir,approved,label) {
  const model = behavior()
  const {days} = settings(dir)
  const now = Date.now()
  const cutoff = days ? now-days*day : -Infinity
  const skipped = await readAudit(segments(dir).map(f=>f.path),row=>{
    if (row.ms>=cutoff && row.ms<=now && (!label || row.agent===label)) model.observe(row,'prior')
  })
  const summary = model.start(approved)
  for (const a of summary.agents) {
    console.error('[ai-watcher] POLICY DRIFT',JSON.stringify({agent:a.agent,count:a.drift.length,examples:a.drift.slice(0,5)}))
  }
  if (skipped || model.omitted) console.error('[ai-watcher] Incomplete baseline. Check journal records and limits.')
  return model
}

const safe = s => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,'?')
const usage = 'Use --review DIR or FILE... [--since 24h | --since-last-review | --digest daily|weekly [--repeat]] [--summary] [--allow FILE | --claude FILE | --codex FILE] [--alerts] [--agent NAME] [--limit 1..1000] [--json]'

export async function review(args) {
  const {values:v,positionals:paths} = parseArgs({args,allowPositionals:true,options:{
    since:{type:'string'}, limit:{type:'string',default:'20'}, alerts:{type:'boolean'},
    json:{type:'boolean'}, agent:{type:'string'}, 'since-last-review':{type:'boolean'},
    summary:{type:'boolean'}, allow:{type:'string'},claude:{type:'string'},codex:{type:'string'},
    digest:{type:'string'}, repeat:{type:'boolean'}
  }})
  const policies = ['allow','claude','codex'].filter(k=>v[k]!==undefined)
  if (policies.length>1) throw Error('Select a single policy for comparison.')
  v.source = policies[0]
  const incremental = v['since-last-review']
  const span = v.since?.match(/^([1-9]\d{0,4})([mhd])$/)
  if (!paths.length || (v.since !== undefined && !span) || !/^(?:[1-9]\d{0,2}|1000)$/.test(v.limit) ||
      (v.digest !== undefined && (!['daily','weekly'].includes(v.digest) || span)) ||
      (v.repeat && !v.digest) || (incremental && (v.digest || span || v.alerts || v.agent !== undefined ||
        paths.length !== 1 || !lstatSync(paths[0]).isDirectory()))) throw Error(usage)
  const interval = v.digest === 'weekly' ? 7*day : day
  const window = v.digest ? interval : span ? Number(span[1])*({m:60000,h:3600000,d:day}[span[2]]) : Infinity
  if (incremental) {
    check(paths[0],true)
    check(join(paths[0],marker))
    const key = join(paths[0],'.review.lock')
    writeFileSync(key,String(process.pid),{flag:'wx',mode:0o600})
    try {
      discardScratch(join(paths[0],cursor+'.tmp'))
      await report(paths,v,window)
    } finally { unlinkSync(key) }
    return
  }
  await report(paths,v,window)
  if (v.repeat) {
    const tick = async () => {
      try { await report(paths,v,window) }
      catch (error) { console.error('[ai-watcher] Digest failed:',error.message) }
      setTimeout(tick,interval)
    }
    setTimeout(tick,interval)
  }
}

async function report(paths,v,window) {
  const now = Date.now()
  const target = v['since-last-review'] && join(paths[0],cursor)
  let previous = {index:0,line:0}
  if (target) {
    try {
      check(target)
      previous = JSON.parse(readFileSync(target,'utf8'))
      if (![previous.index,previous.line].every(n=>Number.isSafeInteger(n) && n>=0))
        throw Error('Invalid review position')
    } catch (e) { if (e.code !== 'ENOENT') throw e }
  }
  const sources = new Map()
  for (const path of paths.map(p=>resolve(p))) {
    if (!lstatSync(path).isDirectory()) {
      if (!sources.has(path)) sources.set(path,{cutoff:now-window})
      continue
    }
    const {days} = settings(path)
    const cutoff = now - Math.min(window,days ? days*day : Infinity)
    for (const file of segments(path)) sources.set(file.path,{index:file.index,cutoff,retained:days ? now-days*day : -Infinity})
  }
  const model = v.summary || v.digest || v.source ? behavior() : null
  const approved = v.source ? policy('--'+v.source,readFileSync(v[v.source],'utf8')) : null
  const counts = {Approved:0,Warning:0,Blocked:0,Listed:0,Unlisted:0}
  const rows = [], hosts = new Map()
  let matched = 0, next = previous
  const limit = Number(v.limit)
  const newest = (a,b)=>b.time.localeCompare(a.time)
  const skipped = await readAudit([...sources.keys()],(row,file,line)=>{
    const {index,cutoff,retained=-Infinity} = sources.get(file)
    if (row.ms < retained || (v.agent !== undefined && row.agent !== v.agent)) return
    if (v.digest && row.ms > now) return
    if ((target && (index < previous.index || (index === previous.index && line <= previous.line))) || row.ms < cutoff) {
      model?.observe(row,row.ms >= now-2*window && !target ? 'previous' : 'prior')
      return
    }
    if (!target || rows.length < limit) model?.observe(row,'current')
    const alert = !['Approved','Listed'].includes(row.decision)
    if (v.alerts && !alert) return
    matched++
    counts[row.decision]++
    if (v.digest && alert) hosts.set(row.host,(hosts.get(row.host)||0)+1)
    if (target && rows.length === limit) return
    next = {index,line}
    const {agent,decision,type,host,port} = row
    rows.push({time:new Date(row.ms).toISOString(),agent,decision,type,host,port})
    if (!target && rows.length >= limit*2) { rows.sort(newest); rows.length = limit }
  })
  if (!target) rows.sort(newest)
  const events = rows.slice(0,limit)
  const result = {matched,skipped,counts,events}
  const lines = []
  if (v.digest) {
    const top = [...hosts].sort((a,b)=>b[1]-a[1]).slice(0,5)
    result.digest = {period:v.digest,from:new Date(now-window).toISOString(),to:new Date(now).toISOString(),topAlerts:top}
    lines.push(v.digest+' digest | '+result.digest.from+' to '+result.digest.to+' | retained records')
    for (const [host,n] of top) lines.push('Alerts '+n+' '+safe(host))
  }
  if (model) {
    result.summary = model.summarize(approved)
    if (v.alerts) lines.push('Summary includes approved activity. The event list is filtered.')
    lines.push(...describe(result.summary))
  }
  lines.push('Matched '+matched+' | Showing '+events.length+' | Invalid records skipped '+skipped)
  lines.push(Object.entries(counts).map(([key,n])=>key+' '+n).join(' | '))
  for (const e of events) lines.push([e.time,e.decision,e.type,safe(e.host),'port',e.port,safe(e.agent)].join(' '))
  if (target && matched > limit) lines.push('Run again for the next page.')
  const output = v.json ? JSON.stringify(result) : lines.join('\n')
  await new Promise((ok,fail)=>process.stdout.write(output+'\n',error=>error ? fail(error) : ok()))
  if (target && next !== previous) replace(target,JSON.stringify(next))
}
