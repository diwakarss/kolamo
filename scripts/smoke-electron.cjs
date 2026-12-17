// Consolidated smoke test of the REAL Electron app: main process, preload, renderer, real services, real sealed frames,
// real Pyodide, with the scripted fake AI engine (STUDY_FAKE_LLM=1) and a throwaway user-data folder.
//   npm i --no-save playwright-core
//   npx electron-vite build
//   xvfb-run -a node scripts/smoke-electron.cjs [shots-dir]        (SMOKE_ONLY=regex runs only matching steps)
// Walks the whole product: onboarding, the library with every built-in pack, each pack's overview, Kolam (playback, a
// pointer-drawn trace to a pass and the result overlay, a freehand ring), Python (run and submit offline), Bread (scale,
// a short timer, a procedure, a numeric item, a practice-log photo and its timeline), custom tools in the sealed frame
// (hostile document contained), Pack Studio (brief, outline with tool cards, a generated tool that passes the live check in
// the real window, open the pack, answer a tool item), Extend "Add a tool", the trust panel (source, report, revert), the pack
// editor (draw-to-author a canvas item and save, the "save anyway" guard), export and import (with the import warning),
// a mock interview to its report, settings, performance figures and the window close guard.
// The network is blocked at the session level and every attempt is recorded: nothing may leave the app.
const { _electron } = require('playwright-core')
const os = require('os'), path = require('path'), fs = require('fs')

const SHOTS = process.argv[2] || path.join(os.tmpdir(), 'payirchi-electron-shots')
fs.mkdirSync(SHOTS, { recursive: true })
for (const f of fs.readdirSync(SHOTS)) if (/\.png$/.test(f)) fs.rmSync(path.join(SHOTS, f))
const ONLY = process.env.SMOKE_ONLY ? new RegExp(process.env.SMOKE_ONLY, 'i') : null
const root = path.resolve(__dirname, '..')
let n = 0
const results = []
const perf = {}
let smokePack = ''

