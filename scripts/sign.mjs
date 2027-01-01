import { publisher } from './publisher.mjs'
// Signing is an explicit local step after packaging. No keys are stored in Git.
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const {version} = JSON.parse(readFileSync('package.json'))
const base = resolve('dist/ai-watcher-'+version)
const run = (cmd,...args) => execFileSync(cmd,args,{stdio:'inherit'})
const target = process.argv[2]
if (target !== 'development') {
  console.log('Verified',publisher(target,base))
} else {
  const dir = resolve('dist/development-'+version)
  mkdirSync(dir)
  const tmp = mkdtempSync(join(tmpdir(),'aw-sign-'))
  const key = join(tmp,'temporary.pem')
  const cert = join(dir,'development.crt')
  const pub = join(dir,'public.pem')
  try {
    run('openssl','req','-x509','-newkey','rsa:3072','-nodes','-sha256','-days','14',
      '-subj','/CN=AI Watcher Local Development Only','-addext','extendedKeyUsage=codeSigning',
      '-addext','basicConstraints=critical,CA:FALSE','-keyout',key,'-out',cert)
    run('openssl','pkey','-in',key,'-pubout','-out',pub)
    const exe = join(dir,'ai-watcher-'+version+'-test.exe')
    run('osslsigncode','sign','-certs',cert,'-key',key,'-h','sha256','-in',base+'-setup.exe','-out',exe)
    run('osslsigncode','verify','-CAfile',cert,'-in',exe)
    const sums = []
    for (const file of [base+'.deb',base+'-mac.zip',exe]) {
      const name = basename(file)
      if (file !== exe) cpSync(file,join(dir,name))
      const sig = join(dir,name+'.sig')
      run('openssl','dgst','-sha256','-sign',key,'-out',sig,file)
      run('openssl','dgst','-sha256','-verify',pub,'-signature',sig,file)
      sums.push(createHash('sha256').update(readFileSync(file)).digest('hex')+'  '+name)
    }
    writeFileSync(join(dir,'SHA256SUMS'),sums.join('\n')+'\n')
    console.log('Development signatures only. Do not install the test certificate as a trusted root.')
  } finally { rmSync(tmp,{recursive:true,force:true}) }
}
