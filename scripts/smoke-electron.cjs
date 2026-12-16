// Headless smoke test of the REAL Electron app (main process, preload, renderer, real services).
//   npm i --no-save playwright-core   (dev-only, not a dependency)
//   npx electron-vite build
//   xvfb-run -a node scripts/smoke-electron.cjs [shots-dir]
// Uses a throwaway userData folder (SSG_USERDATA) and the scripted fake AI engine (STUDY_FAKE_LLM=1).
const { _electron } = require('playwright-core')
const os = require('os'), path = require('path'), fs = require('fs')

const SHOTS = process.argv[2] || path.join(os.tmpdir(), 'payirchi-electron-shots')
fs.mkdirSync(SHOTS, { recursive: true })
const root = path.resolve(__dirname, '..')
let n = 0
const results = []
let smokePack = ''

;(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'payirchi-smoke-'))
  // SMOKE_EXECUTABLE=/path/to/unpacked/app runs a packaged build (electron-builder --dir) instead of the sources.
  const exe = process.env.SMOKE_EXECUTABLE
  const app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: exe ? ['--no-sandbox', '--disable-gpu'] : ['.', '--no-sandbox', '--disable-gpu'], cwd: root, env: { ...process.env, SSG_USERDATA: tmp, STUDY_FAKE_LLM: '1' }, timeout: 60000 })
  const win = await app.firstWindow()
  const errors = []
  win.on('dialog', (d) => { d.accept().catch(() => {}) }) // the navigation guard uses window.confirm
  win.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await win.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
  await win.waitForTimeout(1500)

  const shot = async (name) => { await win.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) }) }
  const go = async (hash) => { await win.evaluate((h) => { location.hash = h }, hash); await win.waitForTimeout(500) }
  const step = async (name, fn) => {
    try { await fn(); results.push(['PASS', name]); await shot(name.replace(/\W+/g, '-').toLowerCase()).catch(() => {}) }
    catch (e) { results.push(['FAIL', name + ': ' + String(e.message).split('\n')[0]]); await shot('FAIL-' + name.replace(/\W+/g, '-').toLowerCase()).catch(() => {}) }
  }
  const text = () => win.evaluate(() => document.body.innerText)
  const expectText = async (t, timeout = 8000) => { await win.getByText(t, { exact: false }).first().waitFor({ timeout }) }

  await step('first launch shows onboarding', async () => { await expectText('Welcome to Payirchi') })
  await step('skip onboarding, library shows both builtin packs', async () => {
    await win.getByRole('button', { name: 'Skip' }).click()
    await expectText('SQL Server for support engineers'); await expectText('Supporting AI and developer tools')
    const t = await text()
    if (!/50 lessons/.test(t) || !/36 lessons/.test(t) || !/206 items/.test(t)) throw new Error('counts wrong: ' + t.slice(0, 400))
  })
  await step('open the AI pack overview', async () => { await go('#/pack/ai-devtools-support'); await expectText('Overview', 8000); await expectText('Supporting AI') })
  await step('read a lesson and mark it read', async () => {
    await go('#/pack/ai-devtools-support/learn')
    await win.waitForTimeout(800)
    await win.getByRole('button', { name: /Start reading|Continue/ }).first().click()
    await win.waitForTimeout(800)
    await win.getByRole('button', { name: 'Mark as read' }).click()
    await expectText('Read. Mark unread')
  })
  await step('answer an mcq item (auto graded)', async () => {
    await go('#/pack/ai-devtools-support/practise?type=mcq')
    await win.waitForTimeout(800)
    await win.locator('.pr-list-pane button, .pr-list-pane a, .pr-list-pane [role="button"], .pr-list-pane li').first().click()
    await win.locator('.ir-choice').first().click()
    await win.getByRole('button', { name: /Check answer/ }).click()
    await win.locator('.ir-result-card').first().waitFor({ timeout: 8000 })
  })
  await step('answer a recall item (self graded)', async () => {
    await go('#/pack/ai-devtools-support/practise?type=recall')
    await win.waitForTimeout(800)
    await win.locator('.pr-list-pane button, .pr-list-pane a, .pr-list-pane [role="button"], .pr-list-pane li').first().click()
    await win.getByRole('button', { name: /Show answer/ }).click()
    await win.getByRole('button', { name: /Good/ }).first().click()
    await win.waitForTimeout(800)
  })
  await step('answer an explain item graded by the (fake) AI engine', async () => {
    await go('#/pack/ai-devtools-support/practise?type=explain')
    await win.waitForTimeout(800)
    await win.locator('.pr-list-pane button, .pr-list-pane a, .pr-list-pane [role="button"], .pr-list-pane li').first().click()
    await win.locator('textarea').first().fill('I would reproduce the issue, collect logs and compare against a known good setup.')
    await win.getByRole('button', { name: /Grade|Submit|Check/ }).first().click()
    await expectText('What a stronger answer adds', 10000)
  })
  await step('numeric instrument: answered in the real app (renderer, preload, main grader)', async () => {
    const created = await win.evaluate(async () => {
      const s = await window.study.createEmptyPack('Smoke instruments', 'skill')
      const mod = s.manifest.modules[0].id
      await window.study.saveItem(s.manifest.id, { id: 'smoke-num', moduleId: mod, difficulty: 'basic', tags: [], title: 'Smoke numeric', type: 'instrument', instrument: 'numeric', promptMd: 'Water for 1000 g of flour at 65% hydration?', config: { answer: 650, tolerance: { abs: 5 }, unit: 'g', workedSolutionMd: '0.65 x 1000 = 650 g' } })
      return s.manifest.id
    })
    smokePack = created
    await win.reload(); await win.waitForTimeout(1500) // data written through the API directly: reload so the caches refresh
    await go(`#/pack/${created}/practise/smoke-num`)
    await win.getByLabel(/Your answer/).first().fill('1,000')
    await win.getByLabel(/Your answer/).first().press('Enter')
    await expectText('Not quite', 8000)
    await expectText('Worked solution', 8000)
    await win.getByRole('button', { name: /Try again/ }).click()
    await win.getByLabel(/Your answer/).first().fill('651')
    await win.getByLabel(/Your answer/).first().press('Enter')
    await expectText('Correct.', 8000)
    const st = await win.evaluate((id) => window.study.getProgress(id), created)
    if (!st.items['smoke-num'] || st.items['smoke-num'].attempts !== 2) throw new Error('progress not recorded: ' + JSON.stringify(st.items))
  })
  await step('custom tool: the sealed frame starts under the real app CSP and its result is graded', async () => {
    const starter = fs.readFileSync(path.join(root, 'src/renderer/src/instruments/custom/starter.ts'), 'utf8').match(/`([\s\S]*)`/)[1]
    const html = starter.replace(/\\`/g, '`')
    await win.evaluate(async ({ id, html }) => {
      const p = await window.study.getPack(id)
      await window.study.saveCustomInstrument(id, { id: 'custom:tapper', title: 'Tapper', description: 'Tap five times', html, grading: 'computed', origin: 'manual' })
      await window.study.saveItem(id, { id: 'smoke-tap', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke tapper', type: 'instrument', instrument: 'custom:tapper', promptMd: 'Tap the button five times and finish.', config: { taps: 2 } })
    }, { id: smokePack, html })
    await win.reload(); await win.waitForTimeout(1500)
    await go(`#/pack/${smokePack}/practise/smoke-tap`)
    const frame = win.frameLocator('iframe[title="Tapper"]')
    await frame.locator('#tap').waitFor({ timeout: 10000 })
    await frame.locator('#tap').click()
    await frame.locator('#tap').click()
    await frame.locator('#done').click()
    await expectText('The tool scored this', 8000)
  })
  await step('custom tool: a hostile document is contained in the real app', async () => {
    const hostile = `<!doctype html><html><body><script>
var r = [];
function p(n, f) { try { f(); r.push(n + ' NOT-BLOCKED'); } catch (e) { r.push(n + ' blocked'); } }
p('parent', function () { return window['pa' + 'rent']['stu' + 'dy'].answer; });
p('top', function () { return window['to' + 'p']['docu' + 'ment'].title; });
p('storage', function () { return localStorage.length; });
p('eval', function () { return eval('1'); });
var left = 2;
function fin() { if (--left === 0) window['pa' + 'rent'].postMessage({ t: 'submit', submission: {}, score: 1, summary: 'PROBE ' + r.join(', ') }, '*'); }
fetch('http://127.0.0.1:9/').then(function () { r.push('fetch NOT-BLOCKED'); fin(); }, function () { r.push('fetch blocked'); fin(); });
var i = new Image(); i.onload = function () { r.push('img NOT-BLOCKED'); fin(); }; i.onerror = function () { r.push('img blocked'); fin(); }; i.src = 'http://127.0.0.1:9/x.png';
window['pa' + 'rent'].postMessage({ t: 'ready' }, '*');
</script></body></html>`
    // written straight to the pack folder: the safety scan would (rightly) refuse to save this document
    const dir = path.join(tmp, 'packs', smokePack)
    const widgets = JSON.parse(fs.readFileSync(path.join(dir, 'widgets.json'), 'utf8'))
    widgets.push({ id: 'custom:hostile', title: 'Hostile', description: 'x', html: hostile, grading: 'computed', origin: 'manual' })
    fs.writeFileSync(path.join(dir, 'widgets.json'), JSON.stringify(widgets))
    await win.evaluate(async (id) => {
      const p = await window.study.getPack(id)
      await window.study.saveItem(id, { id: 'smoke-hostile', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke hostile', type: 'instrument', instrument: 'custom:hostile', promptMd: 'Probe.', config: {} })
    }, smokePack)
    await win.reload(); await win.waitForTimeout(1500)
    await go(`#/pack/${smokePack}/practise/smoke-hostile`)
    await expectText('PROBE', 15000)
    const t = await text()
    const line = (t.match(/PROBE [^\n]*/) || [''])[0]
    if (/NOT-BLOCKED/.test(line) || !/parent blocked/.test(line) || !/fetch blocked/.test(line) || !/img blocked/.test(line)) throw new Error('hostile document was not contained: ' + line)
  })
  await step('custom tool: Pack Studio writes, live-checks (real window over IPC), repairs, amends and reverts a tool', async () => {
    const r = await win.evaluate(async (id) => {
      const s = window.study
      const wait = async (job) => { for (let i = 0; i < 160; i++) { const j = (await s.listJobs()).find((x) => x.id === job.id); if (j && ['done', 'failed', 'cancelled'].includes(j.state)) return j; await new Promise((r) => setTimeout(r, 500)) } throw new Error('tool job did not finish') }
      const out = {}
      const ok = await wait(await s.generateInstrument(id, 'Name the note at a fretboard position', undefined, { title: 'Smoke fretboard', grading: 'computed' }))
      out.ok = { state: ok.state, live: ok.steps.find((x) => /Live check/.test(x.label))?.detail, tool: ok.steps.find((x) => /^Tool:/.test(x.label))?.detail }
      let pack = await s.getPack(id)
      const t = pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard')
      out.verified = t && t.verified && t.verified.ok
      const crash = await wait(await s.generateInstrument(id, 'Name the note [fake:live-fail]', undefined, { title: 'Smoke crash', grading: 'computed' }))
      out.crash = { state: crash.state, repair: crash.steps.find((x) => /Repair/.test(x.label))?.detail, live: crash.steps.find((x) => /Live check/.test(x.label))?.detail }
      const never = await wait(await s.generateInstrument(id, 'Name the note [fake:always-fail]', undefined, { title: 'Smoke never', grading: 'computed' }))
      out.never = { state: never.state, error: never.error }
      const amended = await wait(await s.generateInstrument(id, 'Make the buttons bigger', 'custom:smoke-fretboard'))
      pack = await s.getPack(id)
      out.amend = { state: amended.state, history: pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard').history?.length, marked: pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard').html.includes('amended: Make the buttons bigger') }
      pack = await s.revertCustomInstrument(id, 'custom:smoke-fretboard')
      out.revert = { marked: pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard').html.includes('amended:'), history: pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard').history?.length ?? 0 }
      return out
    }, smokePack)
    if (r.ok.state !== 'done' || /Could not be live-checked/.test(r.ok.live || '') || !r.verified) throw new Error('the real window did not live-check the tool: ' + JSON.stringify(r.ok))
    if (r.crash.state !== 'done' || !/corrected version passed/.test(r.crash.repair || '')) throw new Error('the live check did not catch a crashing tool and repair it: ' + JSON.stringify(r.crash))
    if (r.never.state !== 'failed' || !/could not be made to work/.test(r.never.error || '')) throw new Error('a tool that fails twice must fail the job: ' + JSON.stringify(r.never))
    if (r.amend.state !== 'done' || r.amend.history !== 1 || !r.amend.marked) throw new Error('amend: ' + JSON.stringify(r.amend))
    if (r.revert.marked || r.revert.history !== 0) throw new Error('revert: ' + JSON.stringify(r.revert))
  })
  await step('start a spaced review', async () => {
    await go('#/pack/ai-devtools-support/review')
    await win.waitForTimeout(800)
    await win.getByRole('button', { name: /Start review|Learn \d+ new items/ }).first().click()
    await win.locator('.ir-prompt, .rv-card, .pr-session, [class*="review"]').first().waitFor({ timeout: 8000 })
  })
  await step('SQL pack sandbox runs a query on PGlite', async () => {
    await go('#/pack/sql-server/sandbox')
    await win.waitForTimeout(1500)
    const ed = win.locator('.cm-content').first()
    await ed.click()
    await win.keyboard.press('Control+A')
    await win.keyboard.type('SELECT COUNT(*) AS n FROM Customers')
    await win.keyboard.press('Control+Enter')
    await win.waitForSelector('table, .rg-table, [role="grid"]', { timeout: 20000 })
  })
  await step('SQL item graded against PGlite through the real answer()', async () => {
    const r = await win.evaluate(async () => {
      const pack = await window.study.getPack('sql-server')
      const it = pack.items.find((i) => i.type === 'sql')
      const o = await window.study.answer('sql-server', it.id, { type: 'sql', sql: it.solution.pglite })
      return { pass: o.pass, by: o.gradedBy }
    })
    if (!r.pass) throw new Error('solution did not pass: ' + JSON.stringify(r))
  })
  await step('Pack Studio: brief to outline with the fake engine', async () => {
    await go('#/studio')
    await win.getByPlaceholder(/Supporting AI and developer tools/).fill('Reverse proxies for support engineers')
    await win.getByRole('button', { name: /Draft outline/ }).click()
    await expectText('Basics', 30000)
  })
  await step('Pack Studio: write a tiny pack', async () => {
    await win.getByRole('button', { name: /Write the pack/ }).click()
    await expectText('Open the pack', 60000)
  })
  await step('the generated pack is in the library and validates', async () => {
    const r = await win.evaluate(async () => {
      const l = await window.study.listPacks()
      const g = l.find((p) => p.manifest.origin === 'generated')
      const issues = g ? await window.study.validatePack(g.manifest.id) : []
      return { found: !!g, lessons: g?.counts.lessons, errors: issues.filter((i) => i.severity === 'error').length }
    })
    if (!r.found || r.lessons !== 3 || r.errors) throw new Error(JSON.stringify(r))
  })
  await step('window close with a live interview asks first and stays open on "Keep working"', async () => {
    await go('#/pack/ai-devtools-support/interview')
    await win.getByRole('button', { name: /Start/ }).first().click()
    await win.locator('textarea').first().waitFor({ timeout: 8000 })
    await win.locator('textarea').first().click()
    const asked = await app.evaluate(({ dialog, BrowserWindow }) => new Promise((resolve) => {
      let n = 0
      dialog.showMessageBoxSync = () => { n++; return 1 } // "Keep working"
      const w = BrowserWindow.getAllWindows()[0]
      w.close()
      setTimeout(() => resolve({ asked: n, open: BrowserWindow.getAllWindows().length }), 1500)
    }))
    if (asked.asked < 1 || asked.open !== 1) throw new Error('expected a prompt and the window to stay open: ' + JSON.stringify(asked))
    await go('#/pack/ai-devtools-support/review') // leave the interview so later steps are not guarded
  })
  await step('settings screen', async () => { await go('#/settings'); await expectText('Appearance') })
  await step('command palette opens', async () => { await win.keyboard.press('Control+K'); await win.waitForTimeout(500) })

  await step('window close with a live interview closes the app on "Close anyway"', async () => {
    await win.keyboard.press('Escape')
    await go('#/pack/ai-devtools-support/interview')
    await win.getByRole('button', { name: /Start/ }).first().click()
    await win.locator('textarea').first().waitFor({ timeout: 8000 })
    await win.locator('textarea').first().click()
    const closed = new Promise((r) => app.process().once('exit', () => r(true)))
    await app.evaluate(({ dialog, BrowserWindow }) => { dialog.showMessageBoxSync = () => 0; BrowserWindow.getAllWindows()[0].close() })
    const ended = await Promise.race([closed, new Promise((r) => setTimeout(() => r(false), 8000))])
    if (!ended) throw new Error('the app did not exit after confirming')
  })

  console.log(results.map((r) => r.join(' ')).join('\n'))
  if (errors.length) console.log('\nRENDERER ERRORS:\n' + [...new Set(errors)].slice(0, 15).join('\n'))
  await app.close().catch(() => {})
  fs.rmSync(tmp, { recursive: true, force: true })
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0)
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2) })
