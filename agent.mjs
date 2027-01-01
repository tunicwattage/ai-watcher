import { homedir } from 'node:os'
import { join } from 'node:path'

export function detectAgent(command, args = []) {
  const name = path => path.replaceAll('\\','/').split('/').pop().toLowerCase()
    .replace(/\.(exe|cmd|bat|m?js|cjs)$/,'')
  let id = name(command)
  if (['node','bun','python','python3'].includes(id) && args[0] && !args[0].startsWith('-')) {
    id = name(args[0])
    if (id === 'cli' && /[\\/]@anthropic-ai[\\/]claude-code[\\/]cli\.js$/.test(args[0])) id = 'claude'
  }
  return new Map([['codex','Codex'],['claude','Claude Code'],['gemini','Gemini CLI'],
    ['aider','Aider'],['opencode','OpenCode'],['copilot','GitHub Copilot'],['cursor-agent','Cursor Agent']]).get(id) ?? 'Other command'
}

export function autoSource(agent, env = process.env, home = homedir()) {
  if (agent === 'Claude Code') return ['--claude',join(env.CLAUDE_CONFIG_DIR || join(home,'.claude'),'settings.json')]
  if (agent === 'Codex') return ['--codex', env.AI_WATCHER_CODEX_REQUIREMENTS ||
    (process.platform === 'win32' ? join(env.ProgramData || 'C:\\ProgramData','OpenAI','Codex','requirements.toml') : '/etc/codex/requirements.toml')]
  throw Error('No automatic policy for this command. Use --allow, --claude or --codex.')
}

// Read names only. Never request command lines, environment variables or prompts.
export function agentProcesses(output) {
  const matches = []
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^(\d+)\s+(.+)$/)
    if (!match) continue
    const agent = detectAgent(match[2])
    if (agent !== 'Other command') matches.push({pid:Number(match[1]),agent})
  }
  return matches
}

export async function runningAgents() {
  const {execFileSync} = await import('node:child_process')
  const windows = process.platform === 'win32'
  const tool = windows ? join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe') : '/bin/ps'
  const args = windows ? ['-NoProfile','-NonInteractive','-Command',
    'Get-Process | ForEach-Object { "$($_.Id) $($_.ProcessName)" }'] : ['-A','-o','pid=,comm=']
  return agentProcesses(execFileSync(tool,args,{encoding:'utf8',timeout:10000,maxBuffer:8388608}))
}
