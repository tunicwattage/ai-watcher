import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function bundleRuntime(target,work,payload) {
  const records = readFileSync(new URL('../installers/runtime.sha256',import.meta.url),'utf8').trim().split(/\r?\n/)
  const platforms = {linux:['linux-x64'],windows:['win-x64'],mac:['darwin-arm64','darwin-x64'],pkg:['darwin-arm64','darwin-x64']}
  if (!platforms[target]) throw Error('Unknown build target')
  for (const platform of platforms[target]) {
    const [digest,name]=records.find(line=>line.includes('-'+platform+'.')).split(/\s+/)
    const folder=name.replace(/\.(tar\.xz|zip)$/,'')
    const version=folder.split('-')[1]
    const file=resolve(process.env.AI_WATCHER_RUNTIME_DIR || work,name)
    if (!existsSync(file)) execFileSync('curl',['-fsSL','--proto','=https','--retry','2',
      'https://nodejs.org/dist/'+version+'/'+name,'-o',file])
    if (createHash('sha256').update(readFileSync(file)).digest('hex')!==digest)
      throw Error('Runtime hash mismatch for '+name)
    const win=target==='windows'
    const bin=win?'node.exe':'bin/node'
    const files=[folder+'/'+bin,folder+'/LICENSE']
    execFileSync(win?'unzip':'tar',win?['-q',file,...files]:['-xJf',file,...files],{cwd:work})
    const executable=join(payload,win?'node.exe':'node-'+platform)
    cpSync(join(work,folder,bin),executable)
    chmodSync(executable,0o755)
    cpSync(join(work,folder,'LICENSE'),join(payload,'LICENSE-node-'+platform))
  }
}
