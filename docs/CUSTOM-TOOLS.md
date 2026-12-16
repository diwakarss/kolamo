# Custom tools: the widget SDK and the authoring guide

A **custom tool** is one small interactive HTML page that belongs to one pack. Pack Studio writes it when no built-in instrument fits ("any subject"): a fretboard note finder, a clock-reading drill, a periodic-table quiz, a stroke-order viewer, an interval metronome. You can also write one by hand in the pack editor (Details, Custom tools, New tool).

This page is the reference for the **SDK** that every tool gets, the **config contract** that lets one tool serve many practice items, how tools are **checked**, and a complete example. The framework and the sealed frame are specified in [INSTRUMENTS.md](INSTRUMENTS.md); the pack file fields are in [PACK-FORMAT.md](PACK-FORMAT.md).

## What a tool can and cannot do

It runs in `<iframe sandbox="allow-scripts">` with its own Content-Security-Policy. It **can** draw, listen to clicks and keys, run timers and animations, remember a little progress, and report a result. It **cannot** reach the internet, load anything from outside the document (no web fonts, no images by URL), read files, see the learner's notes or the rest of the app, open windows, or use `localStorage`, cookies, `eval` or `new Function`. Nothing in this page changes that: the SDK runs inside the frame and gains no capability.

## The SDK

The app injects a stylesheet and a script at the start of `<head>` of every custom document, before your code runs. It is never fetched and cannot be left out. You do not write any `postMessage` code.

```
tool.onInit(function (init) { ... })      init = { config, theme: 'light'|'dark', accent, saved }
tool.ready()                              optional: called for you after your scripts run
tool.saveState(obj)                       persist small JSON progress (max 50 KB); throws when larger
tool.submit({ submission, score, summary })   finish; see below
tool.resize()                             optional: the height follows your content automatically
tool.selfTest = function () { ... }       YOU define it (see "Checks")
tool.config, tool.saved                   the same values as in init, once it has arrived
tool.theme = { mode, accent }             current mode and accent
```

- **`tool.onInit(fn)`** is where you build the interface. `config` is the JSON the practice item gives this tool; `saved` is what the learner last saved with `tool.saveState` for this item, or `null`. Handlers registered after init has arrived are called immediately.
- **`tool.submit({ submission, score, summary })`** call it once when the learner finishes. `submission` is plain JSON of what they did (max 200 KB). `summary` is **required**: plain text saying exactly what the learner did (max 20,000 characters). `score` is a number from 0 to 1: **required** when the tool's grading is `computed`, leave it out otherwise. The SDK throws a clear error for a missing summary, a score outside 0..1, or data that is not plain JSON, so a mistake shows up while you are testing.
- **`tool.saveState(obj)`** is throttled by the app; call it whenever progress changes. It is the only way to keep state: there is no storage in the frame.
- **Errors.** Uncaught errors and unhandled promise rejections are reported to the app automatically. The learner sees "This tool hit an error" with *Start it again* and *Report a problem*.
- **Height.** A `ResizeObserver` reports the height of `<body>`; the frame follows it (between 120 and 1200 px). Do not use `100vh` for the page height.

### Grading modes

| Mode | What the tool does | Who scores |
|---|---|---|
| `computed` | Computes `score` (0..1) from the learner's input by a fixed rule and calls `tool.submit` with it. | The tool. Put the rule in a comment at the top of the script. |
| `judged` | Does not score. `tool.submit({ submission, summary })` with a clear plain-text `summary` of what the learner did (every choice, answer or arrangement, with the labels the learner saw). | The AI engine against the item's rubric, or the learner when no engine is connected. The summary is the only thing the judge sees. |
| `self` | No score; the summary says what the learner explored or made. | The learner rates themselves. Also what an explorable in a lesson uses. |

### Theme and base styles

These CSS variables are set on `:root` for light and dark and the pack's accent, and follow the app's theme switch while the tool is open:

