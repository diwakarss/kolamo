# Adding an instrument

This is the build guide for the native instruments in [INSTRUMENTS.md](INSTRUMENTS.md) (`code`, `canvas`, `procedure`, `practice-log`). The worked example is **`numeric`**, which is complete and is the model to copy: open its files next to this page.

You add an instrument by **creating files in your own folders and adding one line to each of two registries**. You do not edit the core (`grading.ts`, `validate.ts`, `packStore.ts`, `ItemRunner.tsx`, the Studio, the editor) and you do not touch another builder's files. If you think you need to change the core, stop and ask: it is a framework gap.

## 1. What runs where

```
                         shared (pure TS, no Electron, no DOM)
                    src/shared/instruments.ts   config/submission types, INSTRUMENT_INFO, scan, frame protocol
                    src/shared/<id>.ts          YOUR pure code: parsing, scoring, validation, feedback
                          /                                     \
 main process                                                      renderer
 src/main/instruments/<id>.ts                                      src/renderer/src/instruments/<id>/
   validateConfig(config)  <- used by validate.ts, Studio            index.ts      RendererInstrument (lazy components)
   grade(item, submission, ctx) <- used by answer()                  Runner.tsx    what the learner does
   promptGuide             <- used by Pack Studio                    Result.tsx    optional: after grading
                                                                     Editor.tsx    form for the item's config (pack editor)
                                                                     Embed.tsx     optional: inside a lesson (```instrument block)
