import { createServer, connect } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

// Keep unrelated machine observations out of the test output and off disk.
const server=createServer(socket=>socket.on('error',()=>{}))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const port=server.address().port
const socket=connect(port,'127.0.0.1')
await once(socket,'connect')
const watcher=spawn(process.execPath,['watch.mjs','--device-all','--allow','example.txt'])
let count=0
const {createInterface}=await import('node:readline')
createInterface({input:watcher.stderr}).on('line',line=>{
  const prefix='[ai-watcher] UNLISTED TCP PEER '
  if(!line.startsWith(prefix))return
  const peer=JSON.parse(line.slice(prefix.length))
  if(peer.pid===process.pid && peer.host==='127.0.0.1' && peer.port===port) count++
})
try {
  await delay(5500)
  assert.equal(count,1)
  console.log('Observed a pre-existing loopback connection from outside the launched process tree.')
} finally {
  watcher.kill()
  socket.destroy()
  server.close()
}
