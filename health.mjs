import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const minute = 60000
const threshold = 2*minute
const stamp = ms => new Date(ms).toISOString()

function read(root,id) {
  let data
  try { data = JSON.parse(readFileSync(join(root,'health.json'),'utf8')) }
  catch (e) {
    if (e.code === 'ENOENT' || e instanceof SyntaxError) return null
    throw e
  }
  // Derived health metadata must never prevent the sampler from starting.
  const timestamp = n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000
  if (!data || data.id !== id || !timestamp(data.first) || !timestamp(data.last) ||
      typeof data.stopped !== 'boolean' || !Array.isArray(data.gaps) || data.gaps.length > 32 ||
      data.gaps.some(pair=>!Array.isArray(pair) || pair.length !== 2 || !pair.every(timestamp) || pair[1]<pair[0]))
    return null
  return {id,first:data.first,last:data.last,stopped:data.stopped,gaps:data.gaps}
}

export function heartbeat(root,id) {
  const state = read(root,id) || {id,gaps:[]}
  const file = join(root,'health.json')
  function save() {
    const temp = file+'.'+randomUUID()
    writeFileSync(temp,JSON.stringify(state),{flag:'wx',mode:0o600})
    try { renameSync(temp,file) } catch (error) { unlinkSync(temp); throw error }
  }
  let started = false
  return {
    sample(now=Date.now()) {
      if (started && now >= state.last && now-state.last < 30000) return
      if (state.last !== undefined && now-state.last >= threshold) {
        state.gaps.push([state.last,now])
        state.gaps = state.gaps.slice(-32)
      }
      state.first ??= now
      state.last = now
      state.stopped = false
      save()
      started = true
    },
    stop() {
      if (!started) return
      state.stopped = true
      save()
    }
  }
}

export function health(root,id,now=Date.now(),window=7*86400000) {
  const data = read(root,id)
  if (!data) return {state:'unknown',last:null,gaps:[],text:'Monitoring unknown | No successful scan recorded for this installation.'}
  const age = now-data.last
  const state = data.stopped ? 'stopped' : age < 0 ? 'clock mismatch' : age >= threshold ? 'stale' : 'healthy'
  const gaps = data.gaps.filter(([,end])=>end>=now-window).map(([start,end])=>({from:stamp(start),to:stamp(end)}))
  const last = stamp(data.last)
  const first = stamp(data.first)
  const lines = ['Monitoring '+state+' | Last recorded scan '+last+' | First recorded scan '+first,
    'Recent monitoring gaps (up to 32): '+gaps.length]
  for (const gap of gaps) lines.push(gap.from+' to '+gap.to)
  if (state !== 'healthy') lines.push('Check background.mjs status, the policy file and OS sampling permissions.')
  return {state,first,last,gaps,text:lines.join('\n')}
}
