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
