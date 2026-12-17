# Contracts

Three layers, each with one source of truth. Change a contract in all of its places in one commit.

## 1. Pack system: `src/shared/pack.ts` (current)
The renderer talks to the main process only through `window.study: StudyApi`, exposed by `src/preload/index.ts` as `ipcRenderer.invoke('study:<method>')`. Long-running Pack Studio work reports progress on the `study:job` event (`onJob` in the preload subscribes). Method groups: Library (`listPacks`, `getPack`, `deletePack`, `duplicatePack`, `exportPack`, `importPack`, `validatePack`), manual editing (`saveManifest`, `saveLesson`, `deleteLesson`, `saveItem`, `deleteItem`, `saveCheatsheet`, `saveTabs`, `createEmptyPack`), progress (`getProgress`, `markLessonRead`, `setLessonVerified`, `answer`, `dueItems`, `resetProgress`, `stats`, `logStudyTime`), interviews (`startInterview`, `answerInterview`, `skipInterviewQuestion`, `finishInterview`, `listInterviews`, `getInterview`), `tutor`, Pack Studio (`fetchSources`, `draftOutline`, `generatePack`, `extendPack`, `moreItems`, `regenerateLesson`, `verifySources`, `listJobs`, `cancelJob`, `onJob`), instruments (`savePracticePhoto`, `getPracticePhoto`, `listPracticeLog`, `saveCustomInstrument`, `deleteCustomInstrument`, `generateInstrument`, `instrumentCatalog`, `saveItemScratch`, `getItemScratch`; see `docs/INSTRUMENTS.md`), notes, settings, `openExternal`, `revealDataFolder`.

Where a `StudyApi` method lives:

| Layer | File |
|---|---|
| Type | `src/shared/pack.ts` |
| Handler (typed so a missing one fails the build) | `src/main/study/ipc.ts` |
| Bridge | `src/preload/index.ts` |
| Browser preview implementation | `src/renderer/src/mock/study.ts` |
| Method list and parity tests | `test/study-ipc.test.ts`, `test/contract-parity.test.ts` |

Behavioural rules in the contract (comments on the types are authoritative): built-in packs reject edits and deletion; `answer()` never records an AI grading failure (it returns `error`); `AnswerPayload` for `sequence` is defined on the type (`order[k]` = original step index placed at position `k`); `getInterview` returns unfinished sessions so a reload can resume them; `answer` timeouts are 180 s and generation calls 600 s (`study/llm.ts`).

Module-to-module contracts inside the main process are in `docs/INTERNAL.md`. The product behaviour is in `docs/PRODUCT.md`. The pack file format is in `docs/PACK-FORMAT.md`.

**Tabs and pages.** `Pack.pages?: PackPage[]` (`{ id, title, bodyMd }`, stored as `pages.json`) and `PackManifest.tabs?: PackTabDef[]` (`{ id, label?, hidden? }`, ids `learn | practise | review | interview | reference | notes | sandbox | page:<id>`) are optional; absent means the usual tabs. `saveTabs(packId, tabs, pages)` replaces both at once on a user pack (built-in packs refuse): pages are validated (a page without a title is an error and nothing is saved; ids are slugged and made unique; titles are capped at 24 characters), the tab list is cleaned (`cleanTabs`: unknown ids, duplicates and pages that do not exist are dropped; an empty result removes `manifest.tabs`). Which tabs a pack shows is decided only by `src/shared/tabs.ts` (`allTabs`, `packTabs`, `hasTab`). `PackOutline.tabs?: OutlineTab[]` (`{ id, label, summary? }`; page ids are `page:<slug>`) tells Pack Studio what to write; absent = the old behaviour. The mock, preload and main handlers must agree (`test/contract-parity.test.ts`).

## 2. Legacy SQL sandbox: `src/shared/ipc.ts` (`window.ssg`, channel `ssg:<method>`)
Still used by the SQL sandbox, the PGlite / SQL Server connection card, the AI engine settings (`aiStatus`, `aiUse`, `aiSetApiKey`) and saved queries. The old lessons, exercises and scenarios are no longer shown through it; the `sql-server` pack carries them. Extending `SsgApi` means changing `ipc.ts`, the `register(...)` call in `src/main/index.ts`, the `call(...)` entry in `src/preload/index.ts` and the renderer caller.

Exports used by the SQL items (main process):
- `src/main/db/schema.ts`: `ddl(d)`, `seed(d)`, `dropAll(d)`. `src/main/db/pglite.ts`: `pgInit(dir?)`, `pgReady()`, `pgQuery(sql)`, `pgReset()`. `src/main/db/mssql.ts`: `msConnect(cfg)`, `msQuery(sql)`, `msReset()`, `msState()`. `src/main/db/registry.ts`: `dbStatus()`, `dbConnectMssql(cfg)`, `dbUse(d)`, `dbReset()`, `runQuery(sql)`, `activeDialect()`.
- `src/main/services/grader.ts`: `grade(exerciseId, sql)`: runs the learner's SQL and the canonical `solution[activeDialect]`, compares column count, row count and values (case-insensitive names, tolerance 0.005, order only if `orderMatters`).
- `src/main/engine/registry.ts`: `aiStatus()`, `aiUse(id)`, `aiSetApiKey(provider, key)`, `complete(system, user, timeoutMs?)`.

### Practice schema (same names on both engines)
Warehouses, Customers (25, Nordic-heavy), Products (30), Inventory, Orders (60, 2026), OrderLines (160), Invoices (45), with plain INT keys and explicit ids in the seed. Identifiers are unquoted PascalCase (PostgreSQL folds to lower case; the grader compares column names case-insensitively). The seed deliberately contains anomalies the scenarios rely on: customers without orders, failed and pending syncs, invoices that do not match their order lines, a shipped order with no invoice, a duplicate customer, NULL emails, an order with no lines, never-ordered products, inventory below reorder level, an order line priced differently from the product, an invoice paid before it was issued. See `src/main/db/schema.ts` for the exact rows. "Today" in the seed is 2026-12-01.

## 3. Test-only switches
`STUDY_FAKE_LLM=1` makes `engine/registry.ts` use `study/fakeLlm.ts` (deterministic, schema-valid replies, reports itself as the engine "Test engine (fake)"). `SSG_USERDATA=<dir>` points userData at a throwaway folder. Nothing in the app sets either.
