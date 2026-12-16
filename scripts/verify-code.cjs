// Browser checks of the code instrument in the web preview (real workers and real Pyodide, offline).
//   npm i --no-save playwright-core
//   npx vite --config vite.web.config.ts --port 5212 &        (or BASE=... for another server)
//   node scripts/verify-code.cjs [shots-dir]
// Checks: a passing and a failing JS item, a passing and a failing Python item, an infinite loop is killed in each language
// and the UI recovers, syntax errors are readable, console output appears, fetch is blocked, the draft is restored.
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path'), os = require('os')

const BASE = process.env.BASE || 'http://127.0.0.1:5212/'
const SHOTS = process.argv[2] || path.join(os.tmpdir(), 'payirchi-code-verify')
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
fs.mkdirSync(SHOTS, { recursive: true })
const results = []
const url = (id) => `${BASE}#/pack/code-lab/practise/${id}`

async function openItem(page, id) {
  await page.goto('about:blank')
  await page.goto(url(id))
  await page.locator('.cm-content').first().waitFor({ timeout: 15000 })
}
async function setCode(page, text) {
  const c = page.locator('.cm-content').first()
  await c.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText(text)
}
const run = (page) => page.getByRole('button', { name: /^Run/ }).click()
const submit = (page) => page.getByRole('button', { name: /^Submit/ }).click()
const body = (page) => page.evaluate(() => document.body.innerText)
const expectText = async (page, re, timeout = 20000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    if (re.test(await body(page))) return
    await page.waitForTimeout(150)
  }
  throw new Error(`text ${re} not found; page says: ${(await body(page)).slice(0, 600).replace(/\n/g, ' | ')}`)
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const external = []
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1|http:\/\/localhost|data:|blob:|about:)/.test(r.url())) external.push(r.url()) })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let n = 0
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) })
  const step = async (name, fn) => {
    const t0 = Date.now()
    try { await fn(); results.push(['PASS', name, Date.now() - t0]); await shot(name.replace(/\W+/g, '-').toLowerCase().slice(0, 40)).catch(() => {}) }
    catch (e) { results.push(['FAIL', name, String(e.message).split('\n')[0]]); await shot('FAIL-' + name.replace(/\W+/g, '-').toLowerCase().slice(0, 40)).catch(() => {}) }
  }

  await step('JS: passing solution is graded Passed', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  return Math.min(high, Math.max(low, n))\n}\n')
    await run(page)
    await expectText(page, /All 3 visible tests pass/)
    await submit(page)
    await expectText(page, /Passed/)
    await expectText(page, /4 of 4 tests pass/)
  })
  await step('JS: failing code shows the failing test and is graded Not yet', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  return n\n}\n')
    await run(page)
    await expectText(page, /1 of 3 visible tests pass/)
    await page.getByRole('button', { name: 'Hint' }).click()
    await expectText(page, /clamp\(15, 0, 10\)/)
    await submit(page)
    await expectText(page, /Not yet/)
    await expectText(page, /First failing test/)
    await expectText(page, /Compare with the solution/)
  })
  await step('JS: console.log output appears in the console', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  console.log("seen", n, [1, 2])\n  return Math.min(high, Math.max(low, n))\n}\n')
    await run(page)
    await expectText(page, /seen 5 \[1,2\]/)
  })
  await step('JS: a syntax error shows a readable message', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  return (n\n}\n')
    await run(page)
    await expectText(page, /SyntaxError/)
  })
  await step('JS: a runtime error names the line', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  return nothing + 1\n}\n')
    await run(page)
    await expectText(page, /ReferenceError: nothing is not defined \(line 2\)/)
  })
  await step('JS: fetch and other network APIs are blocked', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  fetch("https://example.com/")\n  return n\n}\n')
    await run(page)
    await expectText(page, /fetch is not available: code exercises run offline/)
    await setCode(page, 'function clamp(n, low, high) {\n  try { new XMLHttpRequest() } catch (e) { console.log(e.message) }\n  try { globalThis.fetch("https://example.com") } catch (e) { console.log("g " + e.message) }\n  return n\n}\n')
    await run(page)
    await expectText(page, /XMLHttpRequest is not available/)
    if (external.length) throw new Error('external requests: ' + external.join(', '))
  })
  await step('JS: an infinite loop is killed and the UI recovers', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, 'function clamp(n, low, high) {\n  while (true) {}\n}\n')
    await run(page)
    await expectText(page, /Time limit exceeded/, 30000)
    await expectText(page, /0 of 3 visible tests pass/, 30000)
    await setCode(page, 'function clamp(n, low, high) {\n  return Math.min(high, Math.max(low, n))\n}\n')
    await run(page)
    await expectText(page, /All 3 visible tests pass/)
  })
  await step('Python: loading state, then a passing solution is graded Passed', async () => {
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text):\n    return sum(1 for ch in text.lower() if ch in "aeiou")\n')
    await run(page)
    await expectText(page, /All 3 visible tests pass/, 60000)
    await submit(page)
    await expectText(page, /Passed/)
    const cold = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /pyodide/.test(r.name)).map((r) => r.name.split('/').pop() + ':' + Math.round(r.duration)))
    console.log('pyodide resources (ms):', cold.join(' '))
  })
  await step('Python: failing code and a readable error', async () => {
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text):\n    return 0\n')
    await run(page)
    await expectText(page, /1 of 3 visible tests pass/, 30000)
    await submit(page)
    await expectText(page, /Not yet/)
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text):\n    return missing(text)\n')
    await run(page)
    await expectText(page, /NameError: name 'missing' is not defined \(line 2\)/)
  })
  await step('Python: a syntax error shows a readable message', async () => {
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text)\n    return 1\n')
    await run(page)
    await expectText(page, /SyntaxError: .*\(line 1\)/, 30000)
  })
  await step('Python: print output and input() appear / work', async () => {
    await openItem(page, 'py-greeting')
    await setCode(page, 'name = input()\nprint("debug", len(name))\nprint(f"Hello, {name}!")\n')
    await run(page)
    await expectText(page, /debug 4/, 30000) // printing extra text makes the output differ, so this test fails: that is correct
    await expectText(page, /0 of 1 visible test passes/)
    await setCode(page, 'name = input()\nprint(f"Hello, {name}!")\n')
    await run(page)
    await expectText(page, /All 1 visible test passes/, 30000)
  })
  await step('Python: an infinite loop is killed, Python restarts and the UI recovers', async () => {
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text):\n    while True:\n        pass\n')
    await run(page)
    await expectText(page, /Time limit exceeded/, 40000)
    await expectText(page, /0 of 3 visible tests pass/, 40000)
    await setCode(page, 'def count_vowels(text):\n    return sum(1 for ch in text.lower() if ch in "aeiou")\n')
    await run(page)
    await expectText(page, /All 3 visible tests pass/, 60000)
  })
  await step('Python: network and installs are not available', async () => {
    await openItem(page, 'py-vowels')
    await setCode(page, 'def count_vowels(text):\n    import urllib.request\n    return len(urllib.request.urlopen("https://example.com").read())\n')
    await run(page)
    await expectText(page, /Error/, 30000)
    if (external.length) throw new Error('external requests: ' + external.join(', '))
  })
  await step('draft is saved and restored after a reload', async () => {
    await openItem(page, 'js-clamp')
    await setCode(page, '// my draft\nfunction clamp(n, low, high) {\n  return n\n}\n')
    await page.waitForTimeout(900)
    // the preview keeps scratch drafts in memory, so leave the item and come back (a real app restart reads the same data from disk)
    await page.evaluate(() => { location.hash = '#/pack/code-lab/practise/py-vowels' })
    await page.waitForTimeout(800)
    await page.evaluate(() => { location.hash = '#/pack/code-lab/practise/js-clamp' })
    await page.locator('.cm-content').first().waitFor()
    await expectText(page, /Draft restored/, 8000)
    const text = await page.locator('.cm-content').first().innerText()
    if (!/my draft/.test(text)) throw new Error('draft not restored: ' + text.slice(0, 80))
  })
  await step('reset asks for confirmation and restores the starter', async () => {
    await page.getByRole('button', { name: 'Reset' }).click()
    await expectText(page, /Reset to the starter code/)
    await page.getByRole('button', { name: 'Reset', exact: true }).last().click()
    await page.waitForTimeout(300)
    const text = await page.locator('.cm-content').first().innerText()
    if (/my draft/.test(text)) throw new Error('starter not restored')
  })
  await step('lesson embed runs a live example (JS and Python)', async () => {
    await page.goto('about:blank')
    await page.goto(`${BASE}#/pack/code-lab/learn/running-code`)
    await page.getByRole('button', { name: /^Run/ }).first().waitFor({ timeout: 15000 })
    await page.waitForFunction(() => document.querySelectorAll('.cm-content').length >= 2)
    await page.waitForTimeout(500)
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^Run(\s|$)/.test(b.innerText.trim()))[1].click())
    await expectText(page, /"TEA","COFFEE","WATER"/, 15000)
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^Run(\s|$)/.test(b.innerText.trim()))[0].click())
    await expectText(page, /49/, 60000)
  })
  await browser.close()
  console.log(results.map((r) => r.join('  ')).join('\n'))
  if (errors.length) console.log('page errors:', errors.slice(0, 5))
  const failed = results.filter((r) => r[0] === 'FAIL').length
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED')
  process.exit(failed ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
