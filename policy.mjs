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
  let entries
  if (source === '--allow') {
    entries = data.split('\n').map(line => line.split('#')[0].trim()).filter(Boolean)
  } else if (source === '--claude') {
    entries = JSON.parse(data).sandbox?.network?.allowedDomains
    if (!Array.isArray(entries)) throw Error('Expected sandbox.network.allowedDomains array')
  } else throw Error('Unknown policy format')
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