| Variable | Use |
|---|---|
| `--bg` | page and input background |
| `--panel`, `--panel-2` | cards and buttons, a step darker |
| `--text`, `--muted` | text and secondary text (both meet AA contrast on `--bg` and `--panel`) |
| `--border` | lines |
| `--accent`, `--on-accent`, `--accent-soft` | the pack accent, text on it, a tint of it |
| `--good`, `--bad`, `--warn` | right, wrong, caution |
| `--radius`, `--font`, `--mono` | corner radius, UI font stack, code font stack |

A minimal base stylesheet (all selectors have zero specificity, so your CSS always wins) styles `button` (and `button.primary`), `input`, `select`, `textarea`, `a`, `h1`-`h3`, focus rings, and the classes `.card`, `.row`, `.stack`, `.muted`, `.good`, `.bad`, `.chip`, `.mono`, `.sr-only`. Use the variables for every colour; do not hard-code colours except inside SVG data.

## Config: one tool, many items

A pack uses a tool many times with different settings: one fretboard tool, forty items each with a different string and fret. The tool reads everything that varies from `config`, and the tool record says what the config looks like:

- `configGuide`: plain-language field list with types and an example, e.g. `Fields: "string" (number 1-6), "fret" (number 0-12). Example: {"string": 3, "fret": 5}.` It is shown to the AI when it writes practice items and to authors in the item editor.
- `exampleConfigs`: up to 5 example configs with the **same top-level keys and value types**. The live check runs the tool with each, the preview lets you try each, and every practice item's `config` is checked against them (same keys, same types; a key present in only some examples is optional; `null` in an example means "any type"). Items that do not fit are dropped when Pack Studio writes them, and shown as a warning in the editor.

Both are optional, so packs written before this exist stay valid. A tool without examples accepts any config.

## Checks

Every tool, generated or hand-written, goes through the same checks, each failure giving a precise message (to the model for its one repair attempt, or to you in the editor):

1. **Safety scan** of the document (`scanCustomInstrumentHtml`): no `fetch`, `XMLHttpRequest`, `WebSocket`, `import()`, `eval`, `new Function`, string timers, `<link>`, `<script src>`, `<iframe>`, `window.top`, `parent` other than the SDK's, no `http(s)` URLs.
2. **Size**: at most 200 KB.
3. **Contract**: it calls `tool.onInit` and `tool.submit`; a `computed` tool gives a `score` and defines `tool.selfTest`; examples have one shape.
4. **Live check** in a hidden sealed frame (the same frame, SDK and handshake a learner gets), once per example config, alternating 360 and 900 px and light and dark: `ready` within 5 s, no uncaught error, a non-zero height with some content, and, when `tool.selfTest` exists, it resolves to `{ ok: true }` within 4 s. For a `computed` tool `selfTest` is **required**: it must prove that a known-right input scores 1 and a known-wrong input scores 0. During `selfTest` the SDK turns `tool.submit` and `tool.saveState` into no-ops that still validate (and `submit` returns the message it would have sent), so the test cannot affect the learner.

The result is stored on the tool (`verified: { at, ok, notes }`) and shown in the tool's trust panel. With no app window to run the check in, the tool is saved **unverified** and says so.

## Versions

Changing a tool (Report a problem, Ask for changes, or editing the code) keeps up to **3 previous versions** (newest first, also capped at 450 KB in total) in the tool's `history`. *Revert to previous version* restores the newest one. History is part of the pack and is exported with it.

## A complete example

A 'computed' drill. The SDK supplies everything else; the file is the whole tool.