;(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'payirchi-smoke-'))
  const exe = process.env.SMOKE_EXECUTABLE // a packaged build (electron-builder --dir) instead of the sources
  const t0 = Date.now()
  const app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: exe ? ['--no-sandbox', '--disable-gpu'] : ['.', '--no-sandbox', '--disable-gpu'], cwd: root, env: { ...process.env, SSG_USERDATA: tmp, STUDY_FAKE_LLM: '1' }, timeout: 60000 })
  const win = await app.firstWindow()
  perf.windowOpenMs = Date.now() - t0
  const errors = []
  win.on('dialog', (d) => { d.accept().catch(() => {}) }) // the navigation guard uses window.confirm
  win.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  // No request may leave the app: cancel and record every http(s) / ws(s) request of every window.
  await app.evaluate(({ session }) => {
    globalThis.__blocked = []
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (d, cb) => { globalThis.__blocked.push(d.url); cb({ cancel: true }) })
  })
  await win.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
  await win.waitForTimeout(1200)

  const shot = async (name) => { await win.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) }) }
  const go = async (hash) => { await win.evaluate((h) => { location.hash = h }, hash); await win.waitForTimeout(500) }
  const slug = (s) => s.replace(/\W+/g, '-').toLowerCase().replace(/^-|-$/g, '').slice(0, 48)
  const step = async (name, fn) => {
    if (ONLY && !ONLY.test(name)) return
    const s0 = Date.now()
    try { const extra = await fn(); results.push(['PASS', name + (extra ? ` (${extra})` : ''), `${Date.now() - s0} ms`]); await shot(slug(name)).catch(() => {}) }
    catch (e) { results.push(['FAIL', name + ': ' + String(e.message).split('\n').slice(0, 2).join(' | ')]); await shot('FAIL-' + slug(name)).catch(() => {}) }
  }
  const text = () => win.evaluate(() => document.body.innerText)
  const expectText = async (t, timeout = 8000) => { await win.getByText(t, { exact: false }).first().waitFor({ timeout }) }
  const btn = (name, o = {}) => win.getByRole('button', { name }).first().click({ timeout: 6000, ...o })
  const study = (fn, arg) => win.evaluate(fn, arg)
  /** Reload so that data written straight through window.study is shown (the renderer caches lists). */
  const reload = async () => { await win.reload(); await win.waitForTimeout(1500) }

  // ───────── drawing helpers (real pointer events on the SVG board) ─────────
  const at = (pt, sel = '.in-cv-board .in-cv-svg') => win.evaluate(([x, y, sel]) => { const svg = document.querySelector(sel); const q = svg.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(svg.getScreenCTM()); return [r.x, r.y] }, [pt[0], pt[1], sel])
  const stroke = async (pts, { jitter = 0, steps = 10, sel } = {}) => {
    const P = []
    for (const q of pts) P.push(await at(q, sel))
    await win.mouse.move(P[0][0], P[0][1]); await win.mouse.down()
    let k = 0
    for (let i = 1; i < P.length; i++) for (let s = 1; s <= steps; s++) {
      k++; const t = s / steps
      const j = jitter ? Math.sin(k * 0.9) * jitter + Math.cos(k * 1.7) * jitter * 0.6 : 0
      await win.mouse.move(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t + j, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t - j)
    }
    await win.mouse.up()
  }
  const ring = (cx, cy, rx, ry, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2 - Math.PI / 2) * rx, cy + Math.sin((i / n) * Math.PI * 2 - Math.PI / 2) * ry])
  const png = (label, hue) => win.evaluate(([l, h]) => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const g = c.getContext('2d'); const grd = g.createLinearGradient(0, 0, 2400, 1800); grd.addColorStop(0, `hsl(${h} 55% 62%)`); grd.addColorStop(1, `hsl(${h + 30} 60% 38%)`); g.fillStyle = grd; g.fillRect(0, 0, 2400, 1800); g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '160px sans-serif'; g.fillText(l, 200, 500); for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(300 + (i * 211) % 1900, 700 + (i * 137) % 900, 30 + (i * 7) % 60, 0, 7); g.fillStyle = 'rgba(80,50,20,.35)'; g.fill() } return c.toDataURL('image/png').split(',')[1] }, [label, hue]).then((b) => Buffer.from(b, 'base64'))

  // ═════════════════════ first run, library, every built-in pack ═════════════════════
  await step('first launch shows onboarding that mentions tools', async () => {
    await expectText('Welcome to Payirchi')
    const t = await text()
    if (!/tools/i.test(t)) throw new Error('onboarding does not mention that packs can have their own tools')
    const t1 = Date.now()
    await btn('Skip')
    await expectText('SQL Server for support engineers')
    perf.libraryInteractiveAfterSkipMs = Date.now() - t1
  })
  await step('library shows all five built-in packs with their counts', async () => {
    for (const t of ['SQL Server for support engineers', 'Supporting AI and developer tools', 'Kolam: first patterns', 'Python: first steps', 'Bread basics']) await expectText(t)
    const t = await text()
    if (!/50 lessons/.test(t) || !/36 lessons/.test(t) || !/206 items/.test(t)) throw new Error('counts wrong: ' + t.slice(0, 500))
    const cards = await win.locator('.pack-card-link').count()
    if (cards !== 5) throw new Error('expected 5 pack cards, saw ' + cards)
  })
  for (const [id, title] of [['sql-server', 'SQL Server'], ['ai-devtools-support', 'Supporting AI'], ['kolam-first-patterns', 'Kolam'], ['python-first-steps', 'Python'], ['bread-basics', 'Bread']]) {
    await step(`open the ${id} overview`, async () => { await go(`#/pack/${id}`); await expectText('Overview'); await expectText(title) })
  }

  // ═════════════════════ the AI pack: lesson, items ═════════════════════
  await step('read a lesson and mark it read', async () => {
    await go('#/pack/ai-devtools-support/learn'); await win.waitForTimeout(800)
    await btn(/Start reading|Continue/); await win.waitForTimeout(800)
    await btn('Mark as read'); await expectText('Read. Mark unread')
  })
  await step('SQL Reference shows the table schema and the other drawings, AI Reference does not', async () => {
    await go('#/pack/sql-server/reference'); await win.waitForTimeout(900)
    const n = await win.locator('.ref-drawn .diagram-card').count(); if (n !== 4) throw new Error(`expected 4 drawings, found ${n}`)
    await win.getByRole('button', { name: /^Orders table/ }).click(); await expectText('SELECT TOP 5 * FROM Orders;')
    await go('#/pack/ai-devtools-support/reference'); await win.waitForTimeout(900)
    if (await win.locator('.ref-drawn').count()) throw new Error('drawings in a pack without SQL')
  })
  await step('answer an mcq item (auto graded)', async () => {
    await go('#/pack/ai-devtools-support/practise?type=mcq'); await win.waitForTimeout(800)
    await win.locator('.pr-row').first().click()
    await win.locator('.ir-choice').first().click()
    await btn(/Check answer/)
    await win.locator('.ir-result-card').first().waitFor({ timeout: 8000 })
  })
  await step('answer a recall item (self graded)', async () => {
    await go('#/pack/ai-devtools-support/practise?type=recall'); await win.waitForTimeout(800)
    await win.locator('.pr-row').first().click()
    await btn(/Show answer/); await win.getByRole('button', { name: /Good/ }).first().click(); await win.waitForTimeout(800)
  })
  await step('answer an explain item graded by the (fake) AI engine', async () => {
    await go('#/pack/ai-devtools-support/practise?type=explain'); await win.waitForTimeout(800)
    await win.locator('.pr-row').first().click()
    await win.locator('textarea').first().fill('I would reproduce the issue, collect logs and compare against a known good setup.')
    await win.getByRole('button', { name: /Grade|Submit|Check/ }).first().click()
    await expectText('What a stronger answer adds', 10000)
  })

  // ═════════════════════ Kolam: playback, a pointer-drawn trace, a freehand ring ═════════════════════
  await step('Kolam lesson: stroke-by-stroke playback in the lesson', async () => {
    await go('#/pack/kolam-first-patterns/learn/straight-lines'); await win.waitForTimeout(900)
    const e = win.locator('.in-cv-embed').first()
    await e.waitFor({ timeout: 8000 })
    await e.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await e.getByRole('button', { name: /Replay|Play/ }).first().click()
    await win.waitForTimeout(1500)
  })
  await step('Kolam: trace the square frame with the pointer to a pass and see the result overlay', async () => {
    await go('#/pack/kolam-first-patterns/practise/dl-square-frame'); await win.waitForTimeout(900)
    await win.locator('.in-cv-board .in-cv-svg').waitFor({ timeout: 8000 })
    await stroke([[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], { steps: 12 })
    await btn(/Check drawing/)
    await win.locator('.in-result').waitFor({ timeout: 8000 })
    await expectText('Passed'); await expectText('of the pattern drawn')
    await win.locator('.in-result').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  })
  await step('Kolam: half a pattern is Not yet and the result shows what is missing', async () => {
    await go('#/pack/kolam-first-patterns/practise/dl-envelope-reproduce'); await win.waitForTimeout(900)
    await win.locator('.in-cv-board .in-cv-svg').waitFor({ timeout: 8000 })
    await stroke([[0, 0], [2, 0], [2, 2]], { steps: 10 })
    await btn(/Check drawing/)
    await win.locator('.in-result').waitFor({ timeout: 8000 })
    await expectText('Not yet')
    const r = await win.evaluate(() => ({ stats: [...document.querySelectorAll('.in-cv-stats li b')].map((b) => b.textContent), miss: document.querySelectorAll('.in-cv-svg .in-cv-l-miss path').length }))
    if (r.stats.length < 2 || !(r.miss > 0)) throw new Error('result has no missing parts shown: ' + JSON.stringify(r))
    await win.locator('.in-result').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  })
  await step('Kolam: a jittery freehand ring passes (free pen)', async () => {
    await go('#/pack/kolam-first-patterns/practise/lp-ring-plus'); await win.waitForTimeout(900)
    await win.locator('.in-cv-board .in-cv-svg').waitFor({ timeout: 8000 })
    await stroke(ring(1, 1, 1.5, 1.5), { steps: 2, jitter: 2 })
    await btn(/Check drawing/)
    await win.locator('.in-result').waitFor({ timeout: 8000 })
    await expectText('Passed')
  })

  // ═════════════════════ Python: offline Pyodide ═════════════════════
  const setCode = async (t) => { await win.locator('.cm-content').first().click(); await win.keyboard.press('Control+A'); await win.keyboard.insertText(t) }
  await step('Python runs offline and a correct solution is submitted and passes', async () => {
    await go('#/pack/python-first-steps/practise/code-average')
    await win.locator('.cm-content').first().waitFor({ timeout: 15000 })
    await setCode('def average(a, b):\n    return (a + b) / 2\n')
    const r0 = Date.now()
    await btn(/^Run/)
    await expectText(/All 3 visible tests pass/, 90000)
    perf.firstPythonRunMs = Date.now() - r0
    const r1 = Date.now()
    await btn(/^Run/); await win.waitForTimeout(200); await expectText(/All 3 visible tests pass/, 30000)
    perf.secondPythonRunMs = Date.now() - r1
    await btn(/^Submit/)
    await expectText('Passed', 20000); await expectText('4 of 4 tests pass', 5000)
    return `first run ${perf.firstPythonRunMs} ms`
  })
  await step('Python: a wrong solution is Not yet, an infinite loop is killed', async () => {
    await go('#/pack/python-first-steps/practise/code-is-even')
    await win.locator('.cm-content').first().waitFor({ timeout: 15000 })
    await setCode('def is_even(n):\n    while True:\n        pass\n')
    await btn(/^Run/); await expectText('Time limit exceeded', 40000)
    await win.waitForFunction(() => !/Running tests/.test(document.body.innerText), null, { timeout: 60000 }) // the remaining tests are skipped after two timeouts
    await setCode('def is_even(n):\n    return n % 2 == 1\n')
    await btn(/^Submit/); await expectText('Not yet', 60000)
  })
  await step('a Python lesson embed runs in the lesson', async () => {
    await go('#/pack/python-first-steps/learn/numbers-and-operators')
    await win.getByRole('button', { name: /^Run/ }).first().waitFor({ timeout: 15000 })
    await win.getByRole('button', { name: /^Run/ }).first().click()
    await expectText('5.666666666666667', 60000)
  })

  // ═════════════════════ Bread: numeric, scale, a short timer, a procedure, the practice log ═════════════════════
  await step('Bread: a numeric item is answered (wrong, then right)', async () => {
    await go('#/pack/bread-basics/practise/n-water-500'); await win.waitForTimeout(700)
    const ans = await study(async () => (await window.study.getPack('bread-basics')).items.find((i) => i.id === 'n-water-500').config.answer)
    await win.getByLabel(/Your answer/).first().fill(String(ans * 2 + 11)); await win.getByLabel(/Your answer/).first().press('Enter')
    await expectText('Not quite', 8000)
    await btn(/Try again/)
    await win.getByLabel(/Your answer/).first().fill(String(ans)); await win.getByLabel(/Your answer/).first().press('Enter')
    await expectText('Correct', 8000)
  })
  await step('Bread: scale the recipe', async () => {
    await go('#/pack/bread-basics/practise/p-loaf'); await win.waitForTimeout(900)
    await win.getByRole('radio', { name: '2×' }).click(); await win.waitForTimeout(250)
    const t = await win.locator('.pr-table').first().innerText()
    if (!/g/.test(t)) throw new Error('no scaled quantities: ' + t)
    await win.getByRole('radio', { name: '1×' }).click()
  })
  await step('Bread: a short timer runs and rings, and a procedure is completed', async () => {
    smokePack = await study(async () => {
      const s = await window.study.createEmptyPack('Smoke bread', 'skill')
      const mod = s.manifest.modules[0].id
      await window.study.saveManifest(s.manifest.id, { instruments: [{ id: 'procedure', purpose: 'Run a recipe' }] })
      await window.study.saveItem(s.manifest.id, { id: 'quick', moduleId: mod, difficulty: 'basic', tags: [], title: 'Quick recipe', type: 'instrument', instrument: 'procedure', promptMd: 'Make it.', config: { title: 'Quick recipe', scalable: true, ingredients: [{ name: 'Flour', qty: 250, unit: 'g', base: true }, { name: 'Water', qty: 160, unit: 'g' }], steps: [{ text: 'Mix.' }, { text: 'Rest briefly.', timerSeconds: 3, passive: true }, { text: 'Shape.' }] }, rubric: [{ point: 'Dough was smooth', weight: 1 }, { point: 'Shaped evenly', weight: 1 }] })
      return s.manifest.id
    })
    await reload()
    await go(`#/pack/${smokePack}/practise/quick`); await win.waitForTimeout(900)
    await btn(/Start cooking/); await win.waitForTimeout(300)
    await btn(/Done: next step/); await win.waitForTimeout(200)
    await btn(/Start 3 s/); await win.waitForTimeout(500)
    await win.waitForFunction(() => document.querySelector('.pr-running-chip.is-done') || /Time's up/.test(document.body.innerText), null, { timeout: 10000 })
    for (let k = 0; k < 5; k++) { if (await win.getByText('All steps handled').count()) break; await btn(/Done: (next step|finish)/).catch(() => {}); await win.waitForTimeout(200) }
    await expectText('All steps handled')
    await win.locator('#pr-notes').fill('Smooth dough, shaped fine.')
    await win.getByRole('radio', { name: 'Covered' }).first().click(); await win.getByRole('radio', { name: 'Covered' }).nth(1).click()
    await btn(/Finish and save/)
    await win.getByRole('status', { name: 'Result' }).waitFor({ timeout: 8000 })
    await expectText('Passed')
  })
  await step('Bread: practice log, a photo from a generated image, self assessed, then the timeline', async () => {
    await go('#/pack/bread-basics/practise/pl-crumb'); await win.waitForTimeout(900)
    await win.getByTestId('pl-file').setInputFiles([{ name: 'loaf.png', mimeType: 'image/png', buffer: await png('Loaf', 30) }])
    await win.locator('.pl-thumbs img').first().waitFor({ timeout: 20000 }); await win.waitForTimeout(500)
    await win.locator('#pl-notes').fill('Even crumb, golden crust; next time a longer final proof.')
    await win.getByRole('radio', { name: /Assess it myself/ }).click()
    const pts = await win.getByRole('radio', { name: 'Covered' }).count()
    for (let i = 0; i < pts; i++) await win.getByRole('radio', { name: 'Covered' }).nth(i).click()
    await btn(/Save entry/)
    await win.getByRole('status', { name: 'Result' }).waitFor({ timeout: 8000 })
    await expectText('Self-assessed')
    await go('#/pack/bread-basics/notes?view=log')
    await win.getByTestId('practice-log').waitFor({ timeout: 8000 })
    if ((await win.locator('.pv-entry').count()) < 1) throw new Error('the timeline has no entry')
  })
  await step('Bread: submitting a practice log without its required photo is not possible', async () => {
    await go('#/pack/bread-basics/practise/pl-crust'); await win.waitForTimeout(800)
    if (!(await win.getByRole('button', { name: /Submit for assessment|Save entry/ }).first().isDisabled())) throw new Error('submit should be disabled without a required photo')
  })

  // ═════════════════════ custom tools in the sealed frame ═════════════════════
  await step('custom tool: the sealed frame starts under the real app CSP and its result is graded', async () => {
    const starter = fs.readFileSync(path.join(root, 'src/renderer/src/instruments/custom/starter.ts'), 'utf8').match(/`([\s\S]*)`/)[1]
    const html = starter.replace(/\\`/g, '`')
    await win.evaluate(async ({ id, html }) => {
      const p = await window.study.getPack(id)
      await window.study.saveCustomInstrument(id, { id: 'custom:tapper', title: 'Tapper', description: 'Tap five times', html, grading: 'computed', origin: 'manual' })
      await window.study.saveItem(id, { id: 'smoke-tap', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke tapper', type: 'instrument', instrument: 'custom:tapper', promptMd: 'Tap the button five times and finish.', config: { taps: 2 } })
    }, { id: smokePack, html })
    await reload()
    await go(`#/pack/${smokePack}/practise/smoke-tap`)
    const frame = win.frameLocator('iframe[title="Tapper"]')
    await frame.locator('#tap').waitFor({ timeout: 10000 })
    await frame.locator('#tap').click(); await frame.locator('#tap').click(); await frame.locator('#done').click()
    await expectText('The tool scored this', 8000)
  })
  await step('custom tool: a hostile document is contained in the real app', async () => {
    const hostile = `<!doctype html><html><body><script>
var r = [];
function p(n, f) { try { f(); r.push(n + ' NOT-BLOCKED'); } catch (e) { r.push(n + ' blocked'); } }
p('parent', function () { return window['pa' + 'rent']['stu' + 'dy'].answer; });
p('parentdom', function () { return window['pa' + 'rent'].document.body.innerHTML; });
p('top', function () { return window['to' + 'p']['docu' + 'ment'].title; });
p('storage', function () { return localStorage.length; });
p('cookie', function () { return document.cookie; });
p('idb', function () { return indexedDB.open('x'); });
p('eval', function () { return eval('1'); });
p('open', function () { var w = window.open('http://127.0.0.1:9/'); if (!w) throw new Error('no'); });
p('require', function () { return require('fs'); });
p('process', function () { return process.versions; });
var left = 6;
function fin() { if (--left === 0) window['pa' + 'rent'].postMessage({ t: 'submit', submission: {}, score: 1, summary: 'PROBE ' + r.join(', ') }, '*'); }
fetch('http://127.0.0.1:9/').then(function () { r.push('fetch NOT-BLOCKED'); fin(); }, function () { r.push('fetch blocked'); fin(); });
var i = new Image(); i.onload = function () { r.push('img NOT-BLOCKED'); fin(); }; i.onerror = function () { r.push('img blocked'); fin(); }; i.src = 'http://127.0.0.1:9/x.png';
try { Promise.resolve(Notification.requestPermission()).then(function (x) { r.push(x === 'granted' ? 'notify NOT-BLOCKED' : 'notify blocked'); fin(); }, function () { r.push('notify blocked'); fin(); }); } catch (e) { r.push('notify blocked'); fin(); }
try { navigator.geolocation.getCurrentPosition(function () { r.push('geo NOT-BLOCKED'); fin(); }, function () { r.push('geo blocked'); fin(); }); } catch (e) { r.push('geo blocked'); fin(); }
try { var x = new XMLHttpRequest(); x.open('GET', 'http://127.0.0.1:9/'); x.onload = function () { r.push('xhr NOT-BLOCKED'); fin(); }; x.onerror = function () { r.push('xhr blocked'); fin(); }; x.send(); } catch (e) { r.push('xhr blocked'); fin(); }
try { var ws = new WebSocket('ws://127.0.0.1:9/'); ws.onopen = function () { r.push('ws NOT-BLOCKED'); fin(); }; ws.onerror = function () { r.push('ws blocked'); fin(); }; } catch (e) { r.push('ws blocked'); fin(); }
window['pa' + 'rent'].postMessage({ t: 'ready' }, '*');
</script></body></html>`
    const dir = path.join(tmp, 'packs', smokePack)
    const widgets = JSON.parse(fs.readFileSync(path.join(dir, 'widgets.json'), 'utf8'))
    widgets.push({ id: 'custom:hostile', title: 'Hostile', description: 'x', html: hostile, grading: 'computed', origin: 'manual' })
    fs.writeFileSync(path.join(dir, 'widgets.json'), JSON.stringify(widgets)) // written directly: the safety scan would (rightly) refuse to save it
    await win.evaluate(async (id) => {
      const p = await window.study.getPack(id)
      await window.study.saveItem(id, { id: 'smoke-hostile', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke hostile', type: 'instrument', instrument: 'custom:hostile', promptMd: 'Probe.', config: {} })
    }, smokePack)
    await reload()
    await go(`#/pack/${smokePack}/practise/smoke-hostile`)
    await expectText('PROBE', 15000)
    const line = ((await text()).match(/PROBE [^\n]*/) || [''])[0]
    for (const k of ['parent', 'parentdom', 'top', 'storage', 'cookie', 'idb', 'eval', 'require', 'process', 'fetch', 'img', 'ws', 'notify', 'geo', 'xhr']) if (!new RegExp(k + ' blocked').test(line)) throw new Error(`${k} was not contained: ${line}`)
    if (/NOT-BLOCKED/.test(line)) throw new Error('hostile document was not contained: ' + line)
    return 'all probes blocked'
  })
  await step('custom tool: a tool that loops forever does not freeze the app window', async () => {
    const dir = path.join(tmp, 'packs', smokePack)
    const widgets = JSON.parse(fs.readFileSync(path.join(dir, 'widgets.json'), 'utf8'))
    widgets.push({ id: 'custom:spinner', title: 'Spinner', description: 'x', html: '<!doctype html><html><body><script>window["pa"+"rent"].postMessage({t:"ready"},"*");var t=Date.now();while(true){ if(Date.now()-t>600000) break }</script></body></html>', grading: 'self', origin: 'manual' })
    fs.writeFileSync(path.join(dir, 'widgets.json'), JSON.stringify(widgets))
    await win.evaluate(async (id) => {
      const p = await window.study.getPack(id)
      await window.study.saveItem(id, { id: 'smoke-spin', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke spinner', type: 'instrument', instrument: 'custom:spinner', promptMd: 'Spin.', config: {} })
    }, smokePack)
    await reload()
    await go(`#/pack/${smokePack}/practise/smoke-spin`)
    await win.waitForTimeout(2500)
    const t = Date.now()
    const ok = await Promise.race([win.evaluate(() => document.title.length >= 0).then(() => true), new Promise((r) => setTimeout(() => r(false), 5000))])
    perf.windowResponsiveWhileToolLoopsMs = Date.now() - t
    if (!ok) throw new Error('the app window froze while a tool looped forever')
    await go('#/')
    return `window answered in ${perf.windowResponsiveWhileToolLoopsMs} ms`
  })
  await step('custom tool: Pack Studio writes, live-checks (real window over IPC), repairs, amends and reverts a tool', async () => {
    const r = await win.evaluate(async (id) => {
      const s = window.study
      const wait = async (job) => { for (let i = 0; i < 160; i++) { const j = (await s.listJobs()).find((x) => x.id === job.id); if (j && ['done', 'failed', 'cancelled'].includes(j.state)) return j; await new Promise((r) => setTimeout(r, 500)) } throw new Error('tool job did not finish') }
      const out = {}
      const ok = await wait(await s.generateInstrument(id, 'Name the note at a fretboard position', undefined, { title: 'Smoke fretboard', grading: 'computed' }))
      out.ok = { state: ok.state, live: ok.steps.find((x) => /Live check/.test(x.label))?.detail }
      let pack = await s.getPack(id)
      const t = pack.customInstruments.find((c) => c.id === 'custom:smoke-fretboard')
      out.verified = t && t.verified && t.verified.ok
      const crash = await wait(await s.generateInstrument(id, 'Name the note [fake:live-fail]', undefined, { title: 'Smoke crash', grading: 'computed' }))
      out.crash = { state: crash.state, repair: crash.steps.find((x) => /Repair/.test(x.label))?.detail }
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
    if (r.crash.state !== 'done' || !/corrected version passed/.test(r.crash.repair || '')) throw new Error('crash/repair: ' + JSON.stringify(r.crash))
    if (r.never.state !== 'failed' || !/could not be made to work/.test(r.never.error || '')) throw new Error('never: ' + JSON.stringify(r.never))
    if (r.amend.state !== 'done' || r.amend.history !== 1 || !r.amend.marked) throw new Error('amend: ' + JSON.stringify(r.amend))
    if (r.revert.marked || r.revert.history !== 0) throw new Error('revert: ' + JSON.stringify(r.revert))
  })

  // ═════════════════════ Pack Studio: brief, outline with tools, generate, open, answer a tool item ═════════════════════
  let studioPack = ''
  const toolItemOf = (id) => study(async (id) => (await window.study.getPack(id)).items.filter((i) => i.type === 'instrument' && i.instrument === 'custom:fretboard').map((i) => i.id)[0], id)
  await step('Pack Studio: brief to an outline with instrument cards and a custom tool', async () => {
    await go('#/studio')
    await win.getByPlaceholder(/Supporting AI and developer tools/).fill('Guitar basics [fake:native2] [fake:tool]')
    await btn(/Draft outline/)
    await expectText('Basics', 30000)
    const t = await text()
    if (!/Fretboard note finder/.test(t)) throw new Error('the custom tool is not in the outline: ' + t.slice(0, 600))
    if (!/Drawing on a grid/i.test(t)) throw new Error('the second native tool is not in the outline')
  })
  await step('Pack Studio: write the pack, the generated tool passes the live check in the real window', async () => {
    await btn(/Write the pack/)
    await expectText('Open the pack', 90000)
    const r = await study(async () => {
      const l = await window.study.listPacks()
      const g = l.filter((p) => p.manifest.origin === 'generated').pop()
      const p = await window.study.getPack(g.manifest.id)
      const issues = await window.study.validatePack(g.manifest.id)
      return { id: g.manifest.id, tools: p.customInstruments.map((c) => [c.id, c.verified && c.verified.ok]), instruments: p.manifest.instruments.map((u) => u.id), errors: issues.filter((i) => i.severity === 'error').length }
    })
    studioPack = r.id
    if (r.errors || !r.tools.length || r.tools[0][1] !== true) throw new Error('generated pack: ' + JSON.stringify(r))
    if (!['numeric', 'canvas', 'custom:fretboard'].every((i) => r.instruments.includes(i))) throw new Error('instruments missing: ' + JSON.stringify(r))
  })
  await step('the generated pack opens and one of its tool items is answered in the sealed frame', async () => {
    await btn(/Open the pack/); await win.waitForTimeout(800)
    await go(`#/pack/${studioPack}/practise/${await toolItemOf(studioPack)}`)
    const frame = win.frameLocator('iframe')
    await frame.getByRole('button', { name: /^[A-G]#?$/ }).first().waitFor({ timeout: 15000 })
    await frame.getByRole('button', { name: /^[A-G]#?$/ }).first().click()
    await frame.getByRole('button', { name: /Check my answer/ }).click()
    await win.getByText(/The tool scored this|Passed|Not yet/).first().waitFor({ timeout: 10000 })
  })
  await step('Extend: "Add a tool" previews a written tool and adds it to the pack', async () => {
    await go(`#/studio/${studioPack}`)
    await win.getByRole('heading', { name: 'Add a tool' }).waitFor({ timeout: 8000 })
    await win.getByRole('heading', { name: 'Add a tool' }).scrollIntoViewIfNeeded()
    await win.getByRole('button', { name: 'Clock-reading drill' }).click()
    await btn('Write the tool')
    await win.getByRole('button', { name: 'Add to pack' }).waitFor({ timeout: 60000 })
    await shot('extend-tool-preview')
    await btn('Add to pack'); await win.waitForTimeout(1500)
    const c = await study(async (id) => (await window.study.getPack(id)).customInstruments.length, studioPack)
    if (c < 2) throw new Error('the tool was not added: ' + c)
  })
  await step('trust panel: view the source, report a problem (amend) and revert', async () => {
    await go(`#/pack/${studioPack}/practise/${await toolItemOf(studioPack)}`)
    await win.getByRole('button', { name: /AI-built tool/ }).first().click({ timeout: 15000 })
    await win.waitForTimeout(500); await shot('trust-panel')
    await btn(/View source/); await win.waitForTimeout(300); await shot('trust-panel-source')
    await btn('Hide source')
    await win.getByLabel('What went wrong').fill('The buttons are too small to tap')
    await btn('Ask for a new version')
    await win.getByRole('button', { name: /Revert to previous version/ }).waitFor({ timeout: 60000 })
    await shot('trust-panel-amended')
    await btn(/Revert to previous version/); await win.waitForTimeout(800)
    await win.keyboard.press('Escape')
  })

  // ═════════════════════ pack editor, export, import ═════════════════════
  let copyId = ''
  await step('pack editor: draw-to-author a canvas item, test it and save', async () => {
    copyId = await study(async () => (await window.study.duplicatePack('kolam-first-patterns', 'Kolam smoke copy')).manifest.id)
    await reload()
    await go(`#/pack/${copyId}/edit/items/dl-zigzag`); await win.waitForTimeout(1200)
    await win.getByRole('radio', { name: 'Draw the reference' }).click(); await win.waitForTimeout(400)
    await win.locator('.in-cv-ed-board').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await btn(/Clear everything/)
    await stroke([[0, 0], [0, 3], [3, 3]], { sel: '.in-cv-ed-board .in-cv-svg' })
    await stroke([[0, 0], [3, 0]], { sel: '.in-cv-ed-board .in-cv-svg' })
    await btn(/Test this pattern/); await win.waitForTimeout(400)
    await shot('editor-draw-reference')
    await win.getByRole('button', { name: /^Save item$/ }).click({ timeout: 8000 })
    await expectText('Item saved', 8000)
    const ref = await study(async (id) => (await window.study.getPack(id)).items.find((i) => i.id === 'dl-zigzag').config.reference.length, copyId)
    if (ref !== 2) throw new Error('the drawn reference was not saved: ' + ref)
  })
  await step('pack editor: an item that fails its own self-test asks before saving ("Save anyway")', async () => {
    await study(async (id) => {
      const p = await window.study.getPack(id)
      const it = p.items.find((i) => i.id === 'dl-star-complete')
      await window.study.saveItem(id, { ...it, config: { ...it.config, given: it.config.reference } }) // the given part alone already passes
    }, copyId)
    await reload()
    await go(`#/pack/${copyId}/edit/items/dl-star-complete`); await win.waitForTimeout(1200)
    await win.getByLabel(/^Title/).first().fill('Add the second diagonal (edited)')
    await win.getByRole('button', { name: /^Save item$/ }).click()
    await expectText('does not pass its own check', 8000)
    await shot('editor-save-anyway')
    await btn(/Go back and fix it/); await win.waitForTimeout(300)
    await win.getByRole('button', { name: /^Save item$/ }).click()
    await expectText('does not pass its own check', 8000)
    await btn(/Save anyway/)
    await expectText('Item saved', 8000)
  })
  await step('export a pack and import it back (the import asks first for packs with tools)', async () => {
    const out = path.join(tmp, 'smoke-export.studypack.json')
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, out)
    await study(async (id) => window.study.exportPack(id), smokePack)
    const text1 = fs.readFileSync(out, 'utf8')
    if (!text1.includes('custom:tapper')) throw new Error('export lacks the custom tool')
    if (/"progress"|"notesMd"|iVBOR/.test(text1)) throw new Error('export holds private data')
    await app.evaluate(({ dialog }) => { globalThis.__box = []; dialog.showMessageBox = async (...a) => { globalThis.__box.push(a[a.length - 1]); return { response: 1 } } }) // Cancel first
    await go('#/'); await win.waitForTimeout(800)
    const before = await study(async () => (await window.study.listPacks()).length)
    await btn(/^Import/); await win.waitForTimeout(1200)
    const box = await app.evaluate(() => globalThis.__box)
    if (!box.length || !/custom tool/.test(box[0].message) || !/sandbox/.test(box[0].detail)) throw new Error('no import warning: ' + JSON.stringify(box))
    if ((await study(async () => (await window.study.listPacks()).length)) !== before) throw new Error('Cancel still imported the pack')
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }) })
    await btn(/^Import/); await win.waitForTimeout(1500)
    const after = await study(async () => (await window.study.listPacks()).length)
    if (after !== before + 1) throw new Error(`the pack was not imported (${before} -> ${after})`)
  })

  // ═════════════════════ every pack has its own tabs ═════════════════════
  const barTabs = () => win.evaluate(() => [...document.querySelectorAll('[aria-label="Pack sections"] [role=tab]')].map((t) => t.textContent.trim()))
  await step('tabs: each built-in pack shows its own tab bar; a missing tab lands on the overview without a back trap', async () => {
    const want = { 'bread-basics': 'Overview,Learn,Practise,Review,Reference,Notes', 'kolam-first-patterns': 'Overview,Learn,Practise,Review,Reference,Notes', 'python-first-steps': 'Overview,Learn,Practise,Review,Reference,Notes', 'sql-server': 'Overview,Learn,Practise,Review,Reference,Notes,Sandbox', 'ai-devtools-support': 'Overview,Learn,Practise,Review,Interview,Reference,Notes' }
    for (const [id, tabs] of Object.entries(want)) { await go('#/'); await go(`#/pack/${id}`); const got = (await barTabs()).join(','); if (got !== tabs) throw new Error(`${id}: ${got}`) }
    await go('#/pack/bread-basics'); await go('#/pack/bread-basics/interview')
    if (!/#\/pack\/bread-basics\/?$/.test(await win.evaluate(() => location.hash))) throw new Error('Interview on a pack without it did not land on the overview')
    await win.goBack(); await win.waitForTimeout(500)
    if (/interview/.test(await win.evaluate(() => location.hash))) throw new Error('Back is trapped on the missing tab')
  })
  let tabsPack = ''
  await step('tabs: Studio outline tabs (rename, move, add and remove a page), generate, the pack has its own tabs and the page shows its text', async () => {
    await go('#/studio')
    await win.getByPlaceholder(/Supporting AI and developer tools/).fill('Bread [fake:tabs]')
    await btn(/Draft outline/)
    const sec = win.locator('section[aria-label="Tabs"]'); await sec.waitFor({ timeout: 30000 })
    await sec.getByLabel('Name of Learn').fill('Technique')
    await sec.getByRole('button', { name: 'Move up' }).nth(1).click()
    await sec.getByRole('button', { name: 'Add a page' }).click()
    await sec.getByLabel('Page 4 name').fill('Timeline'); await sec.getByLabel('What page 4 holds').fill('Proofing times')
    await sec.getByRole('button', { name: 'Remove Timeline' }).click()
    await sec.getByRole('button', { name: 'Add reference' }).click(); await sec.getByRole('button', { name: 'Remove Reference' }).click()
    await sec.scrollIntoViewIfNeeded(); await shot('studio-outline-tabs')
    await btn(/Write the pack/)
    await expectText('Open the pack', 90000); await expectText('Recipes')
    await btn(/Open the pack/); await win.waitForTimeout(1000)
    tabsPack = (await win.evaluate(() => location.hash)).split('/')[2]
    const got = (await barTabs()).join(',')
    if (got !== 'Overview,Practise,Technique,Review,Recipes,Notes') throw new Error('tab bar: ' + got)
    await win.getByRole('tab', { name: 'Recipes' }).click(); await expectText('Mix the flour and water')
    await go(`#/pack/${tabsPack}/interview`)
    if (/interview/.test(await win.evaluate(() => location.hash))) throw new Error('Interview opened on a pack without it')
  })
  await step('tabs: the pack editor renames, hides, adds a page, asks before leaving unsaved, saves and the bar follows; Interview can be switched on', async () => {
    const seen = []; const onDialog = (d) => seen.push(d.message()); win.on('dialog', onDialog)
    const label = (name) => win.locator('label', { has: win.getByRole('checkbox', { name }) })
    await go(`#/pack/${tabsPack}/edit/tabs`); await win.getByRole('button', { name: 'Add a page' }).waitFor({ timeout: 8000 })
    await win.getByLabel('Name of Review').fill('Revise')
    await label('Show Notes').click()
    await win.getByRole('button', { name: 'Add a page' }).click()
    await win.getByLabel('Name of New page').fill('Starter'); await win.getByLabel('Starter in Markdown').fill('## Starter\n\nFlour, water, salt, time.')
    await win.getByRole('tab', { name: 'Overview' }).click(); await win.waitForTimeout(600)
    if (!seen.some((m) => /unsaved/i.test(m))) throw new Error('leaving with unsaved tab changes did not ask first: ' + JSON.stringify(seen))
    await go(`#/pack/${tabsPack}/edit/tabs`)
    await win.getByLabel('Name of Review').fill('Revise'); await label('Show Notes').click(); await label('Show Interview').click()
    await win.getByRole('button', { name: 'Add a page' }).click(); await win.getByLabel('Name of New page').fill('Starter'); await win.getByLabel('Starter in Markdown').fill('## Starter\n\nFlour, water, salt, time.')
    await win.getByRole('button', { name: 'Save tabs' }).click(); await expectText('Tabs saved', 8000)
    const got = (await barTabs()).filter((t) => t !== 'Edit').join(',')
    if (got !== 'Overview,Practise,Technique,Revise,Recipes,Interview,Starter') throw new Error('tab bar after save: ' + got)
    await win.getByRole('tab', { name: 'Starter' }).click(); await expectText('Flour, water, salt, time.')
    await go(`#/pack/${tabsPack}/notes`)
    if (/notes/.test(await win.evaluate(() => location.hash))) throw new Error('hidden Notes still opens')
    win.off('dialog', onDialog)
  })

  // ═════════════════════ the AI pack: a mock interview to the report ═════════════════════
  await step('mock interview on the AI pack runs to the report', async () => {
    await go('#/pack/ai-devtools-support/interview'); await win.waitForTimeout(800)
    await shot('interview-setup')
    await btn(/Start/)
    for (let q = 0; q < 12; q++) {
      const ta = win.locator('textarea').first()
      if (!(await ta.count())) break
      await ta.fill('I would reproduce it, collect logs, compare with a known good setup and report the cause with evidence.')
      await win.getByRole('button', { name: /Submit/ }).first().click()
      await win.waitForTimeout(900)
      if (q === 0) await shot('interview-feedback')
      await win.keyboard.press('Enter'); await win.waitForTimeout(600)
      if (await win.getByText(/Drill these items|Run again with the same settings/).count()) break
    }
    await expectText(/Drill these items|Run again with the same settings/, 15000)
  })

  // ═════════════════════ review, SQL, settings ═════════════════════
  await step('start a spaced review', async () => {
    await go('#/pack/ai-devtools-support/review'); await win.waitForTimeout(800)
    await btn(/Start review|Learn \d+ new items/)
    await win.locator('.ir-prompt, .rv-card, .pr-session, [class*="review"]').first().waitFor({ timeout: 8000 })
  })
  await step('SQL pack sandbox runs a query on PGlite and an SQL item is graded', async () => {
    await go('#/pack/sql-server/sandbox'); await win.waitForTimeout(1500)
    const ed = win.locator('.cm-content').first()
    await ed.click(); await win.keyboard.press('Control+A'); await win.keyboard.type('SELECT COUNT(*) AS n FROM Customers'); await win.keyboard.press('Control+Enter')
    await win.waitForSelector('table, .rg-table, [role="grid"]', { timeout: 20000 })
    const r = await study(async () => { const pack = await window.study.getPack('sql-server'); const it = pack.items.find((i) => i.type === 'sql'); return (await window.study.answer('sql-server', it.id, { type: 'sql', sql: it.solution.pglite })).pass })
    if (!r) throw new Error('the SQL solution did not pass')
  })
  await step('settings screen and command palette', async () => {
    await go('#/settings'); await expectText('Appearance'); await shot('settings')
    await win.keyboard.press('Control+K'); await win.waitForTimeout(500); await shot('command-palette'); await win.keyboard.press('Escape')
  })

  // ═════════════════════ performance ═════════════════════
  await step('performance: the largest pack, the 206-item Practise board and canvas drawing', async () => {
    let t = Date.now()
    await go('#/pack/ai-devtools-support'); await expectText('Overview'); await win.waitForTimeout(100)
    perf.openLargestPackMs = Date.now() - t
    t = Date.now()
    await go('#/pack/ai-devtools-support/practise'); await win.locator('.pr-list-pane').first().waitFor({ timeout: 10000 })
    await win.waitForFunction(() => document.querySelectorAll('.pr-list-pane li, .pr-list-pane [role="listitem"], .pr-list-pane button, .pr-list-pane a').length > 5)
    perf.practiseBoardMs = Date.now() - t
    perf.practiseBoardDomNodes = await win.evaluate(() => document.querySelectorAll('*').length)
    perf.practiseBoardScroll20FramesMs = Math.round(await win.evaluate(async () => { const el = document.querySelector('.pr-list-pane'); const s = performance.now(); for (let i = 0; i < 20; i++) { el.scrollTop += 400; await new Promise((r) => requestAnimationFrame(r)) } return performance.now() - s }))
    await go('#/pack/kolam-first-patterns/practise/lp-ring-3x3'); await win.locator('.in-cv-board .in-cv-svg').waitFor({ timeout: 8000 })
    const P = []
    for (const q of ring(1, 1, 1.4, 1.4, 360)) P.push(await at(q))
    // what the page itself did while a 361-point stroke was drawn: long tasks and frame gaps (Playwright's own round trip per move is not the app)
    await win.evaluate(() => {
      window.__perf = { long: [], gaps: [], last: performance.now(), on: true }
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] }) } catch {}
      const tick = (now) => { if (!window.__perf.on) return; window.__perf.gaps.push(now - window.__perf.last); window.__perf.last = now; requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
    })
    t = Date.now()
    await win.mouse.move(P[0][0], P[0][1]); await win.mouse.down()
    for (const p of P) await win.mouse.move(p[0], p[1])
    await win.mouse.up()
    perf.canvas361PointsWallMs = Date.now() - t
    const f = await win.evaluate(() => { window.__perf.on = false; const g = [...window.__perf.gaps].sort((a, b) => a - b); return { frames: g.length, p50: Math.round(g[Math.floor(g.length * 0.5)]), p95: Math.round(g[Math.floor(g.length * 0.95)]), max: Math.round(g[g.length - 1]), longTasks: window.__perf.long.length, longestTask: Math.max(0, ...window.__perf.long) } })
    perf.canvasDraw = f
    return JSON.stringify(perf)
  })

  // ═════════════════════ nothing left the app, window close guard ═════════════════════
  await step('no network request left the app', async () => {
    const blocked = await app.evaluate(() => globalThis.__blocked)
    if (blocked.length) throw new Error('requests attempted: ' + blocked.slice(0, 5).join(', '))
  })
  await step('window close with a live interview asks first and stays open on "Keep working"', async () => {
    await go('#/pack/ai-devtools-support/interview')
    await btn(/Start/)
    await win.locator('textarea').first().waitFor({ timeout: 8000 }); await win.locator('textarea').first().click()
    const asked = await app.evaluate(({ dialog, BrowserWindow }) => new Promise((resolve) => {
      let k = 0
      dialog.showMessageBoxSync = () => { k++; return 1 }
      BrowserWindow.getAllWindows()[0].close()
      setTimeout(() => resolve({ asked: k, open: BrowserWindow.getAllWindows().length }), 1500)
    }))
    if (asked.asked < 1 || asked.open !== 1) throw new Error('expected a prompt and the window to stay open: ' + JSON.stringify(asked))
    await go('#/pack/ai-devtools-support/review')
  })
  await step('window close with a live interview closes the app on "Close anyway"', async () => {
    await go('#/pack/ai-devtools-support/interview')
    await btn(/Start/)
    await win.locator('textarea').first().waitFor({ timeout: 8000 }); await win.locator('textarea').first().click()
    const closed = new Promise((r) => app.process().once('exit', () => r(true)))
    await app.evaluate(({ dialog, BrowserWindow }) => { dialog.showMessageBoxSync = () => 0; BrowserWindow.getAllWindows()[0].close() })
    const ended = await Promise.race([closed, new Promise((r) => setTimeout(() => r(false), 8000))])
    if (!ended) throw new Error('the app did not exit after confirming')
  })

  console.log(results.map((r) => r.join(' ')).join('\n'))
  console.log('\nPERF ' + JSON.stringify(perf))
  const real = [...new Set(errors)].filter((e) => !/Refused to (connect|load)|boom: the tool crashes|violates the (following )?Content Security Policy|Failed to load resource: net::ERR_FAILED|Permissions policy violation: Geolocation|Blocked opening 'http:\/\/127\.0\.0\.1:9\/'/.test(e))
  if (real.length) console.log('\nRENDERER ERRORS:\n' + real.slice(0, 15).join('\n'))
  await app.close().catch(() => {})
  fs.rmSync(tmp, { recursive: true, force: true })
  process.exit(results.some((r) => r[0] === 'FAIL') || real.length ? 1 : 0)
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2) })
