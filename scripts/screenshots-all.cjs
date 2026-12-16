// Every screen and state of the whole product, from the web preview, in one run: the phase-3 screens plus every instrument,
// the practice log, the tool trust panel, Studio's tool steps and the editor's Tools section.
//   npm i --no-save playwright-core ; npm run build:web
//   node scripts/screenshots-all.cjs <out-dir>            (default out-dir: /tmp/payirchi-shots-all)
// Output: <out-dir>/<1440x900|1100x700>/<group>/<theme>-<state>.png   at 1440x900 light + dark and 1100x700 light.
const { spawnSync } = require('child_process')
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..')
const OUT = process.argv[2] || '/tmp/payirchi-shots-all'
const PORT = 5399
// serve out/web with python's static server (missing files must be 404, not the index page: the font loader waits on them)
const { spawn } = require('child_process')
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'out/web')], { stdio: 'ignore' })
const GROUPS = [
  ['app', 'screenshots.cjs', (a) => a],
  ['instruments', 'screenshots-instruments.cjs', (a) => a],
  ['canvas', 'screenshots-canvas.cjs', (a) => a],
  ['code', 'screenshots-code.cjs', (a) => a.map((x) => x.replace('--size=', '--sizes='))],
  ['procedure-log', 'screenshots-procedure-log.cjs', (a) => a],
  ['custom-tools', 'screenshots-custom-tools.cjs', () => []]
]
const RUNS = [['1440x900', 'light,dark'], ['1100x700', 'light']]
setTimeout(() => {
  let failed = 0
  for (const [size, themes] of RUNS) {
    for (const [group, script, argv] of GROUPS) {
      if (group === 'custom-tools' && size !== RUNS[0][0]) continue // that script takes both sizes and both themes itself
      const dir = path.join(OUT, size, group)
      fs.mkdirSync(dir, { recursive: true })
      const r = spawnSync('node', [path.join(__dirname, script), dir, ...argv([`--size=${size}`, `--themes=${themes}`])], { env: { ...process.env, BASE: `http://127.0.0.1:${PORT}/` }, encoding: 'utf8', timeout: 20 * 60 * 1000 })
      const out = (r.stdout || '') + (r.stderr || '')
      console.log(`${size} ${group}: ${out.trim().split('\n').slice(-6).join(' | ')}`)
      if (r.status !== 0) failed++
    }
  }
  server.kill()
  process.exit(failed ? 1 : 0)
}, 1000)
