import { bundleRuntime } from './runtime.mjs'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.umask(0o022)
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const target = process.argv[2]
const {version} = JSON.parse(readFileSync('package.json'))
const work = mkdtempSync(join(tmpdir(),'ai-watcher-build-'))
const output = resolve('dist/ai-watcher-'+version)
const payload = join(work,'payload')
const run = (cmd,args) => execFileSync(cmd,args,{cwd:work,stdio:'inherit'})
try {
  mkdirSync('dist',{recursive:true})
  mkdirSync(payload)
  for (const name of ['audit.mjs','behavior.mjs','journal.mjs','dashboard.html','dashboard.mjs','monitor.mjs','notify.mjs',
    'tray.mjs','tray/windows.ps1','tray/mac.js','tray/linux.py','risk.mjs','approvals.mjs','analytics.mjs','agent.mjs','profile.mjs','policy.mjs','proxy.mjs','upstream.mjs','watch.mjs','LICENSE','SECURITY.md','README.md','example.txt','risk.example.json',
    'ARCHITECTURE.md','CONTRIBUTING.md','RELEASE.md','CHANGELOG.md','THIRD_PARTY_NOTICES.md','installers/README.md','docs/preflight.md','docs/dashboard.png','docs/history.png','docs/approvals.png','docs/linux-notification.png','package.json','node_modules/smol-toml']) cpSync(name,join(payload,name),{recursive:true})
  chmodSync(join(payload,'watch.mjs'),0o755)
  run(process.execPath,['payload/watch.mjs','--help'])
  bundleRuntime(target,work,payload)
  if (target === 'linux' || target === 'pkg') {
    const prefix = target === 'pkg' ? '/usr/local' : '/usr'
    const bin = join(work,'root',prefix,'bin')
    mkdirSync(bin,{recursive:true})
    cpSync(payload,join(work,'root',prefix,'lib/ai-watcher'),{recursive:true})
    cpSync('installers/launcher.sh',join(bin,'ai-watcher'))
    for (const entry of readdirSync(join(work,'root'),{recursive:true,withFileTypes:true})) {
      const name = join(entry.parentPath,entry.name)
      chmodSync(name,entry.isDirectory() || name === join(bin,'ai-watcher') || entry.name === 'watch.mjs' || entry.name.startsWith('node-') ? 0o755 : 0o644)
    }
    if (target === 'pkg') {
      run('pkgbuild',['--root','root','--identifier','io.github.tunicwattage.ai-watcher',
        '--version',version,'--install-location','/',output+'.pkg'])
    } else {
      mkdirSync(join(work,'root/DEBIAN'))
      writeFileSync(join(work,'root/DEBIAN/control'),`Package: ai-watcher
Version: ${version}
Architecture: amd64
Maintainer: AI Watcher contributors <tunicwattage@users.noreply.github.com>
Depends: libc6 (>= 2.28), libstdc++6, libgcc-s1
Suggests: iproute2, procps, libnotify-bin, python3-gi, gir1.2-gtk-3.0
Description: Local AI agent network watcher and audit dashboard
`)
      run('dpkg-deb',['--root-owner-group','--build','root',output+'.deb'])
    }
  } else if (target === 'mac') {
    cpSync('installers/launcher.sh',join(work,'launcher.sh'))
    cpSync('installers/Install.command',join(work,'Install.command'))
    rmSync(output+'-mac.zip',{force:true})
    run('zip',['-qr',output+'-mac.zip','Install.command','launcher.sh','payload'])
  } else if (target === 'windows') {
    cpSync('installers/windows.nsi',join(work,'windows.nsi'))
    writeFileSync(join(payload,'ai-watcher.cmd'),'@echo off\r\n"%~dp0node.exe" "%~dp0watch.mjs" %*\r\n')
    const remove = []
    function walk(dir) {
      for (const entry of readdirSync(join(payload,dir),{withFileTypes:true})) {
        const file = join(dir,entry.name)
        if (entry.isDirectory()) walk(file)
        remove.push((entry.isDirectory()?'RMDir':'Delete')+' "$INSTDIR\\'+file.replaceAll('/','\\')+'"')
      }
    }
    walk('')
    writeFileSync(join(work,'remove.nsh'),remove.join('\n')+'\n')
    run('makensis',['-V2','-DVERSION='+version,'-DOUTPUT='+output+'-setup.exe','windows.nsi'])
  } else throw Error('Expected linux, windows, mac or pkg')
} finally {
  rmSync(work,{recursive:true,force:true})
}
