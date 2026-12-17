// The pictures in README.md, from the real app with a throwaway profile and made-up progress (nothing personal).
//   npx electron-vite build && node scripts/screenshots-readme.cjs
const os = require('os'), fs = require('fs'), path = require('path')
const { _electron } = require('playwright-core')
const root = path.join(__dirname, '..'), out = path.join(root, 'docs', 'screenshots')
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'payirchi-readme-'))
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const app = await _electron.launch({ args: ['.'], cwd: root, env: { ...process.env, SSG_USERDATA: prof, STUDY_FAKE_LLM: '1' }, timeout: 60000 })
  const w = await app.firstWindow()
  await w.emulateMedia({ colorScheme: 'dark' }); await w.setViewportSize({ width: 1440, height: 860 })
  await w.waitForSelector('.rail-pack')
  const skip = w.getByRole('button', { name: 'Skip' }); if (await skip.count()) await skip.first().click()
  await w.evaluate(async () => {
    const read = async (id, n) => { const p = await window.study.getPack(id); for (const l of p.lessons.slice(0, n)) await window.study.markLessonRead(id, l.id, true) }
    await read('sql-server', 21); await read('ai-devtools-support', 9); await read('kolam-first-patterns', 8); await read('python-first-steps', 4)
  })
  await w.reload(); await w.waitForSelector('.rail-pack')
  const go = async (h, ms = 1500) => { await w.evaluate((x) => { location.hash = x }, h); await w.waitForTimeout(ms) }
  const shot = async (n) => { await w.mouse.move(700, 855); await w.waitForTimeout(250); await w.screenshot({ path: path.join(out, n + '.png') }); console.log(n) }
  const Q = '#/pack/sql-server'

  await go(Q); await shot('overview')
  await go('#/pack/kolam-first-patterns/practise/dl-square-frame'); await shot('drawing')
  await go(Q + '/practise/ex-joins-03')
  await w.locator('.ir .cm-content').first().click()
  await w.keyboard.insertText('SELECT c.CustomerID, c.Name\nFROM Customers c\nLEFT JOIN Orders o ON o.CustomerID = c.CustomerID\nWHERE o.OrderID IS NULL')
  await w.keyboard.press('Escape'); await w.getByRole('button', { name: 'Check answer' }).click(); await w.waitForTimeout(3500); await shot('practise')
  await go(Q + '/learn/join-left', 2000)
  await w.locator('.lc-reader').evaluate((e) => { const d = [...e.querySelectorAll('button')].find((b) => /FULL JOIN/.test(b.textContent)); d?.scrollIntoView({ block: 'center' }); e.scrollTop += 230 }); await w.waitForTimeout(600); await shot('learn')
  await go('#/'); await shot('library')
  await w.emulateMedia({ colorScheme: 'light' }); await go(Q + '/reference'); await shot('reference-light')
  await app.close(); fs.rmSync(prof, { recursive: true, force: true })
})().catch((e) => { console.log('FAILED', e.message); process.exit(1) })
