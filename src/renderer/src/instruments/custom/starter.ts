// A small, complete custom instrument that follows the sealed-frame protocol (docs/INSTRUMENTS.md). Used as the starting
// point in "Add a custom tool" and by the framework tests.
export const CUSTOM_STARTER_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  :root { --fg: #151a24; --bg: #ffffff; --accent: #4f46e5; }
  :root[data-theme="dark"] { --fg: #eceef4; --bg: #161a23; }
  body { margin: 0; padding: 16px; font: 15px/1.5 system-ui, sans-serif; color: var(--fg); background: var(--bg); }
  button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid #8884; background: transparent; color: inherit; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  .row { display: flex; gap: 8px; margin-top: 12px; }
  #count { font-size: 32px; font-weight: 700; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <div>Tap the button 5 times, then finish.</div>
  <div id="count">0</div>
  <div class="row"><button id="tap" class="primary">Tap</button><button id="done">Finish</button></div>
<script>
  var taps = 0;
  var total = 5;
  function show() { document.getElementById('count').textContent = String(taps); }
  function fit() { parent.postMessage({ t: 'resize', height: document.documentElement.scrollHeight }, '*'); }
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.t !== 'init') return;
    document.documentElement.setAttribute('data-theme', m.theme);
    if (m.accent) document.documentElement.style.setProperty('--accent', m.accent);
    if (m.config && typeof m.config.taps === 'number') total = m.config.taps;
    if (m.saved && typeof m.saved.taps === 'number') taps = m.saved.taps;
    show(); fit();
  });
  document.getElementById('tap').addEventListener('click', function () {
    taps++; show();
    parent.postMessage({ t: 'state', state: { taps: taps } }, '*');
  });
  document.getElementById('done').addEventListener('click', function () {
    var score = Math.min(1, taps / total);
    parent.postMessage({ t: 'submit', submission: { taps: taps }, score: score, summary: 'Tapped ' + taps + ' of ' + total + ' times.' }, '*');
  });
  parent.postMessage({ t: 'ready' }, '*');
</script>
</body>
</html>
`
