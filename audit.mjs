import { openSync, writeFileSync, closeSync } from 'node:fs'

// Exclusive creation avoids following existing links or appending to unrelated files.
export function auditFile(path) {
  if (!path) return {write() {}, close() {}}
  const fd = openSync(path, 'wx', 0o600)
  let failed = false
  return {
    write({time,type,host,port,approved,pid}) {
      if (failed) return
      try {
        writeFileSync(fd, JSON.stringify({time,type,host,port,approved,pid}) + '\n')
      } catch {
        failed = true
        console.error('[ai-watcher] Audit write failed. Continuing without file logging.')
      }
    },
    close() { closeSync(fd) }
  }
}
