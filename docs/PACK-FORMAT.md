# Pack format (`.studypack.json`)

A pack is the unit of study in Payirchi: lessons, a reference sheet and graded practice items. Packs you export from the app, and packs you write by hand or have a tool generate, are one JSON file with this shape. Import it with **Library, Import**. The app validates it first and tells you what is wrong in plain words.

The TypeScript source of truth is [`src/shared/pack.ts`](../src/shared/pack.ts); the strict checks are in [`src/main/study/validate.ts`](../src/main/study/validate.ts). This page is the human version.

```jsonc
{
  "manifest": { /* PackManifest */ },
  "lessons":  [ /* PackLesson[] */ ],
  "items":    [ /* PackItem[] */ ],
  "cheatsheet": [ /* CheatEntry[] */ ],
  "customInstruments": [ /* CustomInstrument[], optional */ ],
  "pages": [ /* PackPage[], optional */ ]
}
```

A pack file never contains progress, private notes, stories, interview history, practice photos or the practice log. Those stay on the learner's computer and are not exported. When you import a file, its `id` is made unique (`my-pack`, `my-pack-2`, ...), its `origin` becomes `imported`, and it can then be edited in the Pack editor.

## Rules that apply everywhere

- **Ids** (`manifest.id`, module ids, lesson ids) are lowercase slugs: letters, digits and single hyphens (`reverse-proxies`). Item ids may also contain underscores. Ids must be unique inside the pack.
- **Text fields ending in `Md`** are GitHub-flavoured Markdown. A fenced block with the language `mermaid` is drawn as a diagram. Tables, code fences and lists work.
- **Difficulty** is one of `basic`, `intermediate`, `advanced`, `expert`.
- **Dates** are ISO 8601 strings.

## manifest

| Field | Type | Notes |
|---|---|---|
| `schema` | number | Always `1`. A higher number is refused ("newer than this app understands"). |
| `id` | slug | Becomes the folder name. |
| `title`, `subtitle`, `description` | string | Title is required; the others may be empty (a warning). |
| `goal` | `interview` \| `skill` \| `exam` \| `general` | Steers which item types Pack Studio writes and how the pack is described. |
| `origin` | `builtin` \| `generated` \| `imported` \| `manual` | Set by the app. Write `manual` in files you create. |
| `capabilities` | `[]` or `["sql"]` | `"sql"` adds the SQL sandbox tab and allows `sql` items. See "SQL packs". |
| `instruments` | `{ id, purpose }[]` | Optional (default `[]`). The tools the pack uses and why: `numeric`, `code`, `canvas`, `procedure`, `practice-log`, or `custom:<slug>` for a tool in `customInstruments`. `capabilities: ["sql"]` implies the `sql` instrument; do not list it. An instrument used by an item but not listed is added on import (with a warning). See [INSTRUMENTS.md](INSTRUMENTS.md). |
| `accent` | CSS colour | Used for the pack card and progress ring, e.g. `#4f7cff`. |
| `icon` | string | One of the icon names listed in [`src/shared/icons.ts`](../src/shared/icons.ts) (`BookOpen`, `Database`, `Cpu`, ...). Anything else shows `BookOpen`. |
| `createdAt`, `updatedAt` | ISO string | |
| `version` | number | Bumped by the app on every edit. |
| `brief` | object, optional | The Pack Studio brief the pack was generated from. |
| `modules` | `{ id, title, summary, order }[]` | Ordered, `order` strictly ascending. Every lesson and item points at one. |
| `tabs` | `{ id, label?, hidden? }[]` | Optional. Order, names and visibility of the pack's tabs. See "tabs and pages". Absent = the usual order. |

## lessons

```json
{
  "id": "what-a-reverse-proxy-does",
  "moduleId": "basics",
  "order": 1,
  "title": "What a reverse proxy does",
  "minutes": 7,
  "difficulty": "basic",
  "bodyMd": "## The idea\n\nA reverse proxy sits in front of ...",
  "keyPoints": ["It terminates TLS", "It routes by host and path", "It hides the backends"],
  "sources": [{ "title": "NGINX docs", "url": "https://nginx.org/en/docs/", "reachable": null }],
  "verified": false
}
```

- `order` is the position inside its module.
- `keyPoints` are 3 to 6 one-line takeaways. They are shown in a summary box and used for review.
- `sources` lists where the facts come from. An empty list shows an "unsourced" badge. `reachable` is `null` (never checked), `true` or `false`; the app sets it when it checks links.
- `verified` says a person has checked the lesson. Lessons written by AI start as `false` and show an "Unverified" badge until the learner ticks "I've checked this".
- A body under about 120 words produces a warning.

## items

Every item has: `id`, `moduleId`, optional `lessonId` (must exist), `difficulty`, `tags` (list), `title` (short label for lists), and a `type`.

### recall (flash card)
`promptMd`, `answerMd`. The learner reveals the answer and grades themselves: again, hard, good, easy.

### mcq (multiple choice)
`promptMd`, `choices` (at least 2 strings), `correct` (list of indexes into `choices`, one or more), `explainMd`. Auto-graded. With several correct indexes the learner must pick all of them; partial picks earn partial credit.

