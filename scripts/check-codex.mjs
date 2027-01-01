import http from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const home = mkdtempSync(join(tmpdir(), 'watch-check-'))
let calls = 0
const server = http.createServer((req, res) => {
  req.resume()
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end()
  calls++
  res.writeHead(200, {'content-type':'text/event-stream'})
  const item = {id:'msg_1',type:'message',role:'assistant',
    content:[{type:'output_text',text:'WATCH_OK',annotations:[]}]}
  for (const event of [
    {type:'response.created',response:{id:'resp_1',status:'in_progress'}},
    {type:'response.output_item.done',output_index:0,item},
    {type:'response.completed',response:{id:'resp_1',status:'completed',output:[item]}}
  ]) res.write('event: '+event.type+'\ndata: '+JSON.stringify(event)+'\n\n')
  res.end()
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
try {
  const port = server.address().port
  for (const decision of ['deny','allow']) {
    writeFileSync(join(home,'rules.toml'), '[experimental_network.domains]\n"127.0.0.1"="'+decision+'"')
    const before = calls
    const child = spawn(process.execPath,[resolve('watch.mjs'),'--proxy-auth','--auto','--',
      'codex','exec','--ephemeral','--skip-git-repo-check','--sandbox','read-only',
      '-c','check_for_update_on_startup=false','-c','analytics.enabled=false',
      '-c','model_provider="fixture"','-c','model_providers.fixture.name="Fixture"',
      '-c','model_providers.fixture.wire_api="responses"',
      '-c','model_providers.fixture.base_url="http://127.0.0.1:'+port+'/v1"',
      '-m','gpt-5','Reply WATCH_OK without using any tools.'],{
      cwd:home,env:{AI_WATCHER_CODEX_REQUIREMENTS:join(home,'rules.toml'),PATH:process.env.PATH,HOME:home,CODEX_HOME:home},timeout:25000})
    let output = '', log = ''
    child.stdout.on('data', chunk => output += chunk)
    child.stdin.end()
    child.stderr.on('data', chunk => log += chunk)
    const [status] = await once(child,'close')
    assert.equal(status,0,log.slice(-900))
    assert.ok(calls > before && output.includes('WATCH_OK'),log.slice(-500))
    assert.equal(log.split('\n').some(line => line.startsWith('[ai-watcher] UNAPPROVED ') && line.includes('"port":'+port+',')),decision === 'deny',log.slice(-600))
    console.log(decision, calls-before, 'Responses requests, alert check passed')
  }
} finally {
  server.close()
  rmSync(home,{recursive:true,force:true})
}
