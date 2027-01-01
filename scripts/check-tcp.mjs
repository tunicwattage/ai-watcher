import { createServer } from 'node:net'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(),'aw-check-'))
const audit = join(dir,'sample.jsonl')
const server = createServer(socket => socket.on('error',()=>{}))
server.listen(0,'127.0.0.1')
await once(server,'listening')
try {
  const port = server.address().port
  const code = `require('node:net').connect(${port},'127.0.0.1'); setTimeout(()=>process.exit(),6000)`
  const child = spawn(process.execPath,['watch.mjs','--tcp','--audit',audit,
    '--allow','example.txt','--',process.execPath,'-e',
    'require("node:child_process").spawn(process.execPath,["-e",'+JSON.stringify(code)+'])'],
    {stdio:'inherit'})
  const [status] = await once(child,'exit')
  assert.equal(status,0)
  const rows = readFileSync(audit,'utf8').split('\n').filter(Boolean).map(row => JSON.parse(row))
  const hits = rows.filter(row => row.type === 'TCP' && row.host === '127.0.0.1' && row.port === port)
  assert.equal(hits.length,1)
  assert.ok(hits[0].pid && !hits[0].approved)
  console.log('Observed a direct TCP peer of a descendant exactly once.')
} finally {
  server.close()
  rmSync(dir,{recursive:true,force:true})
}
