// Portable shell and packaging checks. This deliberately does not run Apple frameworks.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Script } from 'node:vm'

const root = mkdtempSync(join(tmpdir(),'AI Watcher Mac '))
try {
  const archive=resolve(process.argv[2])
  execFileSync('unzip',['-q',archive],{cwd:root})
  new Script(readFileSync(join(root,'payload/tray/mac.js'),'utf8'))
  const stub=join(root,'bin')
  mkdirSync(stub)
  writeFileSync(join(stub,'uname'),'#!/bin/sh\nif [ "$1" = -s ]; then echo Darwin; else echo "$FIXTURE_CPU"; fi\n',{mode:0o755})
  for (const [arch,cpu] of [['arm64',0x100000c],['x64',0x1000007]]) {
    const bin=join(root,'payload/node-darwin-'+arch)
    const data=readFileSync(bin)
    assert.equal(data.readUInt32LE(0),0xfeedfacf)
    assert.equal(data.readUInt32LE(4),cpu)
    assert.equal(data.readUInt32LE(12),2)
    assert.ok(readFileSync(join(root,'payload/LICENSE-node-darwin-'+arch)).length>1000)
    writeFileSync(bin,'#!/bin/sh\necho '+arch+' >> "$HOME/selected"\nexec "$FIXTURE_NODE" "$@"\n')
  }
  for(const cpu of ['x86_64','arm64','unsupported']){
    const home=join(root,'test user '+cpu)
    mkdirSync(home)
    const env={PATH:stub+':/usr/bin:/bin',HOME:home,FIXTURE_CPU:cpu,FIXTURE_NODE:process.execPath}
    const run=(cmd,args=[])=>execFileSync('/bin/sh',[cmd,...args],{env,cwd:root,encoding:'utf8',stdio:'pipe'})
    if(cpu==='unsupported'){assert.throws(()=>run('Install.command'));continue}
    assert.match(run('Install.command'),/Usage:/)
    assert.throws(()=>run('Install.command'))
    assert.match(run(join(home,'.local/bin/ai-watcher'),['--help']),/Usage:/)
    assert.equal(readFileSync(join(home,'selected'),'utf8'),((cpu==='arm64'?'arm64':'x64')+'\n').repeat(2))
  }
  console.log('Mac binaries, license files, simulated architecture selection, spaces, conflicts and help passed.')
} finally { rmSync(root,{recursive:true,force:true}) }
