import { execFileSync } from 'node:child_process'
import { copyFileSync, constants, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

function execute(command,...args) {
  return execFileSync(command,args,{encoding:'utf8',stdio:['inherit','pipe','inherit']})
}

// Publish the final name only after platform verification, never overwriting an earlier release.
export function publisher(target,base,os=process.platform,env=process.env,run=execute) {
  const spec={
    windows:['win32','-setup.exe','-signed.exe'],
    mac:['darwin','.pkg','-signed.pkg'],
    notarize:['darwin','-signed.pkg','-notarized.pkg'],
    linux:['linux','.deb','.deb.asc']
  }[target]
  if (!Array.isArray(spec) || os!==spec[0]) throw Error('Use the matching signing host for '+target)
  function setting(key) {
    const value=env['AI_WATCHER_'+key]
    if (!value) throw Error('Missing AI_WATCHER_'+key)
    return value
  }
  const input=base+spec[1], final=base+spec[2]
  if (existsSync(final)) throw Error('Output exists. Preserve it and select a clean build directory.')
  const dir=mkdtempSync(join(dirname(base),'.sign-'))
  const staged=join(dir,'candidate'+spec[2])
  try {
    if (target==='windows') {
      const id=setting('CERT_THUMBPRINT').toUpperCase()
      const tsa=new URL(setting('TIMESTAMP_URL'))
      if (!/^[A-F0-9]{40}$/.test(id) || tsa.protocol!=='https:' || tsa.username || tsa.password || tsa.search || tsa.hash)
        throw Error('Invalid certificate thumbprint or timestamp service')
      const tool=setting('SIGNTOOL')
      if (!/^[A-Za-z]:\\.*\\signtool\.exe$/i.test(tool)) throw Error('Provide the absolute Windows SDK SignTool path')
      copyFileSync(input,staged)
      run(tool,'sign','/sha1',id,'/fd','SHA256','/tr',tsa.href,'/td','SHA256',staged)
      run(tool,'verify','/pa','/all','/tw',staged)
      const path=staged.replaceAll("'","''")
      run(join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
        '-NoProfile','-NonInteractive','-Command',
        `$s=Get-AuthenticodeSignature -LiteralPath '${path}'; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Thumbprint -ne '${id}' -or !$s.TimeStamperCertificate) {exit 1}`)
    } else if (target==='linux') {
      const fingerprint=setting('GPG_ID').toUpperCase()
      if (!/^(?:[A-F0-9]{40}|[A-F0-9]{64})$/.test(fingerprint)) throw Error('Provide the full signing key fingerprint')
      run('gpg','--local-user',fingerprint,'--armor','--detach-sign','--output',staged,input)
      const status=run('gpg','--status-fd=1','--verify',staged,input)
      const valid=status.split('\n').some(line=>{
        const fields=line.split(' ')
        return line.startsWith('[GNUPG:] VALIDSIG ') && [fields[2],fields.at(-1)].includes(fingerprint)
      })
      if (!valid) throw Error('Unexpected OpenPGP signer')
    } else {
      const identity=setting('INSTALLER_IDENTITY')
      if (!/^Developer ID Installer: .+ \([A-Z0-9]{10}\)$/.test(identity)) throw Error('Expected full Developer ID Installer identity')
      const verify=file=>{
        const info=run('/usr/sbin/pkgutil','--check-signature',file)
        if (!info.includes(identity)) throw Error('Unexpected package signer')
      }
      if (target==='mac') {
        run('/usr/bin/productsign','--sign',identity,'--timestamp',input,staged)
      } else {
        copyFileSync(input,staged)
        verify(staged)
        const response=run('/usr/bin/xcrun','notarytool','submit',staged,'--keychain-profile',setting('NOTARY_PROFILE'),'--wait','--output-format','json')
        if (JSON.parse(response).status!=='Accepted') throw Error('Apple did not accept this package')
        for (const operation of ['staple','validate']) run('/usr/bin/xcrun','stapler',operation,staged)
        run('/usr/sbin/spctl','--assess','--type','install',staged)
      }
      verify(staged)
    }
    copyFileSync(staged,final,constants.COPYFILE_EXCL)
    return final
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
