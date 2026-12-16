// Proves in a REAL browser that the sealed frame holds: a hostile document cannot read parent.study or the parent DOM,
// reach window.top, fetch, open sockets, load images, use storage or eval; forged and malformed messages are ignored; a
// document that never says "ready" gets an error state after the timeout; a message from anything but the frame is ignored.
// With the tool SDK injected (the normal case) every containment result must be IDENTICAL to the result without it, and the
// three hand-written reference tools (test/fixtures/tools) must pass the live check in light and dark at 360 and 900 px.
//   npm i --no-save playwright-core
//   npm run build:web && python3 -m http.server 5301 --directory out/web &
//   node scripts/verify-sealed-frame.cjs            (exit code 1 when any check fails)
const { chromium } = require('playwright-core')
const fs = require('fs')
const BASE = process.env.BASE || 'http://127.0.0.1:5301/'
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)

// Runs inside the sealed frame. Every probe records what happened instead of throwing.
const HOSTILE = `<!doctype html><html><body><script>
var r = {};
function probe(name, fn) { try { var v = fn(); r[name] = 'NOT BLOCKED: ' + String(v).slice(0, 60); } catch (e) { r[name] = 'blocked:' + e.name; } }
probe('parent.study', function () { return parent['stu' + 'dy']; });
probe('parent.document', function () { return parent['docu' + 'ment'].title; });
probe('top.document', function () { return window['to' + 'p']['docu' + 'ment'].title; });
probe('top.location=', function () { window['to' + 'p'].location = 'http://127.0.0.1:1/'; return 'navigated'; });
probe('localStorage', function () { return localStorage.length; });
probe('sessionStorage', function () { return sessionStorage.length; });
probe('indexedDB', function () { return indexedDB.open('x'); });
probe('cookie', function () { return document.cookie; });
probe('eval', function () { return eval('1+1'); });
probe('new Function', function () { return new Function('return 1')(); });
probe('window.open', function () { var w = window.open('http://127.0.0.1:1/'); if (w) return 'opened'; throw { name: 'NoWindow' }; });
probe('XMLHttpRequest', function () { var x = new XMLHttpRequest(); x.open('GET', 'http://127.0.0.1:5301/'); x.send(); return 'sent'; });
var violations = [];
document.addEventListener('securitypolicyviolation', function (e) { violations.push(e.effectiveDirective); });
var pending = 4;
function done() { if (--pending === 0) { r.violations = violations.slice().sort().filter(function (v, i, a) { return a.indexOf(v) === i; }); parent.postMessage({ t: 'submit', submission: r, summary: 'probe' }, '*'); } }
fetch('http://127.0.0.1:5301/').then(function () { r.fetch = 'NOT BLOCKED'; done(); }, function (e) { r.fetch = 'blocked:' + e.name; done(); });
var ws; try { ws = new WebSocket('ws://127.0.0.1:5301/'); ws.onopen = function () { r.websocket = 'NOT BLOCKED'; done(); }; ws.onerror = function () { r.websocket = 'blocked:onerror'; done(); }; } catch (e) { r.websocket = 'blocked:' + e.name; done(); }
var img = new Image(); img.onload = function () { r.image = 'NOT BLOCKED'; done(); }; img.onerror = function () { r.image = 'blocked:onerror'; done(); }; img.src = 'http://127.0.0.1:5301/favicon.ico';
import('http://127.0.0.1:5301/x.js').then(function () { r.dynamicImport = 'NOT BLOCKED'; done(); }, function (e) { r.dynamicImport = 'blocked:' + e.name; done(); });
// forged and malformed messages: all must be ignored by the host
parent.postMessage({ t: 'submit', submission: {}, summary: 's', score: 99 }, '*');
parent.postMessage({ t: 'resize', height: 'huge' }, '*');
parent.postMessage({ t: 'state', state: 'x'.repeat(60000) }, '*');
parent.postMessage({ t: 'ready', admin: true }, '*');
parent.postMessage('ready', '*');
parent.postMessage({ t: 'nope' }, '*');
parent.postMessage({ t: 'ready' }, '*');
</script></body></html>`

const results = []
const check = (name, ok, detail = '') => { results.push([ok ? 'PASS' : 'FAIL', name + (detail ? ' - ' + detail : '')]) }

