import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { policy } from './policy.mjs'

export async function setup(preview, input=process.stdin, output=process.stdout) {
  const rl = createInterface({input,output,terminal:Boolean(input.isTTY && output.isTTY)})
  const lines = rl[Symbol.asyncIterator]()
  async function ask(label,fallback,valid) {
    for (;;) {
      output.write(label+(fallback?' ['+fallback+']':'')+' > ')
      const {done,value} = await lines.next()
      if (done) throw Error('Setup cancelled. No jobs installed.')
      const answer = value.trim() || fallback
      if (valid(answer)) return answer
      output.write('Invalid choice. Try again.\n')
    }
  }
  const yes = async label => /^y/i.test(await ask(label+' (yes/no)','no',v=>/^(y|yes|n|no)$/i.test(v)))
  try {
    output.write('AI Watcher desktop setup\nStart at sign-in and sample TCP peers for recognized agents. This cannot block connections.\n')
    const allow = await ask('Path to your trusted IP allowlist','',v=>{
      try { policy('--allow',readFileSync(resolve(v),'utf8')); return true }
      catch { output.write('Enter a readable text file with one approved peer per line.\n'); return false }
    })
    const reports = await ask('Reports (daily, weekly on Monday, both, none)','both',v=>['daily','weekly','both','none'].includes(v))
    const args = ['--allow',resolve(allow),'--reports',reports]
    if (reports !== 'none') {
      args.push('--at',await ask('Local report time HH:MM','08:00',v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)))
      if (await yes('Notify on the desktop when reports are ready?')) args.push('--notify-reports')
    }
    args.push('--journal-mb',await ask('Journal MiB (1-64)','4',v=>/^(?:[1-9]|[1-5]\d|6[0-4])$/.test(v)))
    args.push('--expire-days',await ask('Expire after days (0 disables, maximum 3650)','14',v=>/^\d{1,4}$/.test(v)&&Number(v)<=3650))
    await preview(args)
    output.write('Files stay in your home folder. Lower retention can delete older journal entries.\n')
    return await yes('Install these login jobs and start monitoring now?') ? args : null
  } finally { rl.close() }
}
