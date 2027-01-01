import { createReadStream, statSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { basename } from 'node:path'

import { openSync, writeFileSync, closeSync, fstatSync, lstatSync, unlinkSync } from 'node:fs'

export function auditFile(path, limit = 0, keep = 0) {
  if (!path) return {write() {}, close() {}}
  const owned = []
  let fd, size = 0, part = 0, failed = false
  function next() {
    const name = part ? path + '.' + String(part).padStart(6,'0') + '.jsonl' : path
    const fresh = openSync(name, 'wx', 0o600)
    if (fd !== undefined) closeSync(fd)
    fd = fresh
    size = 0
    part++
    if (!keep) return
    owned.push({name,stat:fstatSync(fd,{bigint:true})})
    if (owned.length > keep) {
      const old = owned.shift()
      const now = lstatSync(old.name,{bigint:true})
      if (now.ino !== old.stat.ino || now.dev !== old.stat.dev || !now.isFile())
        throw Error('Audit segment replaced')
      unlinkSync(old.name)
    }
  }
  next()
  return {
    write({time,type,host,port,approved,pid,blocked,agent,approval}) {
      if (failed) return
      try {
        const line = JSON.stringify({time,type,host,port,approved,pid,blocked,agent,approval}) + '\n'
        const bytes = Buffer.byteLength(line)
        if (limit && size && size + bytes > limit) next()
        writeFileSync(fd, line)
        size += bytes
      } catch {
        failed = true
        console.error('[ai-watcher] Audit write or rotation failed. Continuing without file logging.')
      }
    },
    close() { closeSync(fd) }
  }
}

export function auditRow(event,session,label='') {
  const {time,type,host,port,pid,approved,blocked,agent,approval} = event
  if (!['CONNECT','HTTP','TCP'].includes(type) || typeof host !== 'string' ||
      host.length > 253 || typeof time !== 'string' || !Number.isFinite(Date.parse(time)) || Math.abs(Date.parse(time)) > 253402300799999 ||
      !Number.isInteger(port) || typeof approved !== 'boolean') return
  const decision = type === 'TCP' ? (approved ? 'Listed' : 'Unlisted') :
    blocked === true ? 'Blocked' : approved ? 'Approved' : 'Warning'
  const row = {time,type,host,port,pid:Number.isInteger(pid) ? pid : '',decision,session,approval:typeof approval==='string'?approval.slice(0,20):'',agent:typeof agent === 'string' ? agent.slice(0,48) : label}
  Object.defineProperty(row,'ms',{value:Date.parse(time)})
  return row
}

export async function readAudit(files,add) {
  let skipped = 0
  let remaining = 64 * 1024 * 1024
  for (const file of files) {
    const stat = statSync(file)
    remaining -= stat.size
    if (!stat.isFile() || remaining < 0) throw Error('Select regular audit files totaling at most 64 MiB.')
    if (!stat.size) continue
    let ordinal = 0
    const lines = createInterface({input:createReadStream(file,{end:Math.max(0,stat.size-1)}),crlfDelay:Infinity})
    for await (const line of lines) {
      ordinal++
      if (!line) continue
      if (line.length > 8192) { skipped++; continue }
      let event
      try { event = JSON.parse(line) } catch { skipped++; continue }
      const row = event && auditRow(event,basename(file))
      if (row) add(row,file,ordinal)
      else skipped++
    }
  }
  return skipped
}
