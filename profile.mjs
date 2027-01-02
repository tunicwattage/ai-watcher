import { readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync } from 'node:fs'
import { resolve, isAbsolute, basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import { policy, managedPolicy } from './policy.mjs'

export function openProfile(path, agent, initial) {
  if (agent === 'Other command') throw Error('Profiles require a recognized agent command')
  if (!path.endsWith('.profile.json')) throw Error('Profile names must end in .profile.json')
  let snapshot
  function read() {
    if (!lstatSync(path).isFile()) throw Error('Use a regular profile file')
    return readFileSync(path,'utf8')
  }
  if (!initial) snapshot = read()
  const config = initial ? {version:1, agent, source:initial.source, file:resolve(initial.file),
    block:initial.block, rules:initial.rules} : JSON.parse(snapshot)
  if (config?.version !== 1 || config.agent !== agent || !Array.isArray(config.rules) ||
      typeof config.block !== 'boolean' || !isAbsolute(config.file) ||
      !['--allow','--codex','--claude'].includes(config.source)) throw Error('Invalid profile or agent mismatch')
  const base = policy(config.source,readFileSync(config.file,'utf8'))
  let active = managedPolicy(base,config.rules)
  const encode = rules => JSON.stringify({...config,rules:rules.list()},null,2)+'\n'
  if (initial) {
    snapshot = encode(active)
    writeFileSync(path,snapshot,{flag:'wx',mode:0o600})
  }
  return {
    sourceFile:config.file, profile:basename(path), block:config.block,
    denied:host=>active.denied(host),
    list:()=>active.list(), approved:host=>active.approved(host),
    update(change) {
      const next = managedPolicy(base,active.list())
      next.update(change)
      const content = encode(next)
      const lock = path+'.lock'
      writeFileSync(lock,'',{flag:'wx',mode:0o600})
      try {
        if (read() !== snapshot) throw Error('Profile changed on disk')
        const temp = path+'.'+randomUUID()+'.tmp'
        writeFileSync(temp,content,{flag:'wx',mode:0o600})
        try { renameSync(temp,path) }
        catch (error) { unlinkSync(temp); throw error }
        snapshot = content
        active = next
      } finally { unlinkSync(lock) }
    }
  }
}
