// Short smoke test of the code instrument in the REAL Electron app (file: origin, the app's real Content-Security-Policy):
// Python (Pyodide, offline) and JavaScript run, are graded by the main process, an infinite loop is killed.
//   npm i --no-save playwright-core ; npx electron-vite build
//   xvfb-run -a node scripts/smoke-code-electron.cjs [shots-dir]
const { _electron } = require('playwright-core')
const os = require('os'), path = require('path'), fs = require('fs')
const SHOTS = process.argv[2] || path.join(os.tmpdir(), 'payirchi-code-electron')
fs.mkdirSync(SHOTS, { recursive: true })
const root = path.resolve(__dirname, '..')
const results = []

;(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'payirchi-code-smoke-'))
  const app = await _electron.launch({ args: ['.', '--no-sandbox', '--disable-gpu'], cwd: root, env: { ...process.env, SSG_USERDATA: tmp, STUDY_FAKE_LLM: '1' }, timeout: 60000 })
  const win = await app.firstWindow()
  const errors = []
  win.on('dialog', (d) => { d.accept().catch(() => {}) })
  win.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await win.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
  await win.waitForTimeout(1500)
  let n = 0
  const shot = (name) => win.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) })
  const go = async (hash) => { await win.evaluate((h) => { location.hash = h }, hash); await win.waitForTimeout(600) }
  const body = () => win.evaluate(() => document.body.innerText)
  const expectText = async (re, timeout = 20000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < timeout) { if (re.test(await body())) return Date.now() - t0; await win.waitForTimeout(150) }
    throw new Error(`text ${re} not found; page: ${(await body()).slice(0, 500).replace(/\n/g, ' | ')}`)
  }
  const setCode = async (text) => { await win.locator('.cm-content').first().click(); await win.keyboard.press('Control+A'); await win.keyboard.insertText(text) }
  const step = async (name, fn) => {
    const t0 = Date.now()
    try { const extra = await fn(); results.push(['PASS', name, `${Date.now() - t0} ms`, extra || '']); await shot(name.replace(/\W+/g, '-').toLowerCase().slice(0, 40)).catch(() => {}) }
    catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); await shot('FAIL-' + name.replace(/\W+/g, '-').toLowerCase().slice(0, 40)).catch(() => {}) }
  }

  await step('built-in pack "Python: first steps" is in the library', async () => {
    await win.getByRole('button', { name: 'Skip' }).click({ timeout: 5000 }).catch(() => {})
    await expectText(/Python: first steps/, 10000)
  })
  await step('Python runs offline under the real CSP and is graded by the main process', async () => {
    await go('#/pack/python-first-steps/practise/code-average')
    await win.locator('.cm-content').first().waitFor({ timeout: 15000 })
    await setCode('def average(a, b):\n    return (a + b) / 2\n')
    const t0 = Date.now()
    await win.getByRole('button', { name: /^Run/ }).click()
    await expectText(/All 3 visible tests pass/, 90000)
    const firstRun = Date.now() - t0
    await win.getByRole('button', { name: /^Submit/ }).click()
    await expectText(/Passed/, 20000)
    await expectText(/4 of 4 tests pass/, 5000)
    const st = await win.evaluate(() => window.study.getProgress('python-first-steps'))
    if (!st.items['code-average']) throw new Error('progress not recorded')
    return `first run (cold start included): ${firstRun} ms`
  })
  await step('Python: a wrong answer is graded Not yet; an infinite loop is killed and Python recovers', async () => {
    await go('#/pack/python-first-steps/practise/code-is-even')
    await win.locator('.cm-content').first().waitFor({ timeout: 15000 })
    await setCode('def is_even(n):\n    while True:\n        pass\n')
    await win.getByRole('button', { name: /^Run/ }).click()
    await expectText(/Time limit exceeded/, 40000)
    await setCode('def is_even(n):\n    return n % 2 == 1\n')
    await win.getByRole('button', { name: /^Submit/ }).click()
    await expectText(/Not yet/, 60000)
  })
  let pack
  await step('JavaScript runs in a worker under the real CSP; fetch is blocked; a loop is killed', async () => {
    pack = await win.evaluate(async () => {
      const s = await window.study.createEmptyPack('Smoke code', 'skill')
      await window.study.saveItem(s.manifest.id, { id: 'smoke-js', moduleId: s.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Smoke JS', type: 'instrument', instrument: 'code', promptMd: 'Double it.', config: { language: 'javascript', entry: 'double', starter: 'function double(x) {}\n', solution: 'function double(x) { return x * 2 }\n', tests: [{ name: 'two', args: [2], expected: 4 }, { name: 'zero', args: [0], expected: 0, hidden: true }] } })
      return s.manifest.id
    })
    await win.reload(); await win.waitForTimeout(1500)
    await go(`#/pack/${pack}/practise/smoke-js`)
    await win.locator('.cm-content').first().waitFor({ timeout: 15000 })
    await setCode('function double(x) { fetch("https://example.com"); return x * 2 }\n')
    await win.getByRole('button', { name: /^Run/ }).click()
    await expectText(/fetch is not available/, 15000)
    await setCode('function double(x) { while (true) {} }\n')
    await win.getByRole('button', { name: /^Run/ }).click()
    await expectText(/Time limit exceeded/, 20000)
    await setCode('function double(x) { console.log("hi"); return x * 2 }\n')
    await win.getByRole('button', { name: /^Submit/ }).click()
    await expectText(/Passed/, 15000)
  })
  await step('a lesson embed runs Python in the real app', async () => {
    await go('#/pack/python-first-steps/learn/numbers-and-operators')
    await win.getByRole('button', { name: /^Run/ }).first().waitFor({ timeout: 15000 })
    await win.getByRole('button', { name: /^Run/ }).first().click()
    await expectText(/5\.666666666666667/, 60000)
  })
  await step('no Content-Security-Policy violations were logged', async () => {
    const csp = errors.filter((e) => /Content Security Policy|CSP|Refused to/i.test(e))
    if (csp.length) throw new Error(csp.slice(0, 3).join(' || '))
  })
  await app.close()
  console.log(results.map((r) => r.join('  ')).join('\n'))
  if (errors.length) console.log('other console errors:', errors.slice(0, 5))
  const failed = results.filter((r) => r[0] === 'FAIL').length
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED')
  process.exit(failed ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
