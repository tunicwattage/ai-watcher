import { isIP } from 'node:net'
import http from 'node:http'
import https from 'node:https'

export function routes(env) {
  const read = name => {
    const values = new Set(Object.entries(env).filter(([k,v]) =>
      k.toUpperCase() === name && v).map(([,v]) => v))
    if (values.size > 1) throw Error('Conflicting ' + name + ' values')
    return [...values][0]
  }
  const all = read('ALL_PROXY')
  const plain = read('HTTP_PROXY') || all
  const secure = read('HTTPS_PROXY') || all
  if (!plain && !secure) return () => null
  function parse(value) {
    try {
      const url = new URL(value)
      if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' ||
          url.search || url.hash || url.port === '0') throw Error()
      const headers = {}
      if (url.username || url.password) {
        const auth = decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password)
        headers['proxy-authorization'] = 'Basic ' + Buffer.from(auth).toString('base64')
      }
      const hostname = url.hostname.replace(/^\[|\]$/g,'')
      return {servername:isIP(hostname) ? '' : hostname, transport:url.protocol === 'https:' ? https : http, headers,
        hostname, port:url.port || (url.protocol === 'https:' ? 443 : 80)}
    } catch { throw Error('Invalid upstream proxy. Expected an HTTP or HTTPS origin.') }
  }
  const parents = [parse(plain || secure), parse(secure || plain)]
  const bypass = (read('NO_PROXY') || '').toLowerCase().split(/[\s,]+/).filter(Boolean)
  const route = (host, port, tunnel) => {
    const name = host.includes(':') ? '['+host+']' : host
    for (const entry of bypass) {
      if (entry === '*' || entry === host || entry === name || entry === name+':'+port) return null
      const suffix = entry.replace(/^\*\./,'.')
      if (suffix.startsWith('.') && (host.endsWith(suffix) || host === suffix.slice(1))) return null
    }
    return parents[Number(tunnel)]
  }
  route.credentialed = parents.some(parent => Boolean(parent.headers['proxy-authorization']))
  return route
}

export function connectParent(parent, authority, client, ready, fail) {
  const request = parent.transport.request({
    hostname:parent.hostname, servername:parent.servername, port:parent.port, agent:false, method:'CONNECT',
    path:authority, headers:{...parent.headers, host:authority}
  })
  const timer = setTimeout(() => request.destroy(Error('Timeout')),30000)
  client.once('close', () => request.destroy())
  request.once('error', () => { clearTimeout(timer); fail() })
  request.once('connect', (res, socket, head) => {
    clearTimeout(timer)
    if (res.statusCode !== 200 || client.destroyed) {
      socket.destroy()
      return fail()
    }
    ready(socket, head)
  })
  request.end()
}
