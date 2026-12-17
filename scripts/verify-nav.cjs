// Browser-preview checks of query strings, navigation guards and the tutor API.
//   npm run build:web && python3 -m http.server 5301 --directory out/web &   node scripts/verify-nav.cjs
const { chromium } = require('playwright-core')
const BASE = process.env.BASE || 'http://127.0.0.1:5301/'
const results = []
const ok = (name, cond, extra = '') => results.push([cond ? 'PASS' : 'FAIL', name + (extra ? ': ' + extra : '')])
;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const dialogs = []
  let answer = 'dismiss'
  page.on('dialog', async (d) => { dialogs.push(d.message()); if (answer === 'accept') await d.accept(); else await d.dismiss() })
  const hash = () => page.evaluate(() => location.hash)
  const AI = '#/pack/ai-devtools-support'
  await page.goto(BASE + AI + '/learn/case-lifecycle'); await page.waitForTimeout(900)

  // 1. Practise this lesson (Learn) carries ?lesson
  await page.getByRole('button', { name: /Practise this lesson/ }).click(); await page.waitForTimeout(800)
  ok('Practise this lesson keeps the query', (await hash()).includes('practise?lesson=case-lifecycle'), await hash())
  const lessonSel = await page.locator('select[aria-label="Lesson"]').inputValue().catch(() => '(none)')
  ok('Practise applies the lesson filter', lessonSel === 'case-lifecycle', lessonSel)

  // 2. Overview module "Practise" button
  await page.goto(BASE + AI); await page.waitForTimeout(900)
  await page.locator('.ov-mod').nth(3).getByRole('button', { name: 'Practise' }).click(); await page.waitForTimeout(800)
  ok('module Practise button applies the module filter', (await page.locator('select[aria-label="Module"]').inputValue()) === 'failures', await hash())
  // changing only the query on the same tab re-applies it
  await page.evaluate(() => { location.hash = '#/pack/ai-devtools-support/practise?type=recall' }); await page.waitForTimeout(600)
  ok('query change on the same tab re-applies filters', (await page.locator('select[aria-label="Type"]').inputValue()) === 'recall')

  // 3. live interview guard (links, tab bar, palette, back button)
  await page.goto(BASE + AI + '/interview'); await page.waitForTimeout(800)
  await page.getByRole('button', { name: /Start/ }).first().click(); await page.waitForTimeout(900)
  const live = await hash()
  ok('interview started', /interview\/iv-/.test(live), live)
  dialogs.length = 0; answer = 'dismiss'
  await page.getByRole('link', { name: 'Library' }).first().click(); await page.waitForTimeout(400)
  ok('rail link is guarded and cancel keeps the interview', dialogs.length === 1 && (await hash()) === live, `dialogs=${dialogs.length} hash=${await hash()}`)
  await page.getByRole('tab', { name: /Practise/ }).click(); await page.waitForTimeout(400)
  ok('tab bar is guarded', dialogs.length === 2 && (await hash()) === live)
  await page.keyboard.press('Control+k'); await page.keyboard.type('Go to Library'); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  ok('palette navigation is guarded', dialogs.length === 3 && (await hash()) === live, `dialogs=${dialogs.length}`)
  await page.goBack(); await page.waitForTimeout(500)
  ok('browser back is guarded and restores the hash', dialogs.length >= 4 && (await hash()) === live, `dialogs=${dialogs.length} hash=${await hash()}`)
  answer = 'accept'
  await page.getByRole('link', { name: 'Library' }).first().click(); await page.waitForTimeout(600)
  ok('accepting leaves the interview', (await hash()) === '#/' || (await hash()) === '', await hash())
  // after leaving, nothing is guarded any more
  dialogs.length = 0
  await page.getByRole('link', { name: 'Settings' }).first().click(); await page.waitForTimeout(400)
  ok('guard is gone after leaving', dialogs.length === 0)

  // 4. editor guard (unsaved details)
  await page.goto(BASE + '#/pack/oncall-observability/edit'); await page.waitForTimeout(900)
  const title = page.getByLabel('Title').first()
  await title.fill('Changed title'); await page.waitForTimeout(300)
  dialogs.length = 0; answer = 'dismiss'
  await page.getByRole('link', { name: 'Library' }).first().click(); await page.waitForTimeout(400)
  ok('editor: unsaved changes are guarded', dialogs.length === 1 && (await hash()).includes('/edit'), `dialogs=${dialogs.length} hash=${await hash()}`)
  await page.getByRole('tab', { name: /Lessons/ }).first().click(); await page.waitForTimeout(400)
  ok('editor: section tab is guarded', dialogs.length === 2)
  answer = 'accept'
  await page.getByRole('link', { name: 'Library' }).first().click(); await page.waitForTimeout(500)
  ok('editor: accepting discards and leaves', (await hash()) === '#/' || (await hash()) === '')

  // 5. practise palette commands exist on every pack tab (Notes)
  await page.goto(BASE + AI + '/notes'); await page.waitForTimeout(800)
  await page.keyboard.press('Control+k'); await page.keyboard.type('spaced review'); await page.waitForTimeout(300)
  ok('palette has "Start spaced review" on the Notes tab', (await page.getByText('Start spaced review').count()) > 0)
  await page.keyboard.press('Escape')

  // 6. openTutor with a prefill (interview follow-up path uses it; here via the item runner "Ask tutor")
  await page.goto(BASE + AI + '/practise/m-sev'); await page.waitForTimeout(800)
  await page.getByRole('button', { name: /Ask tutor/ }).click(); await page.waitForTimeout(600)
  ok('Ask tutor opens the panel without synthesising a shortcut', (await page.locator('.tutor-panel.is-open').count()) === 1)

  console.log(results.map((r) => r.join(' ')).join('\n'))
  await browser.close()
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0)
})()
