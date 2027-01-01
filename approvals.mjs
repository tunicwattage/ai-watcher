import { randomUUID } from 'node:crypto'

export function approvals(rules, notify, timeout = 30000) {
  const waiting = new Map()
  return {
    list:()=>Array.from(waiting.values(),entry=>entry.prompt),
    decide(id, action) {
      const entry = waiting.get(id)
      if (!entry || !['once','deny'].includes(action)) return false
      entry.finish(action)
      return true
    },
    request(event, client) {
      if (rules.denied(event.host)) return 'policy'
      if (waiting.size >= 32) return 'full'
      if (client.destroyed) return 'cancelled'
      const {host,port,type} = event
      const prompt = {id:randomUUID(),host,port,type,expires:Date.now()+timeout}
      return new Promise(resolve=>{
        const cancel = ()=>finish('cancelled')
        const timer = setTimeout(()=>finish('expired'),timeout)
        function finish(action) {
          if (!waiting.delete(prompt.id)) return
          clearTimeout(timer)
          client.off('close',cancel)
          if (action === 'once' && (Date.now() >= prompt.expires || rules.denied(host))) action = 'refused'
          resolve(action)
        }
        client.once('close',cancel)
        waiting.set(prompt.id,{prompt,finish})
        notify(event)
      })
    }
  }
}
