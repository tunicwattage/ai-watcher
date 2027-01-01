// Exercise the actual installed launcher with only OS commands on PATH.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

if (!process.argv[2]) throw Error('Supply the installed ai-watcher or ai-watcher.cmd path')
const windows = process.platform === 'win32'
const dir = mkdtempSync(join(tmpdir(),'aw-standalone-'))
const env = {...process.env}
for (const key of Object.keys(env)) {
  if (/^(path|node_options|node_path|node_use_env_proxy)$/i.test(key)) delete env[key]
}
env.PATH = windows ? join(process.env.SystemRoot,'System32') : '/usr/bin:/bin'
env.AW_TEST_LAUNCHER = resolve(process.argv[2])
const opts = {cwd:dir, env, encoding:'utf8', timeout:20000}
try {
  assert.ok(spawnSync('node',['--version'],opts).error?.code === 'ENOENT',
    'This test needs a system PATH without node')
  writeFileSync(join(dir,'rules.txt'),'example.org')
  const args = ['--block','--audit','audit.jsonl','--allow','rules.txt','--',
    windows?'curl.exe':'curl','-sS','--max-time','5','-o',windows?'NUL':'/dev/null','http://fixture.invalid/']
  const result = windows ?
    spawnSync(join(env.PATH,'cmd.exe'),['/d','/s','/c','""%AW_TEST_LAUNCHER%" '+args.join(' ')+'"'],
      {...opts,windowsVerbatimArguments:true}) :
    spawnSync(env.AW_TEST_LAUNCHER,args,opts)
  assert.equal(result.status,0,result.stderr)
  const row=JSON.parse(readFileSync(join(dir,'audit.jsonl'),'utf8'))
  assert.equal(row.host,'fixture.invalid')
  assert.equal(row.blocked,true)
  console.log(process.platform,process.arch,'Standalone launch and proxy block passed without node on PATH.')
} finally {
  rmSync(dir,{recursive:true,force:true})
}