```

An `instrument` item is `{ type: 'instrument', instrument: '<id>', promptMd, config, rubric?, modelAnswerMd?, explainMd? }` (`InstrumentItem` in `src/shared/pack.ts`). `config` is yours. The learner's work travels as `window.study.answer(packId, itemId, { type: 'instrument', instrument, submission, selfScore? })`, reaches `grade()` in the main process, and comes back as a `GradeOutcome` (`score`, `feedbackMd`, `points?`, `detail?`, `gradedBy`, `error?`).

## 2. The exact list of files

Create (replace `<id>` with `code`, `canvas`, `procedure`, `practice-log`; for the file names use camelCase for the last one, `practiceLog`):

| File | Purpose |
|---|---|
| `src/main/instruments/<id>.ts` | exports a `MainInstrument`: `id`, `info`, `promptGuide`, `validateConfig`, `grade` |
| `src/shared/<id>.ts` | optional but recommended: the pure logic both sides need (numeric: `src/shared/numeric.ts`) |
| `src/renderer/src/instruments/<id>/index.ts` | exports a `RendererInstrument`; components are `lazy(() => import('./Runner'))` |
| `src/renderer/src/instruments/<id>/Runner.tsx` | required |
| `src/renderer/src/instruments/<id>/Editor.tsx` | the form in the pack editor (without it the editor shows a JSON box) |
| `src/renderer/src/instruments/<id>/Result.tsx`, `Embed.tsx` | optional |
| `test/instrument-<id>.test.ts` | your tests |
| `src/renderer/src/mock/instruments/<id>.ts` | a small showcase `Pack` for the browser preview |
| `scripts/screenshots-<id>.cjs` | copy of `scripts/screenshots-instruments.cjs` with your states |

Edit (only these lines, only your own):

1. **Main registry**, `src/main/instruments/index.ts`. Replace your two comment slots:
   ```ts
   // import { code } from './code'               // SLOT: code instrument builder adds the import here
   // registerInstrument(code)         // SLOT: code
   ```
   with the real `import { code } from './code'` and `registerInstrument(code)` (the other three instruments have the same pair of slots: `canvas`, `procedure`, `practiceLog`).
2. **Renderer registry**, `src/renderer/src/instruments/index.ts`: the same two slots, same names.
3. **Mock packs**, `src/renderer/src/mock/instrumentPacks.ts`: one import and one array entry (slots `CODE_MOCK_PACK` ... `PRACTICE_LOG_MOCK_PACK`).
4. **Fake engine**, `src/main/study/fakeLlm.ts`: one entry in `FAKE_INSTRUMENT_ITEMS` (a valid `config`, plus `rubric` when judged). This is what lets Pack Studio be driven without an AI engine (tests, Electron smoke).
5. **Your section of `src/shared/instruments.ts`**: your `<Id>Config` / `<Id>Submission` interfaces are already there (copied from the specification). Refine them if the work needs it; do not touch another section. The same goes for your `INSTRUMENT_INFO.<id>` entry (title, description, `grading`, `goodFor`): it is what Pack Studio shows the model and the learner.

Everything else is already wired: the catalog (`instrumentCatalog`), validation of items on save/import/generation, grading dispatch, the item runner and its self-check fallback, the editor's tool picker and JSON fallback, lesson embeds, the Practise filter, the overview row, the Studio outline and item generation, export and import.

## 3. Main process

```ts
// src/main/instruments/registry.ts
export interface MainInstrument {
  id: NativeInstrumentId
  info: InstrumentInfo                         // = INSTRUMENT_INFO.<id>
  promptGuide: string                          // config schema + one complete example item, shown to the model
  validateConfig(config: unknown, where: string): { ok: unknown | null; issues: ValidationIssue[] }
  grade(item: InstrumentItem, submission: unknown, ctx: GradeCtx): Promise<GradeCore>
}
export interface GradeCore { score: number; feedbackMd: string; points?: PointVerdict[]; detail?: unknown; gradedBy: 'auto' | 'ai' | 'self'; pass?: boolean; error?: string }
export interface GradeCtx { pack: Pack; llm: Llm; packId: string; selfScore?: number }
```

**`validateConfig`** gets the raw `config` from a pack file, an AI reply or the editor. Return the *cleaned* config as `ok` (coerce harmless problems such as numeric strings and fill defaults) with `warning` issues, or `ok: null` plus at least one `error` issue when the config cannot be used. Never throw. It is called from `validateItems` (generation, import, `saveItem`) and `validatePackData`. The framework also requires a rubric by itself when `info.grading === 'judged'`.

**`grade`** runs in `answer()` after the framework has checked that the item and payload match. Rules:

- Throw `Error` for a malformed submission (`answer()` rejects, nothing is recorded). Numeric: "A numeric answer needs a finite number".
- Return `{ error }` when you could not produce a score (no AI engine, the judge failed). The outcome is then **not recorded** and the learner gets the self-check, which calls you again with `ctx.selfScore` set. Never record a grade that did not happen.
- When `ctx.selfScore` is a number, use it (`gradedBy: 'self'`). `judgeWithRubric` does this for you.
- `pass` defaults to `score >= 0.7`. Set `pass` yourself only when the instrument has its own mark (canvas `passScore`).
- `detail` is yours: whatever your `Result.tsx` needs to draw the result. Keep it JSON.
- Do not import Electron or touch the file system directly; main modules must run in plain Node tests.

**Judged instruments** (`practice-log`, `canvas` free tasks) call the shared judge, which grades against `item.rubric` with the AI engine and falls back to `selfScore`, then to a "needs self-check" result:

```ts
import { judgeWithRubric } from './judge'
const g = await judgeWithRubric(item, summaryText, ctx, images?)   // images: { mediaType, base64 }[]
```
Images need an engine that can see them (`getLlm().supportsImages()`); when it cannot, `judgeWithRubric` returns the self-check error for you. The Claude Code CLI, the Anthropic API and vision-capable Ollama models can. Load stored photos with `loadPhotoForJudge(packId, photoId)` from `src/main/study/practice.ts`.

**Storage helpers** (`src/main/study/practice.ts`): `appendPracticeEntry(packId, { itemId, photoIds, notes, score, feedbackMd })` writes the practice log (`listPracticeLog` reads it newest first); photos go through `savePracticePhoto` / `getPracticePhoto` (png, jpeg, webp, 8 MB, private, never exported); `saveItemScratch` / `getItemScratch` keep an unfinished attempt (a half-drawn pattern) as JSON up to 50 KB. From the renderer these are `window.study.*`.

**`promptGuide`** is shown to the model in the item-generation prompt (`instrumentItemsPrompt`). Describe `config` precisely, say what must be true for the item to be correct (numeric: "the worked solution must reach exactly `answer`"), and give one complete example *item* as a single line of JSON. A test should assert the example passes `validateConfig` (see `test/instruments-core.test.ts`, numeric).

## 4. Renderer

```ts
// src/renderer/src/instruments/registry.tsx
export interface RunnerProps<C> { pack; item; config: C; disabled: boolean; onSubmit(submission, opts?: { selfScore?: number }): void; previous?: ItemState }
export interface EmbedProps<C>  { pack; config: C; caption?: string }
export interface EditorProps<C> { pack; config: C; onChange(config: C): void; issues: ValidationIssue[] }
export interface ResultProps    { item: InstrumentItem; outcome: GradeOutcome }
export interface RendererInstrument {
  id; title; icon /* a PackIcon name */
  Runner; Result?; Embed?; Editor?
  defaultConfig(): unknown
  checkConfig?(config): ValidationIssue[]          // live editor checks (reuse your shared validator)
  quick?: boolean                                   // may appear in "10 quick questions" (computed and fast only)
  mockGrade?(item, submission, selfScore?): MockGrade     // browser-preview grading; set `pass` when your pass rule is not score >= 0.7 (as GradeCore.pass does in the app)
  authoringCheck?(config): Promise<string[]>       // the item's own self-test, run when the author saves: problems (empty = sound). The editor asks "Save anyway?" when there are any
  sampleSubmission?(item): unknown                  // an answer that passes, for screenshots and tests
}
```

- **Runner**: render the task area only (the framework draws the prompt, the title and the result). Call `onSubmit(submission)` once when the learner is done. Set up keyboard handling the way numeric does (Enter submits; `useCtrlEnter`, `useKeys` in `components/items/shared.tsx` exist). `disabled` is true while grading and after the result: freeze the controls. The framework remounts the Runner (fresh state) when the learner presses "Try again". Persist unfinished work with `window.study.saveItemScratch` if it matters.
- **Result**: optional. Without it the framework shows the generic result (score ring, who graded it, feedback, rubric verdicts, model answer). To keep the generic parts and add your own, wrap it: `<GenericResult item outcome before={...} after={...} summary="..." />` (see numeric's `Result.tsx`).
- **Embed**: what a lesson author gets from a fenced block:
  ````
  ```instrument
  { "instrument": "numeric", "caption": "Optional", "config": { ... } }
  ```
  ````
  `config` is whatever your Embed accepts (it need not be an item config). It is read-only and records no progress. An invalid block is shown as an error box by the framework, but validate your own config and show a clear message.
- **Editor**: a controlled form for `config`; show `issues` under it. The framework adds the tool picker, the prompt, the rubric, the model answer, preview as learner, and a JSON view with live parse errors. Number fields should be `type="number"` inputs (the browser keeps "1." and "-" while typing); see numeric's `Editor.tsx`.
- **Lazy loading**: `index.ts` is part of the main bundle, so keep it tiny: metadata, `defaultConfig`, `mockGrade` and `lazy()` imports. A heavy dependency (a Python runtime, a code editor) must be imported from inside `Runner.tsx` or later, never from `index.ts`.
- **Look and feel**: use `src/renderer/src/ui` (see `ui/README.md`), CSS variables for colours (light and dark), sentence case, British spelling. Put your styles in your own folder (`instruments/<id>/<id>.css`) with a class prefix of your own (`in-num-` is numeric's; `in-` without a suffix is the framework's).

## 5. Browser preview (mock) support

`npm run dev:web` serves the renderer with an in-memory `window.study` (`src/renderer/src/mock/study.ts`). It already:

- grades instrument items with your `RendererInstrument.mockGrade` (use the same shared pure code as the real grader), or by completion when you have none; judged instruments are graded by a keyword heuristic and can be rated by hand;
- implements every new `StudyApi` method (`savePracticePhoto`, `getPracticePhoto`, `listPracticeLog`, `saveCustomInstrument`, `deleteCustomInstrument`, `generateInstrument`, `instrumentCatalog`, `saveItemScratch`, `getItemScratch`) with the real validation rules and refusals;
- lists in `instrumentCatalog` every instrument registered in the renderer registry.

`test/registries.test.ts` checks that every native instrument is registered on both sides with a prompt guide (containing an example item), a default config the main validator accepts, an editor form, `checkConfig`, `mockGrade`, a fake-engine item in `FAKE_INSTRUMENT_ITEMS` and at least one item in a mock pack: add yours to those and the test passes.

So the mock needs only: `mockGrade` (and `sampleSubmission`) on your `RendererInstrument`, and a showcase pack in `src/renderer/src/mock/instruments/<id>.ts` added to `mock/instrumentPacks.ts` (a `Pack` with `manifest.instruments: [{ id, purpose }]`, one lesson, a few items). `numeric`'s items are in `mock/aiPack.ts` as an example of items inside an existing pack.

## 6. Tests

Copy the shape of the numeric tests in `test/instruments-core.test.ts` into `test/instrument-<id>.test.ts` (vitest, node). They use the real services with a throwaway data folder:

```ts
configureStudyPaths({ dataDir: dir, builtinDir: otherDir }); configureStore({ dir }); setLlmForTests(null)
const pack = await createEmptyPack('Tools', 'skill')
await saveItem(pack.manifest.id, yourItem)                       // goes through your validateConfig
const out = await answer(pack.manifest.id, yourItem.id, { type: 'instrument', instrument: '<id>', submission })
```

At minimum test: the shared pure code (every edge case), `validateConfig` (valid, coerced, each error), `grade` (right, wrong, partial, malformed submission throws, `ctx.selfScore`, judge failure returns `error` and records nothing), that `promptGuide`'s example validates, and Studio generation with the fake engine (see `test/instruments-studio.test.ts`: add your `FAKE_INSTRUMENT_ITEMS` entry, then a generation test like "writes numeric items"). Mock/real parity is covered once for all instruments in `test/contract-parity.test.ts`; add a block there only if you add a `StudyApi` method (you should not).

Run everything:

```
npm run typecheck && npx vitest run && npx electron-vite build && npm run build:web
npm i --no-save playwright-core   # once
xvfb-run -a node scripts/smoke-electron.cjs <shots-dir>     # the real app; add a step that answers your instrument
```
For the real-app step copy the numeric step in `scripts/smoke-electron.cjs` (create a pack through `window.study`, `win.reload()` so the caches refresh, open the item, drive the Runner, assert on the result text and on `getProgress`).

## 7. Screenshots

```
npm run build:web
python3 -m http.server 5301 --directory out/web &
node scripts/screenshots-<id>.cjs <out-dir> [filter] [--themes=light,dark] [--size=1440x1300]
```
Capture, in both themes: the runner before and after typing, the result when right and when wrong, the editor form and its JSON view, the learner preview, the lesson embed, and your item in the Practise list. Look at them: they must match the rest of the app (spacing, type scale, focus rings, dark mode contrast). `scripts/screenshots-instruments.cjs` is the template; the screenshots it produces for numeric are the visual reference.

## 8. Walkthrough: numeric

| Concern | File | Notes |
|---|---|---|
| config and submission types | `src/shared/instruments.ts` (`NumericConfig`, `NumericSubmission`) | |
| tolerant parsing ("1,250.5", "65 %"), tolerance maths, validation, feedback and slip hints | `src/shared/numeric.ts` | pure; imported by main, renderer and mock |
| registration and grading | `src/main/instruments/numeric.ts` | `grade` throws for non-numbers, returns `detail` for the Result view |
| Runner | `src/renderer/src/instruments/numeric/Runner.tsx` | Enter submits, live "Read as 1,250.5 g" |
| Result | `.../numeric/Result.tsx` | expected vs yours vs allowed; the feedback text carries the worked solution |
| Editor | `.../numeric/Editor.tsx` | tolerance as percentage or fixed amount, unit, worked solution |
| Embed | `.../numeric/Embed.tsx` | "check your number" box with an optional `prompt` |
| registry entry | `.../numeric/index.ts` | lazy components, `defaultConfig`, `checkConfig`, `mockGrade`, `quick: true` |
| tests | `test/instruments-core.test.ts` (numeric sections), `test/instruments-studio.test.ts` | |
| mock items | `src/renderer/src/mock/aiPack.ts` (4 items and a lesson embed) | |

## 9. Things that are easy to get wrong

- **The sealed frame is only for custom instruments.** Native instruments are normal React code in the app; they can use the editor, workers (a Web Worker for code execution is fine) and bundled assets. They may not use the network.
- **Do not record progress yourself.** `answer()` records when `grade` returns without `error`.
- **`submission` is untrusted** (it crosses IPC and can come from a modified renderer): validate its shape and bound its size in `grade`.
- **Learner text is data, not instructions.** `judgeWithRubric` wraps it for the judge; if you build your own prompt use `untrusted()` from `study/llm.ts`.
- **A config that validates must be playable.** Pack Studio will generate configs through your `validateConfig`; anything it lets through reaches a learner.
- **Old packs and exports must keep loading.** Do not rename fields of the shared types; add optional ones.
- **No heavy imports in `index.ts` files** (see lazy loading above).

## 10. Definition of done for an instrument

Runner, grader, validator, editor form, `promptGuide` and tests; registered in both registries; mock support and a preview pack; the fake-engine generation test passes; `npm run typecheck`, `npx vitest run`, `npx electron-vite build`, `npm run build:web` and the Electron smoke test are green; screenshots in light and dark reviewed; `docs/INSTRUMENTS.md` updated where your instrument deviates from it.
