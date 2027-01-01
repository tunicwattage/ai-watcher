import { timingSafeEqual } from 'node:crypto'
import { connectParent } from './upstream.mjs'
import http from 'node:http'
import net from 'node:net'
import { normalize } from './policy.mjs'

function headers(input) {
  const result = { ...input }
  for (const key of ['connection','proxy-connection','proxy-authorization','proxy-authenticate',
    'keep-alive','upgrade','te','trailer','transfer-encoding',
    ...(input.connection || '').toLowerCase().split(',')]) delete result[key.trim()]
  return result
}

export function createWatcher(approved, alert, route = () => null, audit = () => {}, block = false, prompts = null, auth = '') {
  const secret = Buffer.from('Basic '+Buffer.from(auth).toString('base64'))
  function authorized(req) {
    if (!auth) return true
    const value = Buffer.from(req.headers['proxy-authorization'] || '')
    return value.length === secret.length && timingSafeEqual(value,secret)
  }
  let stopping = false
  async function destination(target, tunnel, client) {
    if (tunnel && !/^(?:\[[\da-f:.]+\]|[^:/@?#\\\s]+):\d+$/i.test(target))
      throw Error('Invalid authority')
    const url = new URL(tunnel ? 'http://' + target : target)
    if (url.protocol !== 'http:' || url.username || url.password || url.hash)
      throw Error('Invalid target')
    const host = normalize(url.hostname.replace(/^\[|\]$/g, ''))
    const port = Number(url.port || 80)
    if (!port) throw Error('Invalid port')
    const event = { time: new Date().toISOString(), host, port,
      type: tunnel ? 'CONNECT' : 'HTTP', approved: approved(host) }
    if (prompts && !event.approved) {
      event.approval = await prompts.request(event,client)
      event.approved = event.approval === 'once'
    }
    if (stopping) return null
    event.blocked = Boolean(block || prompts) && !event.approved
    audit(event)
    if (!event.approved) alert(event)
    return {host, port, url, blocked:event.blocked}
  }

  const server = http.createServer(async (req, res) => {
    if (!authorized(req)) {
      res.writeHead(407,{'Proxy-Authenticate':'Basic realm="AI Watcher"',connection:'close'}).end()
      return
    }
    let dest
    try { dest = await destination(req.url, false, res) }
    catch { res.writeHead(400).end(); return }
    if (!dest || res.destroyed) return
    if (dest.blocked) {
      req.resume()
      res.writeHead(403, {connection:'close'}).end('Blocked by AI Watcher')
      return
    }
    const {host, port, url} = dest
    const parent = route(host, port, false)
    const upstream = (parent?.transport ?? http).request({
      servername: parent?.servername, hostname: parent?.hostname ?? host, port: parent?.port ?? port,
      method: req.method, path: parent ? url.href : url.pathname + url.search,
      headers: {...headers(req.headers), ...parent?.headers, host: url.host}, agent: false
    }, reply => {
      res.writeHead(reply.statusCode, headers(reply.headers))
      reply.on('error', () => res.destroy())
      reply.pipe(res)
    })
    upstream.on('error', () => {
      if (res.headersSent) res.destroy()
      else res.writeHead(502).end()
    })
    upstream.setTimeout(120000, () => upstream.destroy())
    res.on('close', () => upstream.destroy())
    req.on('error', () => upstream.destroy())
    req.pipe(upstream)
  })
  server.on('connect', async (req, client, head) => {
    let dest
    client.on('error', () => client.destroy())
    if (!authorized(req)) {
      client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="AI Watcher"\r\nConnection: close\r\n\r\n')
      return
    }
    try { dest = await destination(req.url, true, client) }
    catch { client.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return }
    if (!dest || client.destroyed) return
    if (dest.blocked) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    const {host, port} = dest
    const parent = route(host, port, true)
    const fail = () => client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
    function ready(remote, initial) {
      remote.on('error', () => client.destroy())
      client.on('close', () => remote.destroy())
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (initial?.length) client.write(initial)
      if (head.length) remote.write(head)
      client.pipe(remote).pipe(client)
    }
    if (parent) {
      const authority = (host.includes(':') ? '['+host+']' : host) + ':' + port
      return connectParent(parent, authority, client, ready, fail)
    }
    const remote = net.connect({host, port})
    client.on('close', () => remote.destroy())
    remote.once('error', fail)
    remote.setTimeout(30000, () => remote.destroy(Error('Timeout')))
    remote.on('connect', () => {
      remote.off('error', fail)
      remote.setTimeout(0)
      ready(remote)
    })
  })
  const sockets = new Set()
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.stop = () => {
    stopping = true
    server.close()
    for (const socket of sockets) socket.destroy()
  }
  return server
}
