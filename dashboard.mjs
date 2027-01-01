import { assess } from './risk.mjs'
import { summarize } from './analytics.mjs'
import http from 'node:http'
import { once } from 'node:events'
import { randomBytes, createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { basename } from 'node:path'

export async function dashboard(files = [], block = false, rules = null, label = '', prompts = null, riskConfig) {
  if (files.length) { rules = null; prompts = null }
  const mode = files.length ? 'History' : prompts ? 'Ask before forwarding' : block ? 'Blocking' : 'Monitoring'
  const token = randomBytes(24).toString('hex')
  const page = readFileSync(new URL('./dashboard.html', import.meta.url))
  const inline = page.toString().split('<script>')[1].split('</script>')[0].replaceAll('\r\n','\n')
  const scriptHash = createHash('sha256').update(inline).digest('base64')
  const rows = []
  let skipped = 0, total = 0
  function add({time,type,host,port,pid,approved,blocked,agent,approval},session='Live') {
    if (!['CONNECT','HTTP','TCP'].includes(type) || typeof host !== 'string' ||
        host.length > 253 || typeof time !== 'string' || !Number.isFinite(Date.parse(time)) || Math.abs(Date.parse(time)) > 253402300799999 ||
        !Number.isInteger(port) || typeof approved !== 'boolean') { skipped++; return }
    const decision = type === 'TCP' ? (approved ? 'Listed' : 'Unlisted') :
      blocked === true ? 'Blocked' : approved ? 'Approved' : 'Warning'
    const row = {time,type,host,port,pid:Number.isInteger(pid) ? pid : '',decision,session,approval:typeof approval==='string'?approval.slice(0,20):'',agent:typeof agent === 'string' ? agent.slice(0,48) : label}
    Object.defineProperty(row,'ms',{value:Date.parse(time)})
    if (files.length && rows.length >= 100000) throw Error('History exceeds 100,000 events. Select fewer segments.')
    rows[total++ % 100000] = row
  }
  let remaining = 64 * 1024 * 1024
  for (const file of files) {
    const stat = statSync(file)
    remaining -= stat.size
    if (!stat.isFile() || remaining < 0) throw Error('Select regular audit files totaling at most 64 MiB.')
    const lines = createInterface({input:createReadStream(file),crlfDelay:Infinity})
    for await (const line of lines) {
      if (line.length > 8192) { skipped++; continue }
      let event
      try { event = JSON.parse(line) } catch { skipped++; continue }
      if (event) add(event,basename(file))
      else skipped++
    }
  }
  if (files.length) rows.sort((a,b)=>a.ms-b.ms)
  let origin
  const server = http.createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`)
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    if (req.headers.host !== origin.slice(7) ||
        (req.headers.origin && req.headers.origin !== origin)) return res.writeHead(403).end()
    if (req.method === 'POST' && ((req.url === '/rules' && rules) || (req.url === '/decision' && prompts)) &&
        req.headers.origin === origin && req.headers.authorization === 'Bearer '+token &&
        req.headers['content-type'] === 'application/json') {
      try {
        let body = ''
        for await (const chunk of req) {
          if (body.length + chunk.length > 1024) return res.writeHead(413).end()
          body += chunk
        }
        const change = JSON.parse(body)
        if (req.url === '/decision') {
          return res.writeHead(prompts.decide(change.id,change.action) ? 204 : 409).end()
        }
        rules.update(change)
        console.error('[ai-watcher] Session rule',change.action,change.host)
        return res.writeHead(204).end()
      } catch { return res.writeHead(400).end() }
    }
    if (req.method !== 'GET') return res.writeHead(403).end()
    if (req.url === '/') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
    if (!req.url.startsWith('/events?') || req.headers.authorization !== 'Bearer '+token)
      return res.writeHead(403).end()
    const params = new URLSearchParams(req.url.slice(8))
    const term = (params.get('q') || '').toLowerCase()
    if (term.length > 256) return res.writeHead(400).end()
    const filter = params.get('filter')
    const offset = Math.max(0,Number(params.get('offset')) || 0)
    const agent = params.get('agent')
    const agents = new Set(), selected = []
    const items = [], counts = new Map()
    const protocols = {HTTP:0,CONNECT:0,TCP:0}
    let matches = 0, blocked = 0, warnings = 0
    for (let i=total-1; i>=total-rows.length; i--) {
      const row = rows[i % 100000]
      if (row.agent) agents.add(row.agent)
      if (agent && row.agent !== agent) continue
      if (filter && row.decision !== filter) continue
      if (term && !Object.values(row).join(' ').toLowerCase().includes(term)) continue
      selected.push(row)
      counts.set(row.host,(counts.get(row.host) || 0)+1)
      protocols[row.type]++
      if (row.decision === 'Blocked') blocked++
      if (['Warning','Unlisted'].includes(row.decision)) warnings++
      if (matches++ >= offset && items.length < 50)
        items.push(rules ? {...row, current:rules.approved(row.host)} : row)
    }
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({
      assessment:assess(selected,riskConfig),pending:prompts?.list(),agents:[...agents].sort(), ...summarize(selected),
      label,profile:rules?.profile,rules:rules?.list(),unique:counts.size,protocols,
      top:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5),
      mode,total,skipped,items,matches,blocked,warnings,retained:rows.length
    }))
  })
  server.requestTimeout = 10000
  server.maxConnections = 64
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  origin = 'http://127.0.0.1:'+server.address().port
  const url = origin+'/#'+token
  console.error('[ai-watcher] Private dashboard link',url)
  return {url, add, close(){server.close();server.closeAllConnections()}}
}