```html
<!doctype html>
<html lang="en">
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Times table drill</title>
<style>
  #q { font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; }
  #answer { width: 6em; }
  #msg { min-height: 1.5em; font-weight: 600; }
</style>
</head>
<body>
<div class="stack">
  <div id="q" aria-live="polite">? x ?</div>
  <div class="row">
    <label for="answer">Answer</label>
    <input id="answer" type="number" inputmode="numeric" autocomplete="off">
    <button class="primary" id="check">Check</button>
  </div>
  <div id="msg" role="status"></div>
</div>
<script>
  // Scoring (deterministic): 1 when the typed number equals a x b, otherwise 0.
  var a = 6, b = 7, done = false;
  function scoreOf(a, b, typed) { return Number(typed) === a * b ? 1 : 0; }

  tool.onInit(function (init) {
    a = init.config.a || a; b = init.config.b || b;
    document.getElementById('q').textContent = a + ' x ' + b;
    if (init.saved && init.saved.typed) document.getElementById('answer').value = init.saved.typed;
  });
  document.getElementById('answer').addEventListener('input', function (e) { tool.saveState({ typed: e.target.value }); });
  document.getElementById('check').addEventListener('click', function () {
    if (done) return;
    var typed = document.getElementById('answer').value, score = scoreOf(a, b, typed);
    done = true;
    document.getElementById('msg').textContent = score ? 'Correct.' : 'Not quite: ' + a + ' x ' + b + ' = ' + (a * b);
    tool.submit({ submission: { typed: typed }, score: score, summary: 'Typed ' + typed + ' for ' + a + ' x ' + b + '.' });
  });
  document.getElementById('answer').addEventListener('keydown', function (e) { if (e.key === 'Enter') document.getElementById('check').click(); });

  tool.selfTest = function () {
    return scoreOf(6, 7, '42') === 1 && scoreOf(6, 7, '41') === 0 ? { ok: true } : { ok: false, message: 'scoring is wrong' };
  };
</script>
</body>
</html>
```

Config contract for it: `configGuide`: `Fields: "a" and "b" (numbers 2-12, the two factors). Example: {"a": 6, "b": 7}.` and `exampleConfigs`: `[{"a": 6, "b": 7}, {"a": 8, "b": 9}, {"a": 12, "b": 4}]`.

Three larger reference tools live in `test/fixtures/tools/` and are shipped in the preview pack "Guitar notes on the neck": a fretboard note finder (`computed`, with `selfTest`), a sort-into-groups task (`judged`, which sends the arrangement as text) and a ratio explorer (`self`, used as a lesson embed). They are also the few-shot examples in the generation prompt: the fretboard tool in full, the other two described.

## In a lesson

A lesson can embed a tool as an explorable: a fenced block with the tool's id and a config. Nothing it reports is graded or recorded.

````
```instrument
{ "instrument": "custom:ratio-explorer", "config": { "a": 3, "b": 2, "nameA": "flour", "nameB": "water" }, "caption": "Slide the scale." }
```
````

## How Pack Studio writes a tool

1. **Prompt**: the SDK reference, the theme variables, the hard rules (single self-contained document, no network, keyboard operable with visible focus, 360 to 900 px, no flashing, deterministic scoring explained in a comment), the grading mode, the learner-facing purpose, the pack topic, the config-contract requirement, and the reference fretboard tool in full. About 3,100 tokens. The learner's description is wrapped as untrusted data.
2. **Reply** in three delimited blocks (`===META===` JSON with title, description, `configGuide`, `exampleConfigs`; `===HTML===` the document; `===END===`), not an HTML string inside JSON.
3. **Checks** above, in order. Any failure goes back to the model **once** with the exact failure text. A second failure leaves the pack without the tool: the module's planned tool items are written as explain and recall items instead, the step says so, and nothing is left empty.
4. **Items**: practice items for the tool are written per module from its `configGuide` and `exampleConfigs`, validated structurally, with the standard single repair.
5. **Amend**: "Report a problem" sends the current source and the learner's note and gets a full replacement document that must pass the same checks, also live-checked with up to three configs already used by items. The old version goes into `history`.

Typical cost per tool: 1 AI call (2 with a repair), then one call per module for its items. Through the Claude Code CLI a tool takes about 1 to 3 minutes.
