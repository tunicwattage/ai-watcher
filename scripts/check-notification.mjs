import { notifier } from '../notify.mjs'

console.log('Look for one AI Watcher notification for check.example:443.')
const send = notifier(process.platform, undefined, undefined, warning => {
  console.error(warning)
  process.exitCode = 1
})
for (let i = 0; i < 2; i++) send({host:'check.example', port:443})
