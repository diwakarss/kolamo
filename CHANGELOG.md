# Changelog

The project was built in four phases. Dates are not recorded per phase; the order is. `git log --oneline` has the detail.

## The app is now called Kolamo

- Payirchi is renamed Kolamo in the app, the installers and the docs, and the GitHub repository is `kolamo`. `v1` keeps the original SQL Server Guide.
- Unchanged on purpose: the data folder, the installer `appId`, the `package.json` name and the `payirchi.*` localStorage keys, so progress, packs, drafts and saved places carry over and a new installer replaces the old app.

## Every pack has its own tabs

- The tab bar is no longer fixed: a tab shows only when the pack has something for it (lessons, practice, a reference sheet, spoken questions), and a pack can reorder, rename or hide tabs and add pages of its own (recipes, a timeline, a checklist), each with its own tab and route (`#/pack/<id>/page/<pageId>`). `src/shared/tabs.ts` decides; `manifest.tabs` and `pages.json` store it; `saveTabs` is the new `StudyApi` method. Older packs, exports and outlines without the fields behave as before.
- Pack Studio: the outline may choose its tabs and pages, so a pack can have no lessons, no practice or no reference sheet; size and item mix are a guide, not a quota. Without outline `tabs` the pipeline is unchanged.
- Import and export carry `pages` and `manifest.tabs`; junk is cleaned. A pack made only of pages imports.
- Tests: `test/tabs.test.ts`, plus cases in the pack store, validation, compatibility and contract parity tests. Docs: PACK-FORMAT, PRODUCT, CONTRACTS.

## Calmer design, and the app remembers where you left off

- **Where you left off** (`lib/place.ts`, localStorage): every pack and every tab reopens on its last screen at the same scroll position, also after a restart. Practise keeps its filters, sort and search; a running set or review continues at the same question; answers typed but not submitted are kept as drafts; Reference and Notes keep their view. Clicking the tab you are on goes to its front page.
- **One bar** above a pack (title, tabs, tutor, menu) instead of two, and none outside a pack. Search is in the sidebar.
- **Library** opens with the lesson to continue, then one row per pack. **Overview** lists modules; tools and trust details fold away. **Learn** opens one module at a time. **Practise** has one list with a filter button instead of rows of controls.
- **Kolam** (`ui/Kolam.tsx`): progress is a row of dots with a line woven round the finished ones, in place of rings and bars.
- New colours: slate and chalk with turmeric as the only accent; boxes, badges, icon tiles and capitals removed where they carried nothing. `--accent` is for text and lines, `--accent-fill` with `--on-accent` for filled controls.
- Minutes studied today are whole numbers.
- The pack preview in Pack Studio and the editor has its own styles.
- Reference in SQL packs has its drawings back (table schema, joins, query order, window functions) and the interview talk-track.
- README pictures come from `scripts/screenshots-readme.cjs`.
- `test/place.test.ts`, `scripts/verify-left-off.cjs` (real app, including a restart).

## Phase 4c: integration

Four builders added instruments in parallel; this phase made them one product.

- **Canvas scoring** now uses two numbers from one set of matches: how much of the pattern you drew and how much of your drawing is on it. The score is the lower of the two, and the result view colours exactly those matches (pattern drawn, pattern missing, not on the pattern). Replaces intersection-over-union, which could show "Overlap 40%" beside mostly green strokes. Pass marks follow the pen: 0.9 on dots, 0.8 between dots, 0.75 free pen. Re-measured with simulated hands (`scripts/measure-canvas-scores.mjs`).
- **Code exercises** pass only when every test passes ("Passed" next to a failing test is gone); the browser preview agrees with the app.
- The pack editor asks "Save anyway?" before saving a code item whose solution fails its own tests, or a drawing item that fails its self-test.
- **Security**: browser permissions are denied except notifications, copying and fullscreen for the top-level page; the import dialog warns before importing a pack with custom tools or code exercises and offers Cancel; imports over 50 MB are refused; new `docs/SECURITY.md` with the threat model and the evidence.
- **Vocabulary**: learners see "tools" everywhere; onboarding says packs can have their own tools and links to the three showcase packs.
- The browser preview now shows the real Kolam, Python and Bread packs (same JSON the app ships).
- Tests: a registry consistency test (every instrument registered, with guide, mock and fake-engine support), older pack exports (before tools, first tool build) must import, a spec-driven generation test, the whole-product end-to-end test (all five built-in packs, every instrument through the real `answer()`, Studio with two native tools and a custom tool incl. the double-failure fallback, export privacy).
- One consolidated Electron smoke script (`scripts/smoke-electron.cjs`) drives the real app through everything, with the network blocked and every attempt recorded.
- Docs: README, HANDOVER, INSTRUMENTS (consolidated "As built"), PACK-FORMAT (per-tool configs), SECURITY.

## Phase 4b: tools, instruments and showcase packs

- Instruments: `canvas` (dot-grid drawing, stroke playback, trace / reproduce / complete / free, symmetry, draw-to-author), `code` (Python through bundled Pyodide and JavaScript, run offline in workers, graded by tests), `procedure` (scaled recipes, baker's percentages, timers that survive closing the app) and `practice-log` (photo and note, self or AI judged, a timeline in Notes).
- **Custom tools**: the widget SDK, a generation pipeline in Pack Studio (write, static scan, live check in a hidden sealed frame, one repair, fallback to ordinary items), an "AI-built tool" trust panel (verification, source, report a problem, revert, remove), Studio and Extend screens, the editor's Tools section.
- Built-in packs: *Kolam: first patterns*, *Python: first steps*, *Bread basics*.

## Phase 4a: the instrument framework

- A pack can declare the tools it uses (`manifest.instruments`) and carry its own (`customInstruments`); one generic `instrument` item type; main and renderer registries; the `numeric` reference instrument; the sealed frame (`<iframe sandbox="allow-scripts">` with its own policy and a validated message protocol); Studio plans tools; pack editor forms; mock parity. See [docs/INSTRUMENTS.md](docs/INSTRUMENTS.md) and [docs/ADDING-AN-INSTRUMENT.md](docs/ADDING-AN-INSTRUMENT.md).

## Phase 3: integration and design

- Router query strings and navigation guards, the tutor API, sequence-scoring semantics, AI timeouts, honest time estimates, the contract-parity and end-to-end tests, the pinned `userData` folder.
- A fake AI engine for tests (`STUDY_FAKE_LLM=1`) and the first headless Electron smoke test.
- Design pass: `PageHeader` and `Menu` in the UI kit, container-query layouts, lazy routes, window-close confirmation.

## Phase 2: the pack system

- Everything you learn is a **pack** (modules, lessons, reference sheet, graded items): pack store, validator, progress with spaced review, grading, mock interviews, tutor, the pack editor, import and export, and **Pack Studio** (brief, outline, generation, extend) behind a single AI seam. The built-in *Supporting AI and developer tools* pack (36 lessons, 206 items). The SQL trainer became the built-in `sql-server` pack.

## Phase 1: SQL Server Guide

- The original app: lessons, exercises and scenarios for T-SQL, a query sandbox on an embedded PostgreSQL (PGlite) or a real SQL Server, a grader that compares result sets, a tutor, saved queries.
