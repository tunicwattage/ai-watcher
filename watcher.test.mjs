import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { policy } from './policy.mjs'
import { createWatcher } from './proxy.mjs'

test('exact names, boundaries, IDNs and IP addresses', () => {
  const allowed = policy('--allow', '# comment\r\nEXAMPLE.org. # ok\n*.test.org\nbücher.example\n::1')
  for (const host of ['example.org','a.b.test.org','xn--bcher-kva.example','0:0:0:0:0:0:0:1'])
    assert.ok(allowed(host))
  for (const host of ['test.org','eviltest.org','a.example.org','example.org.evil','127.0.0.1'])
    assert.ok(!allowed(host))
  assert.ok(!policy('--allow','')('example.org'))
})
test('Claude settings and invalid sources', () => {
  assert.ok(policy('--claude','{"sandbox":{"network":{"allowedDomains":["api.example"]}}}')('api.example'))
  assert.throws(() => policy('--claude','{}'))
  for (const rule of ['*','*.127.0.0.1','https://example.org','a:88','a..b'])
    assert.throws(() => policy('--allow',rule))
})

async function listen(t, server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => server.stop ? server.stop() : server.close())
  return server.address().port
}
test('HTTP forwards body and strips proxy credentials without logging private fields', async t => {
  const events = []
  const port = await listen(t,createWatcher(() => false, e => events.push(e)))
  const origin = await listen(t,http.createServer((req,res) => {
    assert.equal(req.headers['proxy-authorization'], undefined)
    assert.equal(req.url,'/private?secret')
    req.pipe(res)
  }))
  const req = http.request({host:'127.0.0.1', port, method:'POST',
    path:'http://127.0.0.1:' + origin + '/private?secret',
    headers:{'proxy-authorization':'secret'}})
  req.end('private')
  const [res] = await once(req,'response')
  let body = ''
  for await (const chunk of res) body += chunk
  assert.equal(body,'private')
  assert.equal(events.length,1)
  assert.doesNotMatch(JSON.stringify(events),/private|secret/)
})
test('CONNECT carries opaque bytes and approved destinations stay quiet', async t => {
  const events = []
  const port = await listen(t,createWatcher(policy('--allow','127.0.0.1'), e => events.push(e)))
  const echo = await listen(t,net.createServer(socket => socket.pipe(socket)))
  const req = http.request({host:'127.0.0.1',port,method:'CONNECT',path:'127.0.0.1:' + echo})
  req.end()
  const [res,socket] = await once(req,'connect')
  assert.equal(res.statusCode,200)
  socket.write('opaque')
  const [data] = await once(socket,'data')
  socket.destroy()
  assert.equal(data.toString(),'opaque')
  assert.deepEqual(events,[])
})
test('wrapper reports a CONNECT attempt and preserves exit status', async () => {
  const child = spawn(process.execPath,['watch.mjs','--allow','example.txt','--',process.execPath,'-e',
    `const req = require('node:http').request(process.env.HTTPS_PROXY, {
       method:'CONNECT', path:'127.0.0.1:1', agent:false
     })
     req.on('connect', (_,socket) => {socket.destroy(); process.exitCode=17})
     req.end()`], {env:{...process.env, HTTP_PROXY:'', HTTPS_PROXY:'', ALL_PROXY:'',
       http_proxy:'', https_proxy:'', all_proxy:''}})
  let output = ''
  child.stderr.on('data', data => output += data)
  const [status] = await once(child,'close')
  assert.equal(status,17,output)
  assert.match(output,/UNAPPROVED .*"host":"127.0.0.1".*"type":"CONNECT"/)
})
test('refuses unsupported upstream settings', async () => {
  const child = spawn(process.execPath,['watch.mjs','--allow','example.txt','--',process.execPath,'-v'],
    {env:{...process.env, HTTP_PROXY:'socks://localhost:9876', http_proxy:''}})
  let output = ''
  child.stderr.on('data', data => output += data)
  const [status] = await once(child,'close')
  assert.equal(status,1)
  assert.match(output,/upstream proxy/i)
})

test('Codex managed domains include apex for ** and deny overrides allow', () => {
  const ok = policy('--codex', `[experimental_network.domains]
"**.example.org" = "allow"
"*.private.example.org" = "deny"
"api.private.example.org" = "allow"`)
  assert.ok(ok('example.org') && ok('private.example.org'))
  assert.ok(!ok('api.private.example.org') && !ok('other.org'))
})
test('Codex legacy arrays, mixed formats and malformed settings', () => {
  const legacy = '[experimental_network]\nallowed_domains=["*.test.org"]\ndenied_domains=["a.test.org"]'
  const ok = policy('--codex', legacy)
  assert.ok(ok('b.test.org') && !ok('test.org') && !ok('a.test.org'))
  for (const data of ['[', '', legacy+'\ndomains={}', '[experimental_network.domains]\n"x"="ask"'])
    assert.throws(() => policy('--codex', data))
})

