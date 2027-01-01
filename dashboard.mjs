import http from 'node:http'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createReadStream, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { basename } from 'node:path'

export async function dashboard(files = [], block = false) {
  const mode = files.length ? 'History' : block ? 'Blocking' : 'Monitoring'
  const token = randomBytes(24).toString('hex')
  const page = readFileSync(new URL('./dashboard.html', import.meta.url))
  const rows = []
  let skipped = 0, total = 0
  function add({time,type,host,port,pid,approved,blocked},session='Live') {
    if (!['CONNECT','HTTP','TCP'].includes(type) || typeof host !== 'string' ||
        host.length > 253 || typeof time !== 'string' || !Number.isFinite(Date.parse(time)) ||
        !Number.isInteger(port) || typeof approved !== 'boolean') { skipped++; return }
    const decision = type === 'TCP' ? (approved ? 'Listed' : 'Unlisted') :
      blocked === true ? 'Blocked' : approved ? 'Approved' : 'Warning'
    const row = {time,type,host,port,pid:Number.isInteger(pid) ? pid : '',decision,session}
    if (files.length && rows.length >= 100000) throw Error('History exceeds 100,000 events. Select fewer segments.')
    rows[total++ % 100000] = row
  }
  for (const file of files) {
    const lines = createInterface({input:createReadStream(file),crlfDelay:Infinity})
    for await (const line of lines) {
      let event
      try { event = JSON.parse(line) } catch { skipped++; continue }
      if (event) add(event,basename(file))
      else skipped++
    }
  }
  if (files.length) rows.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
  let origin
  const server = http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    if (req.method !== 'GET' || req.headers.host !== origin.slice(7) ||
        (req.headers.origin && req.headers.origin !== origin)) return res.writeHead(403).end()
    if (req.url === '/') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
    if (!req.url.startsWith('/events?') || req.headers.authorization !== 'Bearer '+token)
      return res.writeHead(403).end()
    const params = new URLSearchParams(req.url.slice(8))
    const term = (params.get('q') || '').toLowerCase()
    const filter = params.get('filter')
    const offset = Math.max(0,Number(params.get('offset')) || 0)
    const items = []
    let matches = 0, blocked = 0, warnings = 0
    for (let i=total-1; i>=total-rows.length; i--) {
      const row = rows[i % 100000]
      if (filter && row.decision !== filter) continue
      if (term && !Object.values(row).join(' ').toLowerCase().includes(term)) continue
      if (row.decision === 'Blocked') blocked++
      if (['Warning','Unlisted'].includes(row.decision)) warnings++
      if (matches++ >= offset && items.length < 50) items.push(row)
    }
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({
      mode,total,skipped,items,matches,blocked,warnings,retained:rows.length
    }))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  origin = 'http://127.0.0.1:'+server.address().port
  const url = origin+'/#'+token
  console.error('[ai-watcher] Private dashboard link',url)
  return {url, add, close(){server.close();server.closeAllConnections()}}
}
