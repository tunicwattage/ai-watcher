// Triage only. Recompute on the selected rows so filtering changes the evidence.
const defaults = {burst:5, fanout:8, spike:4, warningWeight:35, peerWeight:15, blockedWeight:10, anomalyWeight:10}
export function riskSettings(input={}) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw Error('Expected a risk configuration object')
  for (const [key,value] of Object.entries(input)) {
    if (!Object.hasOwn(defaults,key) || !Number.isInteger(value) || value < (key.endsWith('Weight')?0:1) || value>100)
      throw Error('Invalid risk setting')
  }
  return {...defaults,...input}
}

export function assess(rows, config=riskSettings()) {
  const agents=new Map()
  let warnings=0, peers=0, blocked=0
  for(const row of rows) {
    const agent=row.agent || 'Unknown'
    if(!agents.has(agent)) agents.set(agent,new Map())
    const series=agents.get(agent)
    const minute=Math.floor(row.ms/60000)
    if(!series.has(minute)) series.set(minute,{count:0,exceptions:0,hosts:new Set()})
    const bin=series.get(minute)
    bin.count++
    bin.hosts.add(row.host)
    if(row.decision==='Warning') {warnings++;bin.exceptions++}
    if(row.decision==='Blocked') {blocked++;bin.exceptions++}
    if(row.decision==='Unlisted') peers++
  }
  const anomalies=[]
  for(const [agent,series] of agents) {
    let first=Infinity
    for(const minute of series.keys()) first=Math.min(first,minute)
    for(const [minute,bin] of series) {
      const add=reason=>anomalies.push({agent,start:minute*60000,reason})
      if(bin.exceptions>=config.burst) add(bin.exceptions+' unapproved proxy attempts')
      if(bin.hosts.size>=config.fanout) add(bin.hosts.size+' unique destinations')
      if(minute-first>=5 && bin.count>=5) {
        let prior=0
        for(let n=1;n<=5;n++) prior+=series.get(minute-n)?.count || 0
        if(prior>=5 && bin.count>=config.spike*prior/5)
          add(bin.count+' events vs '+(prior/5).toFixed(1)+' per minute previously')
      }
    }
  }
  const points={
    warnings:warnings?config.warningWeight:0,
    peers:peers?config.peerWeight:0,
    blocked:blocked?config.blockedWeight:0,
    anomalies:Math.min(4,anomalies.length)*config.anomalyWeight
  }
  const score=Math.min(100,Object.values(points).reduce((a,b)=>a+b,0))
  return {score,points,count:anomalies.length,latest:anomalies.sort((a,b)=>b.start-a.start).slice(0,5)}
}
