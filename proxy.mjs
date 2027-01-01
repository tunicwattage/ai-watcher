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

export function createWatcher(approved, alert) {
  function destination(target, tunnel) {
    if (tunnel && !/^(?:\[[\da-f:.]+\]|[^:/@?#\\\s]+):\d+$/i.test(target))
      throw Error('Invalid authority')
    const url = new URL(tunnel ? 'http://' + target : target)
    if (url.protocol !== 'http:' || url.username || url.password || url.hash)
      throw Error('Invalid target')
    const host = normalize(url.hostname.replace(/^\[|\]$/g, ''))
    const port = Number(url.port || 80)
    if (!port) throw Error('Invalid port')
    if (!approved(host)) alert({ time: new Date().toISOString(), host, port,
      type: tunnel ? 'CONNECT' : 'HTTP' })
    return {host, port, url}
  }

  const server = http.createServer((req, res) => {
    let dest
    try { dest = destination(req.url, false) }
    catch { res.writeHead(400).end(); return }
    const {host, port, url} = dest
    const upstream = http.request({
      hostname: host, port, method: req.method, path: url.pathname + url.search,
      headers: {...headers(req.headers), host: url.host}, agent: false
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
  server.on('connect', (req, client, head) => {
    let dest
    client.on('error', () => client.destroy())
    try { dest = destination(req.url, true) }
    catch { client.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return }
    const remote = net.connect({host: dest.host, port: dest.port})
    let connected = false
    remote.setTimeout(30000, () => remote.destroy(Error('Timeout')))
    remote.on('connect', () => {
      connected = true
      remote.setTimeout(0)
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) remote.write(head)
      client.pipe(remote).pipe(client)
    })
    client.on('close', () => remote.destroy())
    remote.on('error', () => {
      if (!connected) client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      else client.destroy()
    })
  })
  const sockets = new Set()
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.stop = () => {
    server.close()
    for (const socket of sockets) socket.destroy()
  }
  return server
}
