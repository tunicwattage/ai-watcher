import { parse } from 'smol-toml'
import { isIP } from 'node:net'
import { domainToASCII } from 'node:url'

export function normalize(value) {
  if (typeof value !== 'string' || !value || /[\s/@?#%\\]/u.test(value))
    throw Error('Invalid hostname')
  if (isIP(value) === 6) return new URL('http://[' + value + ']').hostname.slice(1,-1)
  if (value.includes(':')) throw Error('Expected a hostname without a port')
  const host = domainToASCII(value).toLowerCase().replace(/\.$/, '')
  if (host.length > 253 || host.split('.').some(label =>
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
    throw Error('Invalid domain rule or destination')
  return host
}

export function policy(source, data) {
  if (source === '--codex') return codexPolicy(data)
  let entries
  if (source === '--allow') {
    entries = data.split('\n').map(line => line.split('#')[0].trim()).filter(Boolean)
  } else if (source === '--claude') {
    entries = JSON.parse(data).sandbox?.network?.allowedDomains
    if (!Array.isArray(entries)) throw Error('Expected sandbox.network.allowedDomains array')
  } else throw Error('Unknown policy format')
  return matcher(entries)
}

function matcher(entries) {
  const exact = new Set(), suffixes = new Set()
  for (const entry of entries) {
    const wildcard = typeof entry === 'string' && entry.startsWith('*.')
    const host = normalize(wildcard ? entry.slice(2) : entry)
    if (wildcard && isIP(host)) throw Error('Wildcard IP rule')
    ;(wildcard ? suffixes : exact).add(host)
  }
  return value => {
    const host = normalize(value)
    if (exact.has(host)) return true
    if (isIP(host)) return false
    const labels = host.split('.')
    while (labels.length > 1) {
      labels.shift()
      if (suffixes.has(labels.join('.'))) return true
    }
    return false
  }
}

function codexPolicy(data) {
  let network
  try { network = parse(data).experimental_network }
  catch { throw Error('Invalid Codex TOML') }
  if (!network || typeof network !== 'object') throw Error('Expected [experimental_network]')
  const {domains, allowed_domains: allow, denied_domains: deny} = network
  const rules = {allow: [], deny: []}
  function add(name, action) {
    if (typeof name !== 'string' || !['allow','deny'].includes(action))
      throw Error('Expected a Codex domain and allow or deny')
    if (name.startsWith('**.')) {
      rules[action].push(name.slice(3), name.slice(1))
    } else rules[action].push(name)
  }
  if (domains !== undefined) {
    if (allow !== undefined || deny !== undefined || !domains ||
        typeof domains !== 'object' || Array.isArray(domains) || domains instanceof Date)
      throw Error('Expected a standalone Codex domains table')
    for (const [name, action] of Object.entries(domains)) add(name, action)
  } else {
    if (!Array.isArray(allow) || !Array.isArray(deny ?? []))
      throw Error('Expected Codex domains or allowed_domains')
    for (const name of allow) add(name, 'allow')
    for (const name of deny ?? []) add(name, 'deny')
  }
  const approved = matcher(rules.allow), denied = matcher(rules.deny)
  return Object.assign(host => approved(host) && !denied(host), {denied})
}

// Exact, session-scoped rules. Keep the imported policy immutable.
export function managedPolicy(base, saved = []) {
  const edits = new Map()
  function update({host,action}) {
    const name = normalize(host)
    if (host !== name || !['allow','restrict','reset'].includes(action))
      throw Error('Expected a canonical exact hostname and valid action')
    if (action === 'allow' && base.denied?.(name)) throw Error('Explicit Codex deny')
    if (action === 'reset') return edits.delete(name)
    if (edits.size >= 512 && !edits.has(name)) throw Error('Rule limit reached')
    edits.set(name,action)
  }
  if (!Array.isArray(saved)) throw Error('Expected a rule array')
  for (const rule of saved) update(rule)
  return {
    update,
    denied:host=>Boolean(base.denied?.(host) || edits.get(host) === 'restrict'),
    list:()=>Array.from(edits,([host,action])=>({host,action})),
    approved(value) {
      const name = normalize(value)
      return edits.has(name) ? edits.get(name) === 'allow' : base(name)
    }
  }
}
