// Timestamps are grouped into UTC intervals. Missing intervals remain visible.
export function summarize(rows) {
  const attention = new Map()
  let first = Infinity, last = -Infinity, warnings = 0, peers = 0, blocked = 0
  for (const row of rows) {
    first = Math.min(first,row.ms)
    last = Math.max(last,row.ms)
    if (row.decision === 'Warning') warnings++
    else if (row.decision === 'Unlisted') peers++
    else if (row.decision === 'Blocked') blocked++
    else continue
    if (row.decision === 'Warning') attention.set(row.host,(attention.get(row.host) || 0)+1)
  }
  const risk = {warnings,peers,blocked,hosts:attention.size,
    top:[...attention].sort((a,b)=>b[1]-a[1])[0]}
  if (!rows.length) return {risk,bins:[],step:0}
  const span = last-first
  const minute = 60000
  const step = ([1,5,15,30,60,180,360,720,1440,10080,43200,525600]
    .find(n=>span <= n*minute*30) || Math.ceil(span/minute/30))*minute
  const start = Math.floor(first/step)*step
  const bins = Array.from({length:1+Math.floor((last-start)/step)},(_,i)=>({
    start:start+i*step, listed:0, warnings:0, blocked:0, peers:0
  }))
  for (const row of rows) {
    const bin = bins[Math.floor((row.ms-start)/step)]
    if (row.decision === 'Blocked') bin.blocked++
    else if (row.decision === 'Warning') bin.warnings++
    else if (row.decision === 'Unlisted') bin.peers++
    else bin.listed++
  }
  return {risk,bins,step}
}
