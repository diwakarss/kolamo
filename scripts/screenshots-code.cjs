// Screenshots of the code instrument in the web preview (real workers and Pyodide).
//   npm i --no-save playwright-core ; npm run build:web && python3 -m http.server 5223 --directory out/web &
//   node scripts/screenshots-code.cjs <out-dir> [filter] [--themes=light,dark] [--sizes=1440x900,1100x700]
const { chromium } = require('playwright-core')
const fs = require('fs'), path = require('path')
const OUT = process.argv[2] || '/tmp/payirchi-code-shots'
const FILTER = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : ''
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d
const SIZES = arg('sizes', '1440x900,1100x700').split(',').map((s) => s.split('x').map(Number))
const THEMES = arg('themes', 'light,dark').split(',')
const BASE = process.env.BASE || 'http://127.0.0.1:5223/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
fs.mkdirSync(OUT, { recursive: true })
const P = '#/pack/code-lab'
const wait = (p, ms = 400) => p.waitForTimeout(ms)
const setCode = async (p, text) => { await p.locator('.cm-content').first().click(); await p.keyboard.press('Control+A'); await p.keyboard.insertText(text) }
const text = (p, re, t = 60000) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: t })
const btn = (p, re) => p.getByRole('button', { name: re }).first()
const scrollTests = (p) => p.evaluate(() => document.querySelector('.in-code-panel')?.scrollIntoView({ block: 'start' }))
const COLLATZ = 'function clamp(n, low, high) {\n  return Math.min(high, Math.max(low, n))\n}\n'
const copyEdit = async (p, itemId, then) => {
  const s = await p.evaluate(() => window.study.duplicatePack('code-lab', 'Code lab copy'))
  await p.evaluate(({ id, itemId }) => { location.hash = `#/pack/${id}/edit/items/${itemId}` }, { id: s.manifest.id, itemId })
  await wait(p, 1200)
  if (then) await then()
}

const states = [
  ['runner-js-start', `${P}/practise/js-clamp`, async () => {}],
  ['runner-js-failing', `${P}/practise/js-clamp`, async (p) => { await setCode(p, 'function clamp(n, low, high) {\n  console.log("clamping", n)\n  return n\n}\n'); await btn(p, /^Run/).click(); await text(p, /1 of 3 visible tests pass/); await btn(p, /Hint/).click(); await wait(p, 600); await scrollTests(p); await wait(p, 300) }],
  ['runner-js-passing', `${P}/practise/js-clamp`, async (p) => { await setCode(p, COLLATZ); await btn(p, /^Run/).click(); await text(p, /All 3 visible tests pass/); await scrollTests(p) }],
  ['runner-js-syntax-error', `${P}/practise/js-clamp`, async (p) => { await setCode(p, 'function clamp(n, low, high) {\n  return (n\n}\n'); await btn(p, /^Run/).click(); await text(p, /SyntaxError/); await scrollTests(p) }],
  ['result-js-pass', `${P}/practise/js-clamp`, async (p) => { await setCode(p, COLLATZ); await btn(p, /^Submit/).click(); await text(p, /4 of 4 tests pass/); await wait(p, 600); await p.evaluate(() => document.querySelector('.in-result')?.scrollIntoView({ block: 'start' })); await wait(p, 300) }],
  ['result-js-fail', `${P}/practise/js-clamp`, async (p) => { await setCode(p, 'function clamp(n, low, high) {\n  return Math.max(low, n)\n}\n'); await btn(p, /^Submit/).click(); await text(p, /First failing test/); await wait(p, 600); await p.evaluate(() => document.querySelector('.in-result')?.scrollIntoView({ block: 'start' })); await wait(p, 300) }],
  ['result-compare-open', `${P}/practise/js-clamp`, async (p) => { await setCode(p, 'function clamp(n, low, high) {\n  return Math.max(low, n)\n}\n'); await btn(p, /^Submit/).click(); await text(p, /First failing test/); await p.getByText('Compare with the solution').click(); await wait(p, 400); await p.evaluate(() => document.querySelector('.in-result')?.scrollIntoView({ block: 'start' })); await wait(p, 300) }],
  ['runner-python-loading', `${P}/practise/py-vowels`, async (p) => { await wait(p, 100) }],
  ['runner-python-passing', `${P}/practise/py-vowels`, async (p) => { await setCode(p, 'def count_vowels(text):\n    print("checking", text)\n    return sum(1 for ch in text.lower() if ch in "aeiou")\n'); await btn(p, /^Run/).click(); await text(p, /All 3 visible tests pass/); await scrollTests(p) }],
  ['runner-python-timeout', `${P}/practise/py-vowels`, async (p) => { await setCode(p, 'def count_vowels(text):\n    while True:\n        pass\n'); await btn(p, /^Run/).click(); await text(p, /Time limit exceeded/, 60000); await wait(p, 500); await scrollTests(p) }],
  ['runner-python-program', `${P}/practise/py-greeting`, async (p) => { await setCode(p, 'name = input()\nprint(f"Hello, {name}!")\n'); await btn(p, /^Run/).click(); await text(p, /All 1 visible test passes/); await scrollTests(p) }],
  ['reset-confirm', `${P}/practise/js-clamp`, async (p) => { await setCode(p, '// something else\n'); await btn(p, /^Reset/).click(); await wait(p, 400) }],
  ['lesson-embed', `${P}/learn/running-code`, async (p) => { await p.waitForFunction(() => document.querySelectorAll('.cm-content').length >= 2); await wait(p, 500); await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^Run(\s|$)/.test(b.innerText.trim()))[1].click()); await wait(p, 1200); await p.evaluate(() => document.querySelectorAll('.in-embed')[0]?.scrollIntoView({ block: 'start' })); await wait(p, 300) }],
  ['editor-form', '#/', async (p) => { await copyEdit(p, 'py-vowels') }],
  ['editor-form-verified', '#/', async (p) => { await copyEdit(p, 'js-clamp', async () => { await btn(p, /Run solution against tests/).click(); await text(p, /passes all/); await wait(p, 300) }) }],
  ['editor-form-failing', '#/', async (p) => { await copyEdit(p, 'js-clamp', async () => { const ed = p.locator('.in-code-ed .cm-content').nth(1); await ed.click(); await p.keyboard.press('Control+A'); await p.keyboard.insertText('function clamp(n, low, high) {\n  return n\n}\n'); await btn(p, /Run solution against tests/).click(); await text(p, /problems?:/); await wait(p, 300) }) }],
  ['practise-list', `${P}/practise`, async () => {}]
]

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  for (const [W, H] of SIZES) for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme })
    await ctx.addInitScript((t) => { try { localStorage.setItem('ssg.theme', t) } catch { /* */ } }, theme)
    for (const [name, hash, fn] of states) {
      if (FILTER && !name.includes(FILTER)) continue
      const page = await ctx.newPage()
      try {
        await page.goto(BASE + (name.startsWith('editor') ? '#/' : hash))
        await page.waitForTimeout(700)
        if (!name.startsWith('editor')) await (name === 'practise-list' ? page.locator('.pr-list-pane') : page.locator('.cm-content').first()).waitFor({ timeout: 15000 })
        await fn(page)
        await page.waitForTimeout(400)
        const f = path.join(OUT, `${name}-${theme}-${W}x${H}.png`)
        await page.screenshot({ path: f })
        console.log('ok  ', path.basename(f))
      } catch (e) { console.log('FAIL', name, theme, `${W}x${H}`, String(e.message).split('\n')[0].slice(0, 160)) }
      await page.close()
    }
    await ctx.close()
  }
  await browser.close()
})()
