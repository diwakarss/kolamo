import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

/** Run a binary with optional stdin; resolve trimmed stdout on exit 0, reject otherwise. */
export function run(bin: string, args: string[], stdin: string | null, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let child
    try {
      // Windows npm shims (.cmd/.bat) cannot be spawned directly (EINVAL since the Node
      // CVE fix); shell:true is Node's documented fix and applies Node's arg escaping.
      // Every arg is a fixed literal; the prompt goes over stdin, never argv.
      const isCmdShim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)
      child = spawn(bin, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: tmpdir(), // neutral cwd so the CLI does not pick up a project CLAUDE.md
        env: { ...process.env, SSG_APP_CALL: '1' },
        windowsHide: true,
        shell: isCmdShim
      })
    } catch (e) {
      reject(e)
      return
    }
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`engine timed out after ${Math.round(timeoutMs / 1000)}s`))
    }, timeoutMs)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(out.trim())
      else reject(new Error(err.trim() || `${bin} exited with code ${code}`))
    })
    // A CLI that exits early closes stdin; ignore EPIPE.
    child.stdin.on('error', () => undefined)
    if (stdin !== null) child.stdin.write(stdin)
    child.stdin.end()
  })
}
