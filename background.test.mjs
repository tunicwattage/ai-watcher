import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { journal } from './journal.mjs'
import { definitions } from './background.mjs'

const cfg = {node:'/opt/node path/node', entry:'/tmp/100% $HOME & <demo>/background.mjs',reports:'both',at:'09:45'}

test('systemd uses literal arguments and a single weekly timer on Monday',()=>{
  const {files} = definitions(cfg,'linux')
  assert.equal(Object.keys(files).length,5)
  assert.match(files['ai-watcher-monitor.service'],/100%% \$\$HOME/)
  assert.match(files['ai-watcher-monitor.service'],/WantedBy=default.target/)
  assert.match(files['ai-watcher-weekly.timer'],/OnCalendar=Mon \*-\*-\* 09:45:00/)
  assert.match(files['ai-watcher-daily.timer'],/OnCalendar=\*-\*-\* 09:45:00/)
  assert.throws(()=>definitions({...cfg,node:'x\ny'},'linux'))
})

test('LaunchAgents escape arguments and use local time, Windows receives selected jobs',()=>{
  const {files} = definitions(cfg,'darwin')
  const weekly = files['org.ai-watcher.weekly.plist']
  assert.match(weekly,/&amp; &lt;demo&gt;/)
  assert.match(weekly,/Weekday<\/key><integer>1/)
  assert.match(weekly,/Minute<\/key><integer>45/)
  assert.doesNotMatch(files['org.ai-watcher.daily.plist'],/Weekday/)
  assert.match(files['org.ai-watcher.monitor.plist'],/RunAtLoad/)
  assert.deepEqual(definitions({...cfg,reports:'none'},'win32').jobs,['monitor'])
  assert.deepEqual(definitions({...cfg,reports:'weekly'},'win32').jobs,['monitor','weekly'])
})

function sandbox(t) {
  const home = mkdtempSync(join(tmpdir(),'aw scheduler '))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const env = {...process.env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:join(home,'.config')}
  const cli = (...args)=>execFileSync(process.execPath,['background.mjs',...args],{env,encoding:'utf8',stdio:'pipe'})
  return {home,cli,env}
}

test('plan has no side effects and rejects invalid schedules or retention',t=>{
  const {home,cli}=sandbox(t)
  const args=['plan','--allow','example.txt']
  assert.match(cli(...args),/passive agent TCP/)
  for (const pair of [['--at','24:00'],['--reports','other'],['--expire-days','3651'],['--journal-mb','0']])
    assert.throws(()=>cli(...args,...pair))
  assert.equal(existsSync(join(home,'.ai-watcher-background')),false)
})

test('Linux scheduler lifecycle in isolated home retains reports on removal',{skip:process.platform!=='linux' || process.getuid?.()===0},t=>{
  const {home,cli,env}=sandbox(t)
  writeFileSync(join(home,'systemctl'),'#!/bin/sh\necho "$@" >> "$HOME/commands"\necho OK\n',{mode:0o700})
  env.PATH=home+':'+env.PATH
  const args=['install','--allow','example.txt','--reports','daily']
  const wizard = input=>execFileSync(process.execPath,['background.mjs','setup'],{env,input,encoding:'utf8'})
  assert.match(wizard('example.txt\ndaily\n\n\n\n\nno\n'),/Cancelled/)
  assert.ok(!existsSync(join(home,'.ai-watcher-background')))
  assert.match(wizard('example.txt\ndaily\n\n\n\n\nyes\n'),/Installed/)
  assert.throws(()=>cli('health','--json'),e=>e.status===2 && JSON.parse(e.stdout).state==='unknown')
  assert.throws(()=>cli(...args))
  assert.match(cli('status'),/OK/)
  const root=join(home,'.ai-watcher-background')
  const report=join(root,'daily.txt')
  const writer = journal(join(root,'journal'))
  writer.write({time:new Date().toISOString(),agent:'Codex',host:'192.0.2.4',type:'TCP',port:443,approved:false})
  writer.close()
  cli('worker','daily')
  const digest = readFileSync(report,'utf8')
  assert.match(digest,/Monitoring unknown/)
  assert.match(digest,/Unlisted TCP 192.0.2.4/)
  cli('report','weekly')
  assert.match(readFileSync(join(root,'weekly.txt'),'utf8'),/weekly digest/)
  const unit=join(home,'.config/systemd/user/ai-watcher-monitor.service')
  const original=readFileSync(unit)
  writeFileSync(unit,'unrelated')
  assert.throws(()=>cli('remove'))
  writeFileSync(unit,original)
  cli('remove')
  assert.equal(existsSync(unit),false)
  assert.equal(readFileSync(report,'utf8'),digest)
  assert.match(readFileSync(join(home,'commands'),'utf8'),/enable --now ai-watcher-monitor.service ai-watcher-daily.timer/)
})
