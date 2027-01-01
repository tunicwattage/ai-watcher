import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { journal } from './journal.mjs'

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(),'aw-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const review = (...args) => execFileSync(process.execPath,['watch.mjs','--review',...args],{encoding:'utf8'})
const event = {time:new Date().toISOString(),type:'HTTP',host:'test.example',port:80,
  approved:false,blocked:true,agent:'Codex',pid:555,path:'private'}

test('journal resumes, rejects competing writers and bounds retention across launches', t=>{
  const dir = temp(t)
  for (let i=0;i<12;i++) {
    const writer = journal(dir,300)
    assert.throws(()=>journal(dir),/EEXIST/)
    writer.write({...event,port:80+i})
    writer.close()
  }
  const files = readdirSync(dir).filter(f=>f.endsWith('.jsonl'))
  assert.equal(files.length,4)
  for (const file of files) {
    assert.ok(statSync(join(dir,file)).size <= 300)
    assert.doesNotMatch(readFileSync(join(dir,file),'utf8'),/pid|private/)
  }
  const report = JSON.parse(review(dir,'--since','1h','--json','--agent','Codex'))
  assert.equal(report.matched,8)
  assert.deepEqual(report.events.map(e=>e.port).sort(),[84,85,86,87,88,89,90,91])
})

test('never adopts preexisting logs without a journal marker', t=>{
  const dir = temp(t)
  const other = join(dir,'events-000000000001.jsonl')
  writeFileSync(other,'unrelated',{mode:0o600})
  assert.throws(()=>journal(dir))
  assert.equal(readFileSync(other,'utf8'),'unrelated')
})

test('terminal review filters, sorts, limits only displayed rows and handles corrupt lines', t=>{
  const path = join(temp(t),'audit.jsonl')
  writeFileSync(path,['broken',JSON.stringify({...event,time:'2020-01-01T00:00:00Z'}),
    JSON.stringify({...event,approved:true,blocked:false}),JSON.stringify({...event,host:'x\x1b[31m'})].join('\n'))
  const report = JSON.parse(review(path,'--alerts','--limit','1','--json'))
  assert.equal(report.matched,2)
  assert.equal(report.skipped,1)
  assert.equal(report.events.length,1)
  assert.equal(report.events[0].time,event.time)
  assert.doesNotMatch(review(path,'--since','24h'),/\x1b/)
  assert.equal(JSON.parse(review(path,'--since','24h','--alerts','--json')).matched,1)
})
