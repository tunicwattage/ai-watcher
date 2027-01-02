import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { behavior, describe } from './behavior.mjs'
import { journal, liveBaseline } from './journal.mjs'
import { policy } from './policy.mjs'
import { notifier } from './notify.mjs'

const event = {agent:'Codex',host:'api.example.org',type:'CONNECT',port:443,approved:true,
  time:new Date(Date.now()-10000).toISOString()}
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(),'aw-compare-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('first sightings and changed services are isolated by agent and normalized',()=>{
  const b = behavior()
  b.observe(event,'prior')
  assert.deepEqual(b.observe({...event,host:'API.EXAMPLE.ORG.'}),[])
  assert.deepEqual(b.observe({...event,port:80}),['new-service'])
  assert.deepEqual(b.observe({...event,port:80}),[])
  assert.deepEqual(b.observe({...event,type:'TCP'}),['new-service'])
  assert.deepEqual(b.observe({...event,agent:'Claude Code'}),['first-seen'])
  assert.deepEqual(b.observe({...event,agent:'Claude Code'}),[])
  assert.deepEqual(b.observe({...event,approved:false}),['policy-drift listed -> unlisted'])
})

test('live journal baseline survives restart and ignores one-time approvals',async t=>{
  const dir = temp(t)
  const w = journal(dir)
  w.write({...event,approval:'once'})
  w.write({...event,host:'known.example.org'})
  w.close()
  const messages = []
  t.mock.method(console,'error',(...parts)=>messages.push(parts.join(' ')))
  const b = await liveBaseline(dir,()=>false,'Codex')
  assert.equal(messages.length,1)
  assert.match(messages[0],/known\.example\.org/)
  assert.doesNotMatch(messages[0],/api\.example\.org/)
  assert.deepEqual(b.observe({...event,approved:false}),[])
  assert.deepEqual(b.observe({...event,host:'known.example.org',approved:false}),[])
})

test('policy comparison works across formats and preserves Codex denies',()=>{
  for (const approved of [
    policy('--allow','other.example.org'),
    policy('--claude',JSON.stringify({sandbox:{network:{allowedDomains:['other.example.org']}}})),
    policy('--codex','[experimental_network.domains]\n"**.example.org" = "allow"\n"api.example.org" = "deny"')
  ]) {
    const b = behavior()
    b.observe(event,'prior')
    assert.equal(b.summarize(approved).agents[0].drift[0].current,'unlisted')
    assert.equal(approved(event.host),false)
  }
})

test('review uses earlier records across files even when inputs are reversed',t=>{
  const dir = temp(t)
  const old = join(dir,'old.jsonl'), recent = join(dir,'recent.jsonl')
  const save = (path,rows)=>writeFileSync(path,rows.map(e=>JSON.stringify(e)).join('\n'))
  save(old,[{...event,time:new Date(Date.now()-7200000).toISOString()}])
  save(recent,[{...event,approved:false,blocked:true},{...event,port:8080,approved:false},
    {...event,host:'new.example.org'},{...event,agent:'Claude Code'}])
  const args = ['watch.mjs','--review',recent,old,'--summary','--since','1h','--agent','Codex','--limit','1']
  const report = JSON.parse(execFileSync(process.execPath,[...args,'--json']))
  assert.equal(report.events.length,1)
  const [a] = report.summary.agents
  assert.equal(a.events,3)
  assert.equal(a.prior,1)
  assert.deepEqual(a.firstSeen,['new.example.org'])
  assert.equal(a.newServices[0].service,'CONNECT/8080')
  assert.equal(a.drift.length,1)
  assert.equal(a.blocked,1)
  assert.equal(a.warnings,1)
  assert.match(execFileSync(process.execPath,args,{encoding:'utf8'}),/Policy drift/)
})

test('digest flags large changes and strips terminal controls from agent labels',()=>{
  const b = behavior()
  for (let i=0;i<25;i++) b.observe({...event,agent:'bad\x1bname'},i<5?'previous':'current')
  const text = describe(b.summarize()).join('\n')
  assert.match(text,/increased from 5 events.*20/)
  assert.doesNotMatch(text,/\x1b/)
})

test('first sighting notification of an approved host does not claim it was unapproved',()=>{
  const send = notifier('linux',(_cmd,args,_opts,done)=>{
    assert.match(args.at(-1),/first-seen api.example.org/)
    assert.doesNotMatch(args.at(-1),/Unapproved/)
    done()
  })
  send({...event,change:'first-seen'})
})

test('behavior notices do not silence policy warnings or a different agent',()=>{
  const messages = []
  const send = notifier('linux',(_cmd,args,_opts,done)=>{messages.push(args.at(-1));done()})
  send({...event,change:'first-seen'})
  send({...event,change:'first-seen'})
  send({...event,change:'first-seen',agent:'Claude Code'})
  send({...event,approved:false})
  assert.equal(messages.length,3)
  assert.match(messages.at(-1),/Unapproved/)
})

test('retention cutoff removes expired hosts from baselines and policy checks',t=>{
  const dir = temp(t)
  const w = journal(dir,1048576,{days:1})
  w.write({...event,host:'expired.example.org',time:'2020-01-01T00:00:00Z'})
  w.write(event)
  w.close()
  const result = JSON.parse(execFileSync(process.execPath,['watch.mjs','--review',dir,'--digest','daily','--allow','example.txt','--json']))
  assert.equal(result.summary.agents[0].baselineHosts,0)
  assert.equal(result.summary.agents[0].drift[0].current,'unlisted')
  assert.doesNotMatch(JSON.stringify(result),/expired.example.org/)
})
