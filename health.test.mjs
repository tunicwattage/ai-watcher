import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { setup } from './setup.mjs'
import { heartbeat, health } from './health.mjs'
import { reportNotification } from './notify.mjs'

function home(t) {
  const root = mkdtempSync(join(tmpdir(),'aw-health-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return root
}

test('quiet scans update health, stale interval survives restart, reinstall resets state',t=>{
  const dir = home(t)
  const beat = heartbeat(dir,'id')
  assert.equal(health(dir,'id').state,'unknown')
  beat.sample(0)
  beat.sample(10000)
  assert.equal(health(dir,'id',119999).state,'healthy')
  assert.equal(health(dir,'id',120000).state,'stale')
  beat.stop()
  assert.equal(health(dir,'id',120001).state,'stopped')
  heartbeat(dir,'id').sample(150000)
  const resumed = health(dir,'id',150001)
  assert.equal(resumed.state,'healthy')
  assert.deepEqual(resumed.gaps,[{from:new Date(0).toISOString(),to:new Date(150000).toISOString()}])
  assert.equal(health(dir,'other').state,'unknown')
  assert.equal(health(dir,'id',100).state,'clock mismatch')
})

test('gaps stay bounded and report windows exclude older gaps',t=>{
  const dir = home(t)
  const beat = heartbeat(dir,'id')
  for(let n=0;n<50;n++) beat.sample(n*150000)
  assert.equal(health(dir,'id',49*150000).gaps.length,32)
  assert.equal(health(dir,'id',49*150000,10000).gaps.length,1)
  assert.ok(readFileSync(join(dir,'health.json')).length<2048)
})

function answer(text,preview) {
  return setup(preview,Readable.from([text]),new Writable({write(chunk,encoding,done){done()}}))
}

test('wizard previews valid choices, requires confirmation and handles EOF',async()=>{
  let plan
  const preview = args=>{ plan = args }
  const yes = await answer('missing.file\nexample.txt\nweekly\n25:00\n07:30\ny\n65\n8\n30\nyes\n',preview)
  assert.deepEqual(yes,plan)
  assert.deepEqual(plan.slice(2),['--reports','weekly','--at','07:30','--notify-reports','--journal-mb','8','--expire-days','30'])
  assert.equal(await answer('example.txt\nnone\n\n\n\n',preview),null)
  assert.equal(plan.includes('--notify-reports'),false)
  await assert.rejects(answer('example.txt\n',preview),/cancelled/)
})

test('report notifications use fixed text on every platform and propagate delivery errors',async()=>{
  for (const os of ['linux','darwin','win32']) {
    await reportNotification('daily',true,os,(cmd,args,opts,done)=>{
      const message = os==='win32' ? opts.env.AI_WATCHER_MESSAGE : args.at(-1)
      assert.equal(message,'Your daily report is ready. Check monitoring coverage.')
      assert.equal(opts.timeout,5000)
      done()
    })
  }
  await assert.rejects(reportNotification('weekly',false,'linux',(_c,_a,_o,done)=>done(Error('unavailable'))))
})

test('corrupt health metadata reports unknown and recovers on the next scan',t=>{
  const dir = home(t)
  for (const bad of ['{', 'null', JSON.stringify({id:'id',first:1,last:2,stopped:false,gaps:[null]})]) {
    writeFileSync(join(dir,'health.json'),bad)
    assert.equal(health(dir,'id').state,'unknown')
    heartbeat(dir,'id').sample(1000)
    assert.equal(health(dir,'id',1001).state,'healthy')
  }
})
