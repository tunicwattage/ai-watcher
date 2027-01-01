// Run from the checkout with the installed watch.mjs as the only argument.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const entry = resolve(process.argv[2] || 'watch.mjs')
const dir = mkdtempSync(join(tmpdir(),'ai-watcher-install-'))
const child = `
  const req = require('node:http').request(process.env.HTTP_PROXY, {
    method:'CONNECT', path:'fixture.invalid:443', agent:false
  })
  req.on('connect',(reply,socket)=>{
    socket.destroy()
    process.exitCode = reply.statusCode === 403 ? 0 : 2
  })
  req.end()
`
try {
  writeFileSync(join(dir,'policy.toml'),'[experimental_network.domains]\n"fixture.invalid" = "deny"')
  const result = spawnSync(process.execPath,[entry,'--dashboard','--block','--audit','run.jsonl',
    '--codex','policy.toml','--',process.execPath,'-e',child],{cwd:dir,timeout:15000,encoding:'utf8'})
  assert.equal(result.status,0,result.stderr)
  assert.match(result.stderr,/Private dashboard link/)
  const record = JSON.parse(readFileSync(join(dir,'run.jsonl'),'utf8'))
  assert.equal(record.host,'fixture.invalid')
  assert.equal(record.blocked,true)
  console.log(process.platform,process.arch,process.version,'Packaged CLI, Codex, dashboard startup, blocking and audit passed.')
} finally {
  rmSync(dir,{recursive:true,force:true})
}
