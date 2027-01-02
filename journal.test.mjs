import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { renameSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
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

test('incremental review pages tied timestamps and ignores independent digests', t=>{
  const dir = temp(t)
  const writer = journal(dir)
  const page = () => JSON.parse(review(dir,'--since-last-review','--limit','1','--json'))
  writer.write({...event,port:81})
  writer.write({...event,port:82})
  const first = page()
  assert.equal(first.matched,2)
  assert.equal(first.events[0].port,81)
  const digest = JSON.parse(review(dir,'--digest','daily','--json'))
  assert.deepEqual(digest.digest.topAlerts,[[event.host,2]])
  assert.equal(page().events[0].port,82)
  assert.equal(page().matched,0)
  writer.write({...event,port:83})
  assert.equal(page().events[0].port,83)
  writer.close()
})

test('age cleanup preserves mixed segment positions and saved preferences', t=>{
  const dir = temp(t)
  const writer = journal(dir)
  writer.write({...event,time:new Date(Date.now()-2*86400000).toISOString(),host:'old.example'})
  writer.write(event)
  writer.close()
  assert.equal(JSON.parse(review(dir,'--digest','weekly','--json')).matched,2)
  assert.equal(JSON.parse(review(dir,'--digest','daily','--json')).matched,1)
  review(dir,'--since-last-review')
  journal(dir,1048576,{days:1}).close()
  const file = join(dir,readdirSync(dir).find(f=>f.endsWith('.jsonl')))
  assert.doesNotMatch(readFileSync(file,'utf8'),/old.example/)
  const resumed = journal(dir)
  resumed.write({...event,port:90})
  resumed.close()
  const result = JSON.parse(review(dir,'--since-last-review','--json'))
  assert.deepEqual(result.events.map(e=>e.port),[90])
  assert.equal(JSON.parse(review(dir,'--json')).matched,2)
})

test('reduced journal capacity persists and rejects invalid settings before pruning', t=>{
  const dir = temp(t)
  const fill = writer => {
    for (let i=0;i<10;i++) writer.write(event)
    writer.close()
  }
  const count = ()=>readdirSync(dir).filter(f=>f.endsWith('.jsonl')).length
  fill(journal(dir,300,{mb:5}))
  assert.equal(count(),5)
  assert.throws(()=>journal(dir,300,{mb:0}))
  assert.equal(count(),5)
  fill(journal(dir,300,{mb:2}))
  fill(journal(dir,300))
  assert.equal(count(),2)
})

test('invalid digest and checkpoint combinations fail without consuming history', t=>{
  const dir = temp(t)
  journal(dir).close()
  for (const args of [['--repeat'],['--digest','monthly'],['--since-last-review','--alerts']])
    assert.throws(()=>execFileSync(process.execPath,['watch.mjs','--review',dir,...args],{stdio:'ignore'}))
  assert.ok(!readdirSync(dir).includes('.review-position'))
})

test('repeat emits a second digest after the requested interval with a simulated clock',t=>{
  const dir = temp(t)
  journal(dir).close()
  for (const [period,days] of [['daily',1],['weekly',7]]) {
    const script = `
      import {review} from './journal.mjs'
      let runs = 0
      globalThis.setTimeout = (callback,delay) => {
        if (delay !== ${days}*86400000) throw Error('unexpected interval')
        if (++runs === 1) queueMicrotask(callback)
      }
      await review([process.argv[1],'--digest','${period}','--repeat','--json'])
    `
    const output = execFileSync(process.execPath,['--input-type=module','-e',script,dir],{encoding:'utf8'})
    assert.deepEqual(output.trim().split('\n').map(s=>JSON.parse(s).digest.period),[period,period])
  }
})

test('an interrupted settings or checkpoint update does not block the next owner',t=>{
  const dir = temp(t)
  const first = journal(dir)
  first.write(event)
  first.close()
  for (const name of ['.ai-watcher-journal-v1.tmp','.review-position.tmp'])
    writeFileSync(join(dir,name),'partial',{mode:0o600})
  journal(dir,1048576,{days:7}).close()
  assert.equal(JSON.parse(review(dir,'--since-last-review','--json')).matched,1)
  assert.equal(JSON.parse(review(dir,'--since-last-review','--json')).matched,0)
})

test('hourly expiration refuses a replaced segment',t=>{
  const dir = temp(t)
  let tick
  t.mock.method(globalThis,'setInterval',fn=>{ tick=fn; return {unref(){}} })
  t.mock.method(console,'error',()=>{})
  const writer = journal(dir,1048576,{days:7})
  writer.write(event)
  const path = join(dir,readdirSync(dir).find(f=>f.endsWith('.jsonl')))
  const replacement = join(dir,'other')
  writeFileSync(replacement,'unrelated',{mode:0o600})
  renameSync(replacement,path)
  tick()
  writer.close()
  assert.equal(readFileSync(path,'utf8'),'unrelated')
})

test('failed segment creation preserves the last retained history',t=>{
  const dir = temp(t)
  t.mock.method(console,'error',()=>{})
  const writer = journal(dir,200,{mb:1})
  writer.write(event)
  const original = join(dir,'events-000000000001.jsonl')
  const collision = join(dir,'events-000000000002.jsonl')
  writeFileSync(collision,'unrelated',{mode:0o600})
  writer.write(event)
  writer.close()
  assert.equal(readFileSync(collision,'utf8'),'unrelated')
  assert.equal(JSON.parse(readFileSync(original)).host,event.host)
})
