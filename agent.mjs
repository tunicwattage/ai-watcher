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