import { notifier } from './notify.mjs'

for (const [platform, executable] of [['linux','notify-send'],['darwin','osascript'],['win32','powershell.exe']]) {
  test(platform + ' desktop alert uses separate data and a per-host cooldown', () => {
    let time = 0, calls = 0
    const send = notifier(platform, (cmd,args,opts,done) => {
      assert.ok(cmd.endsWith(executable))
      assert.ok(!opts.shell)
      assert.match(opts.env?.AI_WATCHER_MESSAGE ?? args.at(-1), /example.org:443/)
      calls++
      done()
    }, () => time)
    const event = {host:'example.org',port:443}
    send(event)
    send(event)
    send({...event,host:'a.example.org'})
    assert.equal(calls,2)
    time += 60000
    send(event)
    assert.equal(calls,3)
  })
}
test('missing desktop helper warns once and stops launching helpers', () => {
  let runs = 0, warnings = 0
  const send = notifier('linux', (cmd,args,opts,done) => {
    runs++
    done(Error('ENOENT'))
  }, Date.now, () => warnings++)
  for (const host of ['a.example','b.example']) send({host,port:80})
  assert.equal(runs,1)
  assert.equal(warnings,1)
})

import { routes } from './upstream.mjs'

test('proxy selection, exclusions and secret-safe errors', () => {
  const route = routes({HTTP_PROXY:'http://a',HTTPS_PROXY:'https://b',NO_PROXY:'.local.test,::1,site:80'})
  assert.equal(route('other',80,false).hostname,'a')
  assert.equal(route('other',443,true).hostname,'b')
  for (const host of ['site','a.local.test','::1']) assert.equal(route(host,80,false),null)
  assert.throws(() => routes({HTTP_PROXY:'socks://secret@host'}), e => !e.message.includes('secret'))
})

test('parent receives absolute HTTP and CONNECT with isolated auth, 407 never goes direct', async t => {
  let hits = 0
  const origin = await listen(t,net.createServer(s => { hits++; s.destroy() }))
  const parent = http.createServer((req,res) => {
    assert.equal(req.url,'http://test.invalid/foo')
    assert.equal(req.headers['proxy-authorization'],'Basic dTpw')
    res.end('ok')
  })
  parent.on('connect',(req,s) => {
    assert.equal(req.headers['proxy-authorization'],'Basic dTpw')
    if (req.url === 'test.invalid:443') {
      s.write('HTTP/1.1 200 OK\r\n\r\n')
      s.pipe(s)
    } else s.end('HTTP/1.1 407 Rejected\r\n\r\n')
  })
  const via = await listen(t,parent)
  const port = await listen(t,createWatcher(() => true,()=>{},routes({ALL_PROXY:'http://u:p@127.0.0.1:'+via})))
  const opts = {host:'127.0.0.1',port,headers:{'proxy-authorization':'wrong'}}
  const [reply] = await once(http.get({...opts,path:'http://test.invalid/foo'}),'response')
  reply.resume()
  assert.equal(reply.statusCode,200)
  for (const [path,status] of [['test.invalid:443',200],['127.0.0.1:'+origin,502]]) {
    const req = http.request({...opts,method:'CONNECT',path})
    req.end()
    const [res,s] = await once(req,'connect')
    assert.equal(res.statusCode,status)
    if (status === 200) {
      s.write('ping')
      assert.equal((await once(s,'data'))[0].toString(),'ping')
    }
    s.destroy()
  }
  assert.equal(hits,0)
})