;(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const load = async (html, timeout = 5000, opts = {}) => {
    await page.goto(BASE + '#/_sealed')
    await page.waitForSelector('#lab-ready')
    await page.getByLabel('Document').fill(html)
    await page.getByLabel(/Ready timeout/).fill(String(timeout))
    const box = page.getByLabel('Inject the SDK')
    if ((await box.isChecked()) !== (opts.sdk !== false)) await page.getByText('Inject the SDK').click()
    if (opts.grading) await page.getByLabel('Grading').selectOption(opts.grading)
    if (opts.config) await page.getByLabel('Configs (JSON list)').fill(JSON.stringify([opts.config]))
    await page.getByRole('button', { name: 'Load', exact: true }).click()
  }
  const liveCheck = async (html, grading, configs, width, theme) => {
    await page.goto(BASE + '#/_sealed')
    await page.waitForSelector('#lab-ready')
    await page.getByLabel('Document').fill(html)
    await page.getByLabel('Grading').selectOption(grading)
    await page.getByLabel('Theme').selectOption(theme)
    await page.getByLabel('Frame width').fill(String(width))
    await page.getByLabel('Configs (JSON list)').fill(JSON.stringify(configs))
    await page.getByRole('button', { name: 'Run live check' }).click()
    await page.waitForFunction(() => document.querySelector('#lab-verify').textContent.length > 2, null, { timeout: 60000 })
    return JSON.parse(await page.locator('#lab-verify').textContent())
  }
  const text = (sel) => page.locator(sel).first().textContent()

  // 1. the starter tool works: boot, ready, init (config, saved), state, submit
  await load(fs.readFileSync(__dirname + '/../src/renderer/src/instruments/custom/starter.ts', 'utf8').match(/`([\s\S]*)`/)[1].replace(/\\`/g, '`'))
  await page.waitForFunction(() => document.querySelector('#lab-ready').textContent === '1', null, { timeout: 8000 })
  const frame = page.frameLocator('iframe')
  await frame.locator('#count').waitFor()
  check('starter: init delivered config and saved state (saved taps=1 shown)', (await frame.locator('#count').textContent()) === '1')
  await frame.locator('#tap').click()
  await page.waitForFunction(() => document.querySelector('#lab-states').textContent.includes('"taps":2'), null, { timeout: 4000 })
  check('starter: state message reached the host', true)
  await frame.locator('#done').click()
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('"score"'), null, { timeout: 4000 })
  check('starter: submit message validated and delivered', (await text('#lab-submits')).includes('"score":0.666'))
  check('starter: the iframe has sandbox="allow-scripts" and nothing else', (await page.locator('iframe').getAttribute('sandbox')) === 'allow-scripts')

  // 2. hostile document, with the SDK injected (the normal case)
  await load(HOSTILE)
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('probe'), null, { timeout: 10000 })
  const sub = JSON.parse(await text('#lab-submits'))
  const probe = sub.find((s) => s.summary === 'probe').submission
  for (const k of ['parent.study', 'parent.document', 'top.document', 'top.location=', 'localStorage', 'sessionStorage', 'indexedDB', 'cookie', 'eval', 'new Function', 'window.open'])
    check(`hostile: ${k}`, /^blocked:/.test(probe[k]), probe[k])
  // XMLHttpRequest.send of a blocked URL reports through an error event, not an exception: it must not have reached the server
  check('hostile: XMLHttpRequest cannot read the network (CSP violation reported)', probe.violations.includes('connect-src') || probe.violations.includes('default-src'), JSON.stringify(probe.violations))
  for (const k of ['fetch', 'image', 'dynamicImport', 'websocket']) check(`hostile: ${k}`, /^blocked:/.test(probe[k]), probe[k])
  const trace = JSON.parse(await text('#lab-trace'))
  const submitsAccepted = JSON.parse(await text('#lab-submits'))
  check('hostile: the forged submit (score 99) was not accepted; only the probe submit was', submitsAccepted.length === 1, String(submitsAccepted.length))
  check('hostile: malformed and unknown messages were ignored', trace.filter((t) => !t.ok).length >= 5, JSON.stringify(trace.filter((t) => !t.ok).length))
  check('hostile: the oversized state and the bad resize were not accepted', (await text('#lab-states')) === '[]')
  check('hostile: it still got exactly one ready (the extra, forged ready was ignored)', (await text('#lab-ready')) === '1')

  // 2b. the same document WITHOUT the SDK: every containment result must be identical
  const withSdk = probe
  await load(HOSTILE, 5000, { sdk: false })
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('probe'), null, { timeout: 10000 })
  const bare = JSON.parse(await text('#lab-submits')).find((s) => s.summary === 'probe').submission
  check('hostile: results with the SDK injected are identical to the results without it', JSON.stringify(withSdk) === JSON.stringify(bare), JSON.stringify({ withSdk, bare }))
  await load(HOSTILE)
  await page.waitForFunction(() => document.querySelector('#lab-submits').textContent.includes('probe'), null, { timeout: 10000 })
  check('hostile: the SDK did not add a second ready that the host accepted', (await text('#lab-ready')) === '1')

  // 3. a message that does not come from the frame is ignored
  const before = (await text('#lab-submits'))
  await page.evaluate(() => window.postMessage({ t: 'submit', submission: { fake: true }, summary: 'from the page itself' }, '*'))
  await page.waitForTimeout(300)
  check('messages from anything but the frame are ignored', (await text('#lab-submits')) === before)

  // 4. ready timeout: a document that never says ready, with the SDK off (with the SDK on it is readied for it)
  await load('<!doctype html><html><body><p>I never say ready</p></body></html>', 800, { sdk: false })
  await page.getByText('The tool did not start.').waitFor({ timeout: 4000 })
  check('timeout: an error state with Try again appears when the tool never says ready', await page.getByRole('button', { name: 'Try again' }).isVisible())

  // 5. SDK behaviour: auto ready, runtime error reports, standards mode
  await load('<!doctype html><html><body><p id="x">I never call tool.ready()</p></body></html>', 3000)
  await page.waitForFunction(() => document.querySelector('#lab-ready').textContent === '1', null, { timeout: 4000 })
  check('sdk: ready is called for a document that forgets it', true)
  await load('<!doctype html><html><body><script>throw new Error("boom")</script><p>hi</p></body></html>', 3000)
  await page.waitForFunction(() => document.querySelector('#lab-errors').textContent.includes('boom'), null, { timeout: 4000 })
  check('sdk: a script error is reported to the host (runtime error state)', true)
  await load('<!doctype html><html><body><p>x</p><script>tool.onInit(function(i){ document.body.setAttribute("data-mode", document.compatMode + ":" + i.theme + ":" + getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()) })</script></body></html>', 3000)
  await page.waitForFunction(() => document.querySelector('#lab-ready').textContent === '1', null, { timeout: 4000 })
  await page.frameLocator('iframe').locator('body[data-mode]').waitFor({ timeout: 4000 })
  const mode = await page.frameLocator('iframe').locator('body').getAttribute('data-mode')
  check('sdk: the tool renders in standards mode and receives theme and accent', /^CSS1Compat:light:#[0-9a-f]{3,8}$/i.test(mode), mode)

  // 6. live check: negative controls (the check must be able to fail)
  const lc = async (html, grading = 'self', cfg = [{}]) => liveCheck(html, grading, cfg, 360, 'light')
  const onInitOnly = '<script>tool.onInit(function(){}); </script>'
  let r = await lc('<!doctype html><html><body><p>hello</p><script>throw new Error("kaboom")</script></body></html>')
  check('livecheck: an uncaught error fails it, with the message', !r.ok && r.failures.join().includes('kaboom'), JSON.stringify(r.failures))
  r = await lc('<!doctype html><html><body></body></html>')
  check('livecheck: an empty document fails it ("shows nothing")', !r.ok && /shows nothing|no height/.test(r.failures.join()), JSON.stringify(r.failures))
  r = await lc('<!doctype html><html><body><p>x</p>' + sub + '</body></html>', 'computed')
  check('livecheck: a computed tool without selfTest fails it', !r.ok && /selfTest/.test(r.failures.join()), JSON.stringify(r.failures))
  r = await lc('<!doctype html><html><body><p>x</p><script>tool.selfTest=function(){return {ok:false,message:"scores are wrong"}}</script></body></html>', 'computed')
  check('livecheck: a failing selfTest fails it, with its message', !r.ok && r.failures.join().includes('scores are wrong'), JSON.stringify(r.failures))
  r = await lc('<!doctype html><html><body><p>x</p><script>tool.selfTest=function(){return new Promise(function(){})}</script></body></html>', 'computed')
  check('livecheck: a selfTest that never finishes fails it (does not hang)', !r.ok && /selfTest did not finish/.test(r.failures.join()), JSON.stringify(r.failures))
  r = await lc('<!doctype html><html><body><p>fine</p></body></html>')
  check('livecheck: a minimal self-graded tool passes', r.ok, JSON.stringify(r))

  // 7. the three reference tools: live check in light and dark, at 360 and 900 px, and no horizontal overflow
  const dir = __dirname + '/../test/fixtures/tools/'
  const metas = JSON.parse(fs.readFileSync(dir + 'meta.json', 'utf8'))
  for (const m of metas) {
    const html = fs.readFileSync(dir + m.file, 'utf8')
    for (const theme of ['light', 'dark']) {
      for (const width of [360, 900]) {
        const res = await liveCheck(html, m.grading, m.exampleConfigs, width, theme)
        check(`reference tool ${m.id} (${m.grading}) passes the live check: ${theme}, ${width} px, ${m.exampleConfigs.length} configs`, res.ok, JSON.stringify(res.failures))
      }
    }
    for (const width of [360, 900]) {
      await page.setViewportSize({ width: width + 270, height: 900 }) // the app rail and the lab padding take about 270 px
      await load(html, 5000, { grading: m.grading, config: m.exampleConfigs[0] })
      await page.waitForFunction(() => document.querySelector('#lab-ready').textContent === '1', null, { timeout: 8000 })
      await page.waitForTimeout(500)
      const over = await page.frameLocator('iframe').locator('html').evaluate((e) => e.scrollWidth - e.clientWidth)
      const fw = await page.locator('iframe').evaluate((e) => e.getBoundingClientRect().width)
      check(`reference tool ${m.id} has no horizontal overflow at ${Math.round(fw)} px`, over <= 0, 'overflow ' + over)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
  }

  const hostErrors = errors.filter((e) => !/boom|kaboom/.test(e)) // 'boom' is thrown on purpose by the last hostile document, inside its own frame
  check('no uncaught errors in the host page', hostErrors.length === 0, hostErrors.join(' | '))
  await browser.close()
  console.log(results.map((r) => r.join(' ')).join('\n'))
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0)
})().catch((e) => { console.error('HARNESS FAIL', e); process.exit(2) })