### explain (open question, AI graded)
`promptMd`, `rubric` (list of `{ "point": "...", "weight": 2 }`, 3 to 7 points, weights are relative and positive), `modelAnswerMd`, `followUps` (list of probing questions), `personal` (true when the answer depends on the learner's own experience: then structure and specificity are graded, not facts). Without an AI engine the learner marks themselves against the rubric. These items feed mock interviews.

### diagnose (read an artifact and say what is wrong)
`artifact` (`{ "kind": "log"|"error"|"ticket"|"code"|"config"|"output", "language": "optional", "text": "..." }`), `questionMd`, `expectedFindings` (rubric points), `askFor` (further information a good engineer would request), `modelAnswerMd`. Graded like `explain`.

### sequence (put steps in order)
`promptMd`, `steps` (at least 3 strings, stored **in the correct order**; the app shuffles them for the learner), `explainMd`. Score is the share of steps that sit in a correct relative order (longest in-order run divided by the number of steps), so one misplaced step costs one step, not several. See `AnswerPayload` in `pack.ts` for the exact answer shape.

### sql (SQL exercise; only in packs with the `sql` capability)
`kind` (`exercise` or `scenario`), `promptMd`, `hint`, `solution` (`{ "pglite": "...", "mssql": "..." }`), `orderMatters` (boolean), `explainMd`. The learner's query runs in the sandbox and its result is compared with the result of the solution. Only the built-in SQL pack's exercises have a grader behind them today; a `sql` item in an imported pack falls back to self-checking.

### instrument (a tool the learner works with)
`instrument` (an id from `manifest.instruments`), `promptMd` (what to do), `config` (the tool's own task definition: each instrument validates it; for a numeric answer it is `{ "answer": 650, "tolerance": { "abs": 5 }, "unit": "g", "workedSolutionMd": "..." }`), and optional `rubric`, `modelAnswerMd`, `explainMd`. Tools whose result is judged (the practice log, custom tools graded `judged`) need a `rubric`. Items of an instrument the app does not know are dropped on import with a message. The configs of each instrument are documented in [INSTRUMENTS.md](INSTRUMENTS.md) and `src/shared/instruments.ts`.

### The `config` of each tool

All fields are checked on import; a bad config drops the item with a message. Fuller descriptions, limits and examples: [INSTRUMENTS.md](INSTRUMENTS.md), and the `promptGuide` of each tool in `src/main/instruments/`.

| Tool | `config` | Judged by |
|---|---|---|
| `numeric` | `{ "answer": 650, "tolerance": { "abs": 5, "rel": 0.01 }, "unit": "g", "workedSolutionMd": "..." }` | computed: within the tolerance |
| `code` | `{ "language": "python"\|"javascript", "starter", "solution", "entry"?, "tests": [{ "name", "args"?, "stdin"?, "expected", "hidden"? }], "timeLimitMs"? }` | computed: passes only when every test passes (score = share passed); the editor runs the solution against the tests before saving |
| `canvas` | `{ "grid": { "kind": "none"\|"square"\|"offset", "rows": [3,3,3] }, "task": "trace"\|"reproduce"\|"complete"\|"free", "snap": "dots"\|"between"\|"free", "reference"?: Stroke[], "given"?: Stroke[], "steps"?: Stroke[][], "symmetry"?, "passScore"?, "assist"? }` with `Stroke = { "points": [[x, y], ...], "closed"?, "curve"? }` in grid units | compared: score = the lower of "share of the pattern drawn" and "share of the drawing on the pattern"; `passScore` defaults to 0.9 (dots), 0.8 (between), 0.75 (free); `free` tasks are judged against the rubric |
| `procedure` | `{ "title", "yield"?, "ingredients"?: [{ "name", "qty", "unit", "base"?, "bakersPct"?, "note"? }], "steps": [{ "text", "timerSeconds"?, "checkpoint"?, "passive"? }], "scalable"? }` | completion, blended with the learner's self-check when the item has a rubric |
| `practice-log` | `{ "photo": "required"\|"optional"\|"none", "guidanceMd"? }` and a **required** `rubric` | judged: the learner's own score, else the AI engine (photos are sent only for that call), else a self-check |
| `custom:<id>` | whatever the tool reads, described by the tool's `configGuide` and `exampleConfigs` | the tool's `grading` |

Photos, the practice log, drawing-in-progress and recipe timers are private to the learner and are never part of a pack file.

## customInstruments

Optional. A pack can carry its own tools: `{ "id": "custom:my-tool", "title", "description", "html", "grading": "computed"|"judged"|"self", "origin": "generated"|"manual", "spec"?, "configGuide"?, "exampleConfigs"?, "verified"?, "history"? }`. `configGuide` (plain-language config fields) and `exampleConfigs` (up to 5 example configs with the same top-level keys and types) say what an item's `config` looks like; items are checked against them (a mismatch is a warning). `verified` is `{ "at", "ok", "notes" }` from the live check. `history` holds up to 3 previous versions (`at`, `note?`, `title`, `description`, `html`, `grading`, `configGuide?`, `exampleConfigs?`, `verified?`), newest first. See [CUSTOM-TOOLS.md](CUSTOM-TOOLS.md). `html` is one complete HTML document (inline CSS and JavaScript only, at most 200 KB) that runs in a sealed frame with no network and no access to the app. It is scanned when saved and when imported: a tool that fetches, loads scripts or styles, opens frames, or reaches for its parent window is rejected, and items that use it are dropped. On disk this is `widgets.json`.

## cheatsheet

```json
{ "section": "Headers", "term": "X-Forwarded-For", "meaningMd": "The original client address, appended by each proxy.", "example": "X-Forwarded-For: 203.0.113.7" }
```
`example` is optional. Entries are grouped by `section` and searchable.

## tabs and pages

Every pack has its own tab bar. A tab shows only when the pack has something for it and the pack has not hidden it. After **Overview** (always first) the usual order is Learn, Practise, Review, Interview, Reference, the pack's pages, Notes, Sandbox; Edit appears last while the editor is open.

| Tab | Shows when |
|---|---|
| `learn` | the pack has lessons |
| `practise`, `review` | the pack has items |
| `interview` | the pack has `explain` or `diagnose` items and either `goal` is `interview` or the pack lists `interview` in `manifest.tabs` |
| `reference` | the cheat sheet has entries, or the pack has the `sql` capability |
| `sandbox` | the pack has the `sql` capability |
| `notes` | always |
| `page:<id>` | the pack has a page with that id |

`manifest.tabs` is optional. Each entry is `{ "id": "learn", "label": "Method", "hidden": true }`: `id` is one of `learn`, `practise`, `review`, `interview`, `reference`, `notes`, `sandbox` or `page:<pageId>`; `label` renames a section (at most 24 characters; ignored for pages, which are named by their title); `hidden` switches the tab off. Listed tabs come first, in the order listed; a tab that is not listed sits after its usual neighbour. Duplicates (the first wins), unknown ids and `page:` ids with no page are dropped on import and on save. A pack that lists a section can still not show it when it has nothing for it.

`pages` is optional: `{ "id": "recipes", "title": "Recipes", "bodyMd": "..." }`. A page is Markdown that is neither a lesson nor an exercise (recipes, a timeline, a formulary, a checklist). `id` is a slug unique in the pack, `title` is the tab's name (at most 24 characters), `bodyMd` is Markdown (mermaid fences work). A page opens at `#/pack/<packId>/page/<id>`. A pack may have no lessons, no items or no cheat sheet; one made only of pages imports. On disk pages are `pages.json` (written only when the pack has pages); older packs have neither field and keep working.

```json
"tabs": [{ "id": "page:recipes" }, { "id": "learn", "label": "Method" }, { "id": "review", "hidden": true }]
```

## What the app checks on import

Errors stop the import: broken JSON, missing manifest, a newer `schema`, an invalid id, a lesson or item pointing at a module or lesson that does not exist, duplicate ids, an `mcq` with no valid correct answer, fewer than 3 `sequence` steps, a `sql` item without the `sql` capability. A page without a title is dropped with an error message (the rest of the pack still imports). Warnings do not stop it: empty description, very short lessons, lessons without sources, modules with no lessons or items (only when the pack has some lessons or items elsewhere), empty pages, tabs that point at nothing, two items with the same prompt. You can re-run the check any time from **Edit, Validate pack**.

## A minimal valid pack

```json
{
  "manifest": {
    "schema": 1, "id": "tiny", "title": "Tiny pack", "subtitle": "", "description": "One lesson, one card.",
    "goal": "general", "origin": "manual", "capabilities": [], "accent": "#4f7cff", "icon": "BookOpen",
    "createdAt": "2026-01-01T00:00:00.000Z", "updatedAt": "2026-01-01T00:00:00.000Z", "version": 1,
    "modules": [{ "id": "start", "title": "Start", "summary": "", "order": 1 }]
  },
  "lessons": [{
    "id": "hello", "moduleId": "start", "order": 1, "title": "Hello", "minutes": 2, "difficulty": "basic",
    "bodyMd": "Say hello.", "keyPoints": ["Hello"], "sources": [], "verified": true
  }],
  "items": [{
    "id": "hello-card", "type": "recall", "moduleId": "start", "lessonId": "hello", "difficulty": "basic",
    "tags": [], "title": "Greeting", "promptMd": "What do you say?", "answerMd": "Hello."
  }],
  "cheatsheet": []
}
```
It imports cleanly (a short lesson body only produces a warning).

## Built-in packs and where they come from

- `resources/packs/ai-devtools-support/` ships with the app (same four files: `pack.json`, `lessons.json`, `items.json`, `cheatsheet.json`; `pages.json` and `widgets.json` when the pack has pages or tools). It is generated from `content-build/` by `node scripts/merge-content.mjs`; edit the sources there, not the merged files.
- The `sql-server` pack is built in code from the original SQL corpus (`src/main/corpus/`) by `src/main/study/legacySqlPack.ts`.
- Built-in packs are read-only. **Duplicate** one to get an editable copy.
