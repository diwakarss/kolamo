import { existsSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { homedir } from 'node:os'
import { getSettings } from '../services/store'

// GUI-launched apps do not inherit the shell PATH, so resolve an absolute path:
// Settings override -> env override -> PATH -> well-known locations.

const IS_WIN = process.platform === 'win32'
const NAMES = IS_WIN ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude']

const PROBE_DIRS: string[] = IS_WIN
  ? [
      join(homedir(), 'AppData', 'Roaming', 'npm'),
      join(homedir(), '.local', 'bin'),
      join(homedir(), 'AppData', 'Local', 'Programs', 'claude'),
      'C:\\Program Files\\nodejs'
    ]
  : ['/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local', 'bin'), join(homedir(), '.claude', 'local')]

export function resolveClaudeBin(): string | null {
  if ((process.env['SSG_DEV_FAKE_MISSING'] ?? '').includes('claude')) return null
  const override = getSettings().claudeBin
  if (override && existsSync(override)) return override
  const env = process.env['SSG_CLAUDE_BIN']
  if (env && existsSync(env)) return env
  for (const dir of (process.env['PATH'] ?? '').split(delimiter)) {
    if (!dir) continue
    for (const f of NAMES) if (existsSync(join(dir, f))) return join(dir, f)
  }
  for (const dir of PROBE_DIRS) for (const f of NAMES) if (existsSync(join(dir, f))) return join(dir, f)
  return null
}