import { auditFile } from './audit.mjs'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('new private audit file contains only scoped metadata for both decisions', t => {
  const dir = mkdtempSync(join(tmpdir(),'aw-test-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const path = join(dir,'events.jsonl')
  const audit = auditFile(path)
  for (const approved of [true,false]) audit.write({approved,host:'test.example',url:'/secret',password:'secret'})
  audit.close()
  assert.throws(() => auditFile(path),{code:'EEXIST'})
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o077,0)
  assert.deepEqual(readFileSync(path,'utf8').trim().split('\n').map(line => JSON.parse(line)),
    [true,false].map(approved => ({approved,host:'test.example'})))
})

import { family, peers } from './monitor.mjs'

test('OS samples scope to descendants, ignore watcher and deduplicate peers', () => {
  const tree = family(15,'17 16\n16 15\n15 1\n21 1')
  assert.deepEqual([...tree],[15,16,17])
  for (const [platform,data] of [
    ['linux','0 0 x:1 127.0.0.1:88 users:(("a",pid=16,fd=1))\n0 0 x:2 [::1]:443 users:(("a",pid=17,fd=2))\n0 0 x:3 127.0.0.1:99 users:(("a",pid=21,fd=1))'],
    ['darwin','p16\nn127.0.0.1:1->127.0.0.1:88\np17\nn[::1]:2->[::1]:443\np21\nn127.0.0.1:3->127.0.0.1:99'],
    ['win32','16 127.0.0.1:88\r\n17 ::1:443\r\n21 127.0.0.1:99']
  ]) assert.deepEqual([...peers(platform,data+'\n'+data,tree,88).values()],[{pid:17,host:'::1',port:443}])
})

test('TLS server name identifies the parent independently of the origin Host header', () => {
  for (const [host,name] of [['proxy.example','proxy.example'],['127.0.0.1',''],['[::1]','']]) {
    const route = routes({ALL_PROXY:'https://'+host})
    assert.equal(route('origin.example',443,true).servername,name)
  }
})

test('blocking refuses HTTP and CONNECT before routing, records both decisions', async t => {
  const events = []
  let routed = 0
  const port = await listen(t,createWatcher(() => false,()=>{},()=>{routed++},e=>events.push(e),true))
  const opts = {host:'127.0.0.1',port}
  const [res] = await once(http.get({...opts,path:'http://example.org/'}),'response')
  res.resume()
  assert.equal(res.statusCode,403)
  const req = http.request({...opts,method:'CONNECT',path:'example.org:443'})
  req.end()
  const [reply,socket] = await once(req,'connect')
  socket.destroy()
  assert.equal(reply.statusCode,403)
  assert.equal(routed,0)
  assert.deepEqual(events.map(e=>e.blocked),[true,true])
})

test('rotation keeps the latest complete segments and leaves unrelated files alone', t => {
  const dir = mkdtempSync(join(tmpdir(),'watch-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file = join(dir,'run.jsonl')
  auditFile(file+'.other').close()
  const log = auditFile(file,1,2)
  for (const host of ['one','two','three']) log.write({host})
  log.close()
  assert.throws(()=>statSync(file),{code:'ENOENT'})
  assert.equal(JSON.parse(readFileSync(file+'.000001.jsonl')).host,'two')
  assert.equal(JSON.parse(readFileSync(file+'.000002.jsonl')).host,'three')
  assert.equal(statSync(file+'.other').size,0)
})

import { dashboard } from './dashboard.mjs'

test('private dashboard rejects missing credentials, filters and paginates without exposing request bodies',async t=>{
  const panel = await dashboard([],true)
  t.after(()=>panel.close())
  const [url,key] = panel.url.split('#')
  const endpoint = url+'events?'
  const headers = {Authorization:'Bearer '+key}
  assert.equal((await fetch(endpoint)).status,403)
  assert.equal((await fetch(endpoint,{headers:{...headers,Origin:'https://other.example'}})).status,403)
  for(let i=0;i<51;i++) panel.add({time:new Date().toISOString(),host:'test.example',port:443,
    type:'CONNECT',approved:false,blocked:true,body:'secret'})
  const result = await (await fetch(endpoint+'q=test&filter=Blocked&offset=50',{headers})).json()
  assert.equal(result.items.length,1)
  assert.equal(result.blocked,51)
  assert.ok(!JSON.stringify(result).includes('secret'))
})

test('history reads older records and reports malformed lines',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'aw-history-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'log.jsonl')
  const audit=auditFile(path)
  audit.write({time:new Date().toISOString(),type:'TCP',host:'::1',port:80,approved:false})
  audit.close()
  const panel=await dashboard([path,'example.txt'])
  t.after(()=>panel.close())
  const [url,key]=panel.url.split('#')
  const result=await (await fetch(url+'events?q=log.jsonl',{headers:{Authorization:'Bearer '+key}})).json()
  assert.equal(result.skipped,1)
  assert.equal(result.items[0].decision,'Unlisted')
})

import { detectAgent, autoSource } from './agent.mjs'

test('agent identification uses the launch executable, never prompt text',()=>{
  assert.equal(detectAgent('C:\\Tools\\CODEX.EXE'),'Codex')
  assert.equal(detectAgent('node',['/opt/@anthropic-ai/claude-code/cli.js']),'Claude Code')
  assert.equal(detectAgent('echo',['codex']),'Other command')
  assert.equal(detectAgent('aider'),'Aider')
  assert.equal(detectAgent('fake-codex'),'Other command')
  assert.deepEqual(autoSource('Codex',{AI_WATCHER_CODEX_REQUIREMENTS:'test.toml'}),['--codex','test.toml'])
  assert.deepEqual(autoSource('Claude Code',{},'home'),['--claude',join('home','.claude','settings.json')])
  assert.throws(()=>autoSource('Other command'))
})

import { managedPolicy } from './policy.mjs'

test('session rules are exact, exportable and reversible with Codex deny precedence',()=>{
  const base=policy('--codex','[experimental_network.domains]\n"*.private.example"="deny"\n"ok.example"="allow"')
  const rules=managedPolicy(base)
  for(const host of ['a.private.example','*.example','https://example','other:80'])
    assert.throws(()=>rules.update({host,action:'allow'}))
  rules.update({host:'ok.example',action:'restrict'})
  assert.equal(rules.approved('ok.example'),false)
  rules.update({host:'ok.example',action:'reset'})
  assert.equal(rules.approved('ok.example'),true)
  rules.update({host:'other.example',action:'allow'})
  const reloaded=managedPolicy(base,rules.list())
  assert.ok(reloaded.approved('other.example') && !reloaded.approved('a.other.example'))
})

test('management requires opt-in, exact origin and bearer token, analytics respect search',async t=>{
  const rules=managedPolicy(()=>false)
  for(const manage of [false,true]){
    const panel=await dashboard([],true,manage ? rules : null)
    t.after(()=>panel.close())
    const [url,key]=panel.url.split('#')
    const headers={Authorization:'Bearer '+key,Origin:new URL(url).origin,'Content-Type':'application/json'}
    const post=async extra=>(await fetch(url+'rules',{method:'POST',headers:{...headers,...extra},
      body:JSON.stringify({host:'api.example',action:'allow'})})).status
    assert.equal(await post({Origin:'https://other.example'}),403)
    assert.equal(await post({Authorization:'Bearer wrong'}),403)
    assert.equal(await post({}),manage?204:403)
    assert.equal(rules.approved('api.example'),manage)
    for(const host of ['api.example','api.example','other.example'])
      panel.add({host,type:'HTTP',port:80,time:new Date().toISOString(),approved:true})
    const result=await (await fetch(url+'events?q=api',{headers})).json()
    assert.deepEqual(result.top,[['api.example',2]])
    assert.equal(result.protocols.HTTP,2)
    assert.equal(result.unique,1)
  }
})

test('dashboard binds executable content to a hash and refuses rule edits in history',async t=>{
  const panel=await dashboard(['example.txt'],false,managedPolicy(()=>false))
  t.after(()=>panel.close())
  const [url,key]=panel.url.split('#')
  const page=await fetch(url)
  assert.match(page.headers.get('content-security-policy'),/script-src 'sha256-/)
  assert.equal(page.headers.get('cache-control'),'no-store')
  const reply=await fetch(url+'rules',{method:'POST',headers:{Origin:new URL(url).origin,
    Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({host:'test.example',action:'allow'})})
  assert.equal(reply.status,403)
  await assert.rejects(dashboard(['.']),/regular audit files/)
})

import { agentProcesses } from './agent.mjs'

test('running agent discovery emits only matching names and PIDs',()=>{
  assert.deepEqual(agentProcesses('  81 /usr/bin/codex\n99 node\n100 MyCopilot\n501 Claude.exe\r\n'),
    [{pid:81,agent:'Codex'},{pid:501,agent:'Claude Code'}])
})

import { openProfile } from './profile.mjs'
import { writeFileSync } from 'node:fs'

test('profile persists per-agent rules and blocking, rejects stale writes and honors changed denies',t=>{
  const dir=mkdtempSync(join(tmpdir(),'aw-profile-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'work.profile.json'),file=join(dir,'requirements.toml')
  writeFileSync(file,'[experimental_network.domains]')
  const init={source:'--codex',file,block:true,rules:[]}
  const first=openProfile(path,'Codex',init)
  const stale=openProfile(path,'Codex')
  first.update({action:'allow',host:'api.example'})
  const loaded=openProfile(path,'Codex')
  assert.ok(loaded.block && loaded.approved('api.example'))
  assert.throws(()=>stale.update({action:'allow',host:'other.example'}))
  assert.ok(!stale.approved('other.example'))
  assert.throws(()=>openProfile(path,'Claude Code'))
  assert.throws(()=>openProfile(path,'Codex',init))
  writeFileSync(file,'[experimental_network.domains]\n"api.example"="deny"')
  assert.throws(()=>openProfile(path,'Codex'),/deny/)
})

import { summarize } from './analytics.mjs'

test('risk summary counts observations separately and chart keeps empty UTC intervals',()=>{
  const result=summarize(['Warning','Warning','Blocked','Unlisted','Approved'].map((decision,i)=>
    ({decision,ms:i<2?0:120000,host:'a.test'})))
  assert.deepEqual(result.risk,{warnings:2,peers:1,blocked:1,hosts:1,top:['a.test',2]})
  assert.equal(result.bins.length,3)
  assert.equal(result.bins[1].warnings,0)
  assert.equal(result.bins[2].listed,1)
  assert.deepEqual(summarize([]).bins,[])
})

import { trayCommand } from './tray.mjs'
test('tray launchers use bundled scripts, without private URLs on the command line',()=>{
  for(const [os,script] of [['linux','linux.py'],['win32','windows.ps1'],['darwin','mac.js']]){
    const cmd=trayCommand(os)
    assert.ok(cmd.at(-1).endsWith(script))
    assert.ok(statSync(cmd.at(-1)).isFile())
    assert.ok(!cmd.join(' ').includes('http:'))
  }
})

test('authenticated dashboard edit survives profile reopen and history retains original outcome',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'aw-dashboard-profile-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'scope.txt'), path=join(dir,'work.profile.json')
  writeFileSync(file,'docs.example')
  const rules=openProfile(path,'Codex',{source:'--allow',file,block:true,rules:[]})
  const panel=await dashboard([],true,rules,'Codex')
  t.after(()=>panel.close())
  panel.add({host:'outside.example',port:443,type:'CONNECT',blocked:true,approved:false,time:new Date().toISOString()})
  const [url,key]=panel.url.split('#')
  const headers={Authorization:'Bearer '+key,Origin:new URL(url).origin,'Content-Type':'application/json'}
  assert.equal((await fetch(url+'rules',{method:'POST',headers,
    body:JSON.stringify({host:'outside.example',action:'allow'})})).status,204)
  assert.ok(openProfile(path,'Codex').approved('outside.example'))
  const result=await (await fetch(url+'events?agent=Codex',{headers})).json()
  assert.equal(result.profile,'work.profile.json')
  assert.equal(result.risk.blocked,1)
  assert.equal(result.items[0].current,true)
  assert.equal(result.items[0].decision,'Blocked')
  assert.equal((await (await fetch(url+'events?agent=Other',{headers})).json()).matches,0)
})

import { approvals } from './approvals.mjs'

test('one-time dashboard decision gates forwarding and cannot replay',async t=>{
  let hits=0, signal
  const notified=new Promise(resolve=>{signal=resolve})
  const queue=approvals(managedPolicy(()=>false),signal)
  const panel=await dashboard([],true,null,'Test',queue)
  t.after(()=>panel.close())
  const [url,key]=panel.url.split('#')
  const headers={Authorization:'Bearer '+key,Origin:new URL(url).origin,'Content-Type':'application/json'}
  const origin=await listen(t,http.createServer((req,res)=>{hits++;req.pipe(res)}))
  const port=await listen(t,createWatcher(()=>false,()=>{},()=>null,()=>{},true,queue))
  const req=http.request({host:'127.0.0.1',port,method:'POST',path:'http://127.0.0.1:'+origin+'/private'})
  const response=once(req,'response')
  req.end('payload')
  await notified
  const data=await (await fetch(url+'events?',{headers})).json()
  const body=JSON.stringify({id:data.pending[0].id,action:'once'})
  assert.equal(hits,0)
  assert.ok(!JSON.stringify(data).includes('private'))
  const post=(extra={})=>fetch(url+'decision',{method:'POST',headers:{...headers,...extra},body})
  assert.equal((await post({Authorization:''})).status,403)
  assert.equal((await post()).status,204)
  const [res]=await response
  let text=''
  for await(const chunk of res) text+=chunk
  assert.equal(text,'payload')
  assert.equal(hits,1)
  assert.equal((await post()).status,409)
})
test('CONNECT timeout and explicit denies fail closed before routing',async t=>{
  const rules=managedPolicy(policy('--codex','[experimental_network.domains]\n"no.example"="deny"'))
  let prompts=0,routed=0
  const queue=approvals(rules,()=>prompts++,30)
  const port=await listen(t,createWatcher(()=>false,()=>{},()=>{routed++},()=>{},true,queue))
  for (const path of ['unknown.example:443','no.example:443']) {
    const req=http.request({host:'127.0.0.1',port,method:'CONNECT',path})
    req.end()
    const [reply,s]=await once(req,'connect')
    assert.equal(reply.statusCode,403)
    s.destroy()
  }
  assert.equal(routed,0)
  assert.equal(prompts,1)
  assert.deepEqual(queue.list(),[])
})

import { deviceOwners } from './monitor.mjs'
test('device monitoring follows named agent trees and includes unrelated PIDs only on explicit request',()=>{
  const tree='41 1 /bin/codex\n42 41 worker\n43 42 claude.exe\n44 1 editor\n45 46 app\n46 45 app'
  assert.deepEqual([...deviceOwners(tree)],[[41,'Codex'],[42,'Codex'],[43,'Claude Code']])
  assert.equal(deviceOwners(tree,true).get(44),'Other process')
})

import { assess, riskSettings } from './risk.mjs'
test('scoring separates agent minutes, detects spikes, bursts and fanout, and caps priority',()=>{
  const row=(minute,host,agent='Codex')=>({agent,host,ms:minute*60000,decision:'Warning'})
  const prior=Array.from({length:5},(_,i)=>row(i,'example.org'))
  const recent=Array.from({length:8},(_,i)=>row(5,i+'.test'))
  assert.equal(assess([...prior,...recent]).count,3)
  assert.equal(assess([...prior,...recent]).score,65)
  assert.equal(assess(recent.map((r,i)=>({...r,agent:String(i%2)}))).count,0)
  assert.equal(assess(recent,riskSettings({anomalyWeight:100})).score,100)
  assert.equal(assess([]).score,0)
  assert.throws(()=>riskSettings({burst:0}))
  assert.throws(()=>riskSettings({typo:1}))
})

test('a newly restricted destination cannot be released by a stale prompt',async()=>{
  const rules=managedPolicy(()=>false)
  const queue=approvals(rules,()=>{})
  const socket=new net.Socket()
  const pending=queue.request({host:'fixture.example',type:'CONNECT',port:443},socket)
  const id=queue.list()[0].id
  rules.update({host:'fixture.example',action:'restrict'})
  queue.decide(id,'once')
  assert.equal(await pending,'refused')
  socket.destroy()
})

test('local proxy credentials gate both protocols before approvals and never reach the origin',async t=>{
  const events=[]
  const origin=await listen(t,http.createServer((req,res)=>{
    assert.equal(req.headers['proxy-authorization'],undefined)
    res.end('ok')
  }))
  const auth='watcher:unique'
  const port=await listen(t,createWatcher(()=>true,()=>{},()=>null,e=>events.push(e),false,null,auth))
  const opts={host:'127.0.0.1',port,path:'http://127.0.0.1:'+origin}
  const [refused]=await once(http.get(opts),'response')
  refused.resume()
  assert.equal(refused.statusCode,407)
  const req=http.request({...opts,path:'127.0.0.1:'+origin,method:'CONNECT',headers:{'Proxy-Authorization':'Basic wrong'}})
  req.end()
  const [reply,socket]=await once(req,'connect')
  socket.destroy()
  assert.equal(reply.statusCode,407)
  assert.equal(events.length,0)
  const [ok]=await once(http.get({...opts,headers:{'Proxy-Authorization':'Basic '+Buffer.from(auth).toString('base64')}}),'response')
  ok.resume()
  assert.equal(ok.statusCode,200)
  assert.equal(events.length,1)
  assert.ok(!JSON.stringify(events).includes('unique'))
  assert.ok(routes({HTTP_PROXY:'http://user:password@proxy.example'}).credentialed)
})

test('source beta demo has a stable, read-only synthetic history',async t=>{
  const panel=await dashboard(['examples/demo.ndjson'])
  t.after(()=>panel.close())
  const [url,key]=panel.url.split('#')
  const result=await (await fetch(url+'events?filter=Blocked',{headers:{Authorization:'Bearer '+key}})).json()
  assert.equal(result.mode,'History')
  assert.equal(result.total,120)
  assert.equal(result.matches,10)
  assert.equal(result.skipped,0)
  assert.equal(result.rules,undefined)
})
