import { normalize } from './policy.mjs'

// A fresh model per live launch or report. No secondary store of expired hosts.
const maxHosts = 32768
const maxServices = 64
const clean = value => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,'?')
const verdict = value => value ? 'listed' : 'unlisted'

export function behavior() {
  const agents = new Map()
  let size = 0, services = 0, omitted = 0

  function observe(event,phase='live') {
    const agent = event.agent || 'Unknown'
    const {type,port} = event
    let host
    try { host = normalize(event.host) } catch { omitted++; return [] }
    if (!Number.isInteger(port) || port < 1 || port > 65535) { omitted++; return [] }
    let group = agents.get(agent)
    if (!group) {
      if (agents.size >= 128) { omitted++; return [] }
      group = {agent,hosts:new Map(),prior:0,previousWindow:0,events:0,warnings:0,blocked:0,unlisted:0}
      agents.set(agent,group)
    }
    let entry = group.hosts.get(host)
    const first = !entry
    if (first) {
      if (size >= maxHosts) { omitted++; return [] }
      size++
      entry = {priorCount:0,count:0,services:new Map(),prior:false,current:false,decisions:new Set()}
      group.hosts.set(host,entry)
    }
    const service = type+'/'+port
    const alerts = []
    if (!entry.services.has(service)) {
      if (entry.services.size >= maxServices || services >= 65536) omitted++
      else {
        services++
        entry.services.set(service,{prior:false,current:false})
        if (phase==='live') alerts.push(first?'first-seen':'new-service')
      }
    }
    const endpoint = entry.services.get(service)
    const prior = phase==='prior' || phase==='previous'
    if (prior) {
      group.prior++
      if (phase==='previous') group.previousWindow++
      entry.priorCount++
      entry.prior = true
      if (endpoint) endpoint.prior = true
    } else {
      group.events++
      entry.count++
      entry.current = true
      if (endpoint) endpoint.current = true
      if (event.decision==='Warning') group.warnings++
      if (event.decision==='Blocked') group.blocked++
      if (event.decision==='Unlisted') group.unlisted++
    }
    // A one-shot exception does not change persistent approval.
    const listed = event.approval==='once' ? false :
      event.approved ?? ['Approved','Listed'].includes(event.decision)
    const ms = event.ms ?? Date.parse(event.time)
    if (!prior) entry.decisions.add(listed)
    if (prior && (!entry.before || ms >= entry.before.ms)) entry.before = {ms,listed}
    if (phase==='live' && entry.last && entry.last.listed !== listed)
      alerts.push('policy-drift '+verdict(entry.last.listed)+' -> '+verdict(listed))
    if (phase==='live' || !entry.last || ms >= entry.last.ms) entry.last = {ms,listed}
    return alerts
  }

  function start(approved) {
    const result = summarize(approved)
    // Startup already reported these changes. Compare later requests to the active rules.
    for (const group of agents.values()) for (const [host,entry] of group.hosts)
      entry.last.listed = approved(host)
    return result
  }

  function summarize(approved,agentFilter) {
    const summaries = []
    for (const group of agents.values()) {
      const {hosts,...item} = group
      if (agentFilter && item.agent!==agentFilter) continue
      item.baselineHosts = item.destinations = 0
      item.usual = [...hosts].filter(([,h])=>h.prior).sort((a,b)=>b[1].priorCount-a[1].priorCount)
        .slice(0,5).map(([host,h])=>({host,prior:h.priorCount,current:h.count}))
      item.firstSeen = []
      item.newServices = []
      item.drift = []
      for (const [host,h] of hosts) {
        if (h.prior) item.baselineHosts++
        if (h.current) {
          item.destinations++
          if (!h.prior) item.firstSeen.push(host)
          else for (const [service,s] of h.services)
            if (s.current && !s.prior) item.newServices.push({host,service})
        }
        if (h.decisions.size > 1 || (h.before && h.current && !h.decisions.has(h.before.listed)))
          item.drift.push({host,reason:'observed decisions changed',latest:verdict(h.last.listed)})
        if (approved) {
          const current = approved(host)
          if (current !== h.last.listed)
            item.drift.push({host,reason:'current policy differs',latest:verdict(h.last.listed),current:verdict(current)})
        }
      }
      if (item.events || item.drift.length) summaries.push(item)
    }
    return {agents:summaries,omitted}
  }
  return {observe,start,summarize,get omitted(){return omitted}}
}

export function describe(summary) {
  const lines = ['Security summary (retained observations only)']
  if (summary.omitted) lines.push('Incomplete baseline. Skipped observations or services: '+summary.omitted)
  if (!summary.agents.length) lines.push('No matching activity or policy changes to review.')
  for (const a of summary.agents.slice(0,32)) {
    const header = clean(a.agent)+' recorded '+a.events+' events across '+a.destinations+' destinations.'
    lines.push(header, a.prior ? 'Earlier history covered '+a.baselineHosts+' destinations.' :
      'No earlier history for this agent. First sightings establish a starting point.')
    if (a.usual.length) lines.push('Most frequent earlier hosts: '+a.usual.map(x=>x.host+' ('+x.prior+' earlier, '+x.current+' now)').join(', '))
    if (a.previousWindow >= 5 && a.events >= 4*a.previousWindow)
      lines.push('Activity increased from '+a.previousWindow+' events in the preceding window to '+a.events+'. Check for a new workload.')
    lines.push('Proxy warnings without blocking: '+a.warnings+'. Blocked attempts: '+a.blocked+'. Unlisted TCP peers: '+a.unlisted+'.')
    for (const [label,list] of [
      ['First seen',a.firstSeen],
      ['New services',a.newServices.map(x=>x.host+' '+x.service)],
      ['Policy drift',a.drift.map(x=>x.host+' ('+x.reason+', last '+x.latest+(x.current?', now '+x.current:'')+')')]
    ]) if (list.length) lines.push(label+' ('+list.length+'): '+list.slice(0,5).join(', ')+(list.length>5?' …':''))
    if (a.drift.length) lines.push('Compare the active policy and overrides with the intended scope.')
    if (a.warnings || a.unlisted) lines.push('Verify these destinations against the task before approving access.')
  }
  if (summary.agents.length>32) lines.push('More agents available with --json or --agent.')
  return lines
}
