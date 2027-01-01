// Run on the target OS from the repository. Visual checks require a person at the desktop.
import { spawnSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'
import { resolve } from 'node:path'
import { release } from 'node:os'

const options = process.argv.slice(2)
const visual = options.includes('--desktop')
const entry = resolve(options.find(arg=>arg!=='--desktop') || 'watch.mjs')
console.log('Native check',process.platform,release(),process.arch,process.version)
function run(...args) {
  const result = spawnSync(process.execPath,args,{stdio:'inherit',timeout:90000})
  if (result.error || result.status !== 0) throw Error('Failed check '+args[0])
}
run('--test')
run('scripts/check-install.mjs',entry)
run('scripts/check-tcp.mjs')
if (visual) {
  const rl = createInterface({input:process.stdin,output:process.stdout})
  const verify = async text=>{
    if ((await rl.question(text+' [y/N] ')).trim().toLowerCase()!=='y')
      throw Error('Desktop acceptance incomplete')
  }
  try {
    run('scripts/check-notification.mjs')
    await verify('Did exactly one check.example notification appear?')
    const child = spawn(process.execPath,[entry,'--proxy-auth','--tray','--block','--allow','example.txt','--',
      process.execPath,'-e',`
        const proxy = new URL(process.env.HTTP_PROXY)
        const token = Buffer.from(proxy.username+':'+proxy.password).toString('base64')
        const req=require('node:http').request(proxy.origin,{
          headers:{'proxy-authorization':'Basic '+token},
          method:'CONNECT',path:'fixture.invalid:443',agent:false
        })
        req.on('connect',(_,socket)=>socket.destroy())
        req.end()
        process.stdin.resume()
        process.stdin.on('end',()=>process.exit())
      `],{stdio:['pipe','inherit','inherit']})
    const done=once(child,'exit')
    try {
      await verify('Does the tray show Blocking? Open the dashboard. Does it show one blocked fixture.invalid event?')
      await verify('Hide the icon. Is the dashboard still live and the icon gone?')
    } finally {
      child.stdin.end()
      const [status]=await done
      if (status!==0) throw Error('Tray session failed')
    }
    await verify('Did the dashboard disconnect when the session ended?')
  } finally { rl.close() }
  console.log('Desktop observations confirmed by operator.')
} else console.log('Desktop checks skipped. Use --desktop in a graphical session.')
