import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,writeFileSync,rmSync,existsSync,copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publisher } from './publisher.mjs'

function fixture(t,suffix){
  const dir=mkdtempSync(join(tmpdir(),'aw-sign-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const base=join(dir,'package')
  writeFileSync(base+suffix,'fixture')
  return base
}
test('signing never leaves unverified Windows output and refuses overwrites',t=>{
  const base=fixture(t,'-setup.exe')
  const env={AI_WATCHER_CERT_THUMBPRINT:'A'.repeat(40),AI_WATCHER_TIMESTAMP_URL:'https://timestamp.example',
    AI_WATCHER_SIGNTOOL:'C:\\SDK\\signtool.exe',SystemRoot:'C:\\Windows'}
  assert.throws(()=>publisher('windows',base,'linux',env))
  assert.throws(()=>publisher('windows',base,'win32',env,(_,step)=>{if(step==='verify') throw Error('bad signature')}),/bad signature/)
  assert.equal(existsSync(base+'-signed.exe'),false)
  const steps=[]
  publisher('windows',base,'win32',env,(_,step)=>steps.push(step))
  assert.deepEqual(steps,['sign','verify','-NoProfile'])
  assert.throws(()=>publisher('windows',base,'win32',env),/exists/)
})
test('Mac notarization requires matching signer, Apple acceptance, stapling and assessment',t=>{
  const base=fixture(t,'.pkg')
  const identity='Developer ID Installer: Test (AB12345678)'
  const env={AI_WATCHER_INSTALLER_IDENTITY:identity,AI_WATCHER_NOTARY_PROFILE:'fixture'}
  const calls=[]
  let status='Invalid'
  const run=(tool,...args)=>{
    calls.push(args[0])
    if(tool.endsWith('productsign'))copyFileSync(args.at(-2),args.at(-1))
    if(tool.endsWith('pkgutil'))return identity
    if(args[0]==='notarytool')return JSON.stringify({status})
  }
  publisher('mac',base,'darwin',env,run)
  assert.throws(()=>publisher('notarize',base,'darwin',env,run),/accept/)
  assert.ok(!existsSync(base+'-notarized.pkg'))
  status='Accepted'
  publisher('notarize',base,'darwin',env,run)
  assert.deepEqual(calls.slice(-6),['--check-signature','notarytool','stapler','stapler','--assess','--check-signature'])
})
