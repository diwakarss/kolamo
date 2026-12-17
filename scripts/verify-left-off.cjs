// Real-app check that every screen comes back as it was left: across tabs, across packs and across a restart.
//   npx electron-vite build && node scripts/verify-left-off.cjs
const os = require('os'), fs = require('fs'), path = require('path')
const { _electron } = require('playwright-core')
const root = path.join(__dirname, '..')
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'payirchi-left-off-'))
let failed = 0
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ': ' + extra)) }
const launch = async () => {
  const app = await _electron.launch({ args: ['.'], cwd: root, env: { ...process.env, SSG_USERDATA: prof, STUDY_FAKE_LLM: '1' }, timeout: 60000 })
  const w = await app.firstWindow()
  w.on('pageerror', (e) => ok('no page errors', false, e.message))
  await w.waitForSelector('.rail-pack'); await w.setViewportSize({ width: 1440, height: 860 })
  const skip = w.getByRole('button', { name: 'Skip' }); if (await skip.count()) await skip.first().click()
  return { app, w }
}
;(async () => {
  let { app, w } = await launch()
  const hash = () => w.evaluate(() => location.hash)
  const go = async (h) => { await w.evaluate((x) => { location.hash = x }, h); await w.waitForTimeout(900) }
  const tab = async (n) => { await w.getByRole('tab', { name: n }).click(); await w.waitForTimeout(900) }
  const pack = async (id) => { await w.locator(`.rail-pack[href*="${id}"]`).click(); await w.waitForTimeout(900) }
  const top = (sel) => w.evaluate((s) => Math.round(document.querySelector(s)?.scrollTop ?? -1), sel)
  const near = (a, b) => Math.abs(a - b) <= 3
  const A = '#/pack/ai-devtools-support', Q = '#/pack/sql-server'

  await go(A + '/learn/sl-intake-triage')
  await w.waitForTimeout(1500)
  await w.locator('.lc-reader').hover(); await w.mouse.wheel(0, 900); await w.waitForTimeout(700)
  const y = await top('.lc-reader'); ok('the lesson scrolls', y > 300, String(y))

  await tab('Practise')
  await w.getByLabel('Filter and sort').click()
  await w.getByLabel('Type', { exact: true }).selectOption('explain')
  await w.getByLabel('Search items').fill('severity'); await w.waitForTimeout(300)
  const rows = await w.locator('.pr-row').count()
  await w.locator('.pr-row').first().click(); await w.waitForTimeout(600)
  const item = await hash()
  await w.locator('.ir textarea').first().fill('Half an answer')

  await tab('Learn')
  ok('Learn reopens the lesson', (await hash()) === A + '/learn/sl-intake-triage', await hash())
  ok('at the same line', near(await top('.lc-reader'), y), `${await top('.lc-reader')} vs ${y}`)
  await tab('Practise')
  ok('Practise reopens the item', (await hash()) === item, await hash())
  ok('with the unfinished answer', (await w.locator('.ir textarea').first().inputValue()) === 'Half an answer')
  ok('and the same filters', (await w.locator('.pr-row').count()) === rows && (await w.getByLabel('Search items').inputValue()) === 'severity')

  await pack('sql-server')
  await go(Q + '/reference'); await w.waitForTimeout(600)
  const refBox = await w.evaluate(() => { const e = [...document.querySelectorAll('.pack-body, .pack-body *')].find((x) => x.scrollHeight > x.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(x).overflowY)); e.scrollTop = 700; return e.className.split(' ')[0] })
  await w.waitForTimeout(600)
  await pack('ai-devtools-support')
  ok('the pack reopens on its last screen', (await hash()) === item, await hash())
  await pack('sql-server')
  ok('and so does the other one', (await hash()) === Q + '/reference', await hash())
  ok('at the same place', near(await top('.' + refBox), 700), String(await top('.' + refBox)))

  await go('#/pack/python-first-steps/practise')
  await w.getByRole('button', { name: /10 quick questions/ }).click(); await w.waitForTimeout(700)
  const sessionHead = await w.locator('.pr-session').innerText()
  const firstItem = await w.locator('.pr-session .ir-title').innerText()
  await w.getByRole('button', { name: /^Skip/ }).first().click(); await w.waitForTimeout(500)
  const second = await w.locator('.pr-session .ir-title').innerText()
  ok('the set moved on', second !== firstItem, sessionHead.slice(0, 80))
  await tab('Learn'); await tab('Practise')
  ok('a running set continues at the same question', (await w.locator('.pr-session .ir-title').innerText().catch(() => 'none')) === second)

  await pack('ai-devtools-support'); await tab('Learn'); await w.waitForTimeout(900)
  await app.close()

  ;({ app, w } = await launch())
  await w.waitForTimeout(800)
  ok('after a restart the Library offers the last lesson', /Intake, triage/.test(await w.locator('.resume-title').innerText()), await w.locator('.resume-title').innerText())
  await w.locator('.resume').getByRole('button', { name: 'Continue' }).click(); await w.waitForTimeout(1800)
  ok('Continue returns to it', (await hash()) === A + '/learn/sl-intake-triage', await hash())
  ok('at the same line', near(await top('.lc-reader'), y), `${await top('.lc-reader')} vs ${y}`)
  await tab('Practise')
  ok('the unfinished answer is still there', (await w.locator('.ir textarea').first().inputValue()) === 'Half an answer')
  await pack('python-first-steps')
  ok('the running set is still there', (await w.locator('.pr-session .ir-title').innerText().catch(() => 'none')) === second)
  await app.close()
  fs.rmSync(prof, { recursive: true, force: true })
  console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0)
})().catch((e) => { console.log('FAILED', e.message); process.exit(1) })
