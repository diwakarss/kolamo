# HANDOVER: Payirchi on a Windows laptop

State at handover (branch `packs`): `npm run typecheck` clean, `npx vitest run` green, `npx electron-vite build` and `npm run build:web` succeed. The real Electron app has been **launched and driven headlessly on Linux** (see section 9 for exactly what that covered). It has **not** been run on Windows, no T-SQL has run on a real SQL Server, and the AI engines have not been exercised against the real Claude Code CLI, Anthropic API or Ollama (a scripted fake engine stood in).

## 1. Update your existing clone and run it (Windows, PowerShell)

You already have a clone of the `sql-server-guide` repository. From inside it:

```powershell
git status                      # commit or stash anything you changed locally first
git fetch origin
git checkout packs              # the branch with the pack system
git pull origin packs
node --version                  # v20 or v22
npm install                     # also fetches the Electron binary; re-run it, dependencies changed
npm run typecheck               # expect no errors
npm test                        # expect all test files pass (one file with live SQL Server tests is skipped)
npm run dev                     # opens the app with hot reload
```

Do not use a different folder or a fresh clone to "start clean": your progress is not in the repository, it is in `%APPDATA%\sql-server-guide` and the app finds it there (section 3).

To try the app without touching your real data, point it at a throwaway profile first:
```powershell
$env:SSG_USERDATA="C:\temp\payirchi-test"; npm run dev
```

Build an installer (unsigned, per-user, no admin prompt):
```powershell
npm run build:win               # -> dist-installers\Payirchi-0.1.0-win-x64.exe
```
Windows SmartScreen will say "Windows protected your PC": More info, then Run anyway. If you still have the old "SQL Server Guide" installed, uninstall it first or you will have two apps pointing at the same data folder.

## 2. First-run checklist (tick as you go; write down anything that fails)

- The window opens with the title and sidebar "Payirchi"; first launch shows a three-step welcome. Skip it or step through it.
- **Library** lists two packs: *SQL Server for support engineers* (50 lessons, 76 items) and *Supporting AI and developer tools* (36 lessons, 206 items). Your old SQL progress shows on the first pack (section 3).
- **Learn**: open a lesson, tick "I've checked this" / mark as read; a diagram renders in lessons that have one.
- **Practise**: answer one item of each kind: flash card (Show answer, then grade yourself), multiple choice, ordering (drag or Alt + arrow keys), and in the SQL pack a SQL item (write a query, Check answer).
- **Review**: "Start review" works and shows the next due card.
- **SQL pack, Sandbox tab**: run `SELECT COUNT(*) FROM Customers` (the result is 25; the banner says the practice engine is PostgreSQL).
- **Settings**: theme switch, daily goal, AI engines card, "Open data folder".
- **Pack Studio** (rail, "Pack Studio"): brief, "Draft outline", edit, "Write the pack" once an AI engine is connected (section 4).
- Close and reopen: progress, notes and the theme persist.

## 3. Your existing SQL progress and where data lives

Everything is stored in `%APPDATA%\sql-server-guide`: `settings.json`, `progress.json` (the old SQL trainer's progress), `saved queries`, `pgdata\` (the PGlite practice database), plus the new `packs\`, `progress\`, `interviews\`, `private\` (notes and stories) and `stats.json`.

**How the old progress carries over.** The first time the `sql-server` pack's progress is read, the app imports the old `progress.json`: every completed exercise becomes an attempted, passed item (full score, scheduled for review tomorrow) and every read lesson is marked read. Ids that no longer exist are ignored. The old file is never modified or deleted. After that the pack uses its own `progress\sql-server.json`; "Reset progress" on the pack clears that file and does not re-import. This is covered by `test/study-userdata.test.ts`. Your PGlite database and AI settings (engine choice, API key, Claude binary path) are untouched; the new settings are stored under a `study` key in the same `settings.json`.

**The folder name is pinned.** Electron derives the data folder from the app name. The package name is `sql-server-guide` and `productName` in `electron-builder.yml` is `Payirchi`; in a packaged build the runtime app name is still `sql-server-guide` (verified on a Linux package), so dev, packaged and old builds all use the same folder. To make that independent of any future change, `src/main/index.ts` sets `userData` explicitly to `<appData>\sql-server-guide` (`src/main/userData.ts`). I did not rename `name`, add `productName` to `package.json`, or change `appId`.

**If you ever rename the product's identifiers** (`package.json` name, `appId`, the pinned folder), you must migrate first, otherwise the learner appears to lose everything: (1) quit the app; (2) rename or copy `%APPDATA%\sql-server-guide` to the new folder, including `pgdata\`; (3) change `USER_DATA_FOLDER` in `src/main/userData.ts` to the new name; (4) update `test/study-userdata.test.ts`; (5) note that a changed `appId` makes Windows treat the installer as a different app (uninstall the old one). A rename of only the display name (`APP_NAME`, `productName`) moves nothing.

If your real data is not where you expect (for example an old packaged build wrote somewhere else), look in `%APPDATA%` for a folder containing `progress.json` and either copy its contents into `sql-server-guide` or set `SSG_USERDATA` to it.

## 4. Connecting an AI engine

AI is needed only for grading explain and diagnose answers, the tutor, mock interviews and Pack Studio. Everything else works without it. Settings, "AI engines" shows the three options and their health:

- **Claude Code CLI (your subscription)**: install Claude Code (`npm install -g @anthropic-ai/claude-code` or the native installer), run `claude` once in a terminal and sign in. Settings should show "Claude Code <version>". The app runs `claude -p` with the prompt on stdin from a temp folder. GUI apps do not inherit your shell PATH: if it is not found, set `SSG_CLAUDE_BIN=C:\Users\<you>\AppData\Roaming\npm\claude.cmd` (or `claudeBin` in `settings.json`).
- **Anthropic API key**: paste it in Settings; it is encrypted with Windows DPAPI via Electron `safeStorage`. The model id is the `ANTHROPIC_MODEL` constant in `src/main/engine/apiAnthropic.ts`; confirm it is valid for your account.
- **Ollama**: install Ollama for Windows and `ollama pull qwen3:8b` (the app picks `gpt-oss:20b` at 30 GB+ RAM, `qwen3:8b` at 16 GB+, else `llama3.2:3b`; override with `localModel`). It must listen on `127.0.0.1:11434`.

Timeouts: grading, interviews and tutor calls are allowed 180 s, Pack Studio generation calls 600 s (`src/main/study/llm.ts`). Through the Claude Code CLI a call takes roughly 40 to 90 s, so a quick pack is about 10 calls (7 to 15 min), a standard one about 25 (17 to 38 min), a deep one about 51 (34 to 77 min). The outline step shows the estimate for your own outline.

Test it: open an explain item, type an answer, "Submit for grading" should show per-point verdicts; start a mock interview; ask the tutor for a hint (it must not paste the graded solution). Then stop the engine and confirm you get a readable message and can still self-score (an AI failure is never recorded as a grade).

## 5. Pack Studio, in practice

Describe what you want to learn, optionally paste a job posting or notes and add a few page addresses (the app fetches them itself; private and local addresses are refused). Check the outline, press "Write the pack", and keep working: the library card shows progress and the jobs tray (bottom of the sidebar) lists steps. Everything the AI writes is marked *Unverified*; open the lesson, read the pages it cites and tick "I've checked this". Sources are limited to pages that were actually fetched, and "Check sources" re-tests every link.

## 6. Connecting a real SQL Server on Windows

The app connects through `src/main/db/mssql.ts`. It creates the database (default `SqlGuide`) if missing and seeds the 7 practice tables if
`dbo.Customers` does not exist. The chosen driver depends on the auth mode.

### 3a. Install SQL Server
Pick one:
- **SQL Server 2022 Express** (full instance, TCP): download "Express" from Microsoft, choose Basic install. Install SSMS or Azure Data Studio if you want a GUI to compare results.
- **LocalDB** (lightweight, Windows auth only, no TCP): installed by the Express installer's "Download Media > LocalDB" or via the SqlLocalDB MSI. Check with `sqllocaldb info` (the instance is usually `MSSQLLocalDB`; start it with `sqllocaldb start MSSQLLocalDB`).

### 3b. Route 1: SQL login over TCP (default driver, works with the stock install)
This uses the pure-JS `tedious` driver that ships with `mssql`; nothing native to build.
1. Open SQL Server Configuration Manager: SQL Server Network Configuration > Protocols for SQLEXPRESS > **TCP/IP = Enabled**.
   Either start the **SQL Server Browser** service (lets `localhost\SQLEXPRESS` resolve the dynamic port) or set a fixed port: TCP/IP Properties > IP Addresses > IPAll: clear "TCP Dynamic Ports", set "TCP Port" = 1433.
2. Restart the "SQL Server (SQLEXPRESS)" service.
3. Enable mixed mode: in SSMS, server Properties > Security > "SQL Server and Windows Authentication mode", restart the service. Enable the `sa` login with a password (or create a dedicated login with `dbcreator` so the app can `CREATE DATABASE`).
4. Windows Firewall: allow inbound TCP 1433 only if connecting from another machine. Not needed for localhost.
5. In the app: Settings > SQL Server. Server `localhost\SQLEXPRESS` (or `localhost` with Port 1433), Database `SqlGuide`, auth **SQL login**, user and password. Leave Encrypt off for local dev (the config sets `trustServerCertificate: true`).
   The password is never saved; the non-secret fields are.

### 3c. Route 2: Windows authentication / LocalDB (needs the optional native driver)
`tedious` cannot do Windows auth against LocalDB. The app loads `mssql/msnodesqlv8` lazily when "Windows authentication" is chosen.
```powershell
npm install msnodesqlv8
npx electron-rebuild -f -w msnodesqlv8      # rebuild against Electron's Node ABI (needs VS Build Tools: "Desktop development with C++")
```
Notes: `package.json` has `"rebuild": "electron-rebuild -f -w mssql"`; for this route use the command above (msnodesqlv8 is the native one; `mssql` itself is pure JS). Add `msnodesqlv8` to `dependencies` only if you commit to this route, and add it to `electron-builder.yml` handling (section 6). Server string for LocalDB: `(localdb)\MSSQLLocalDB`. If you run tests/scripts in plain Node (not Electron), do NOT electron-rebuild; use `npm rebuild msnodesqlv8` instead.
When the last connection used Windows auth the app retries it automatically at startup.

### 3d. Verify
1. Settings > Connect. Expect the pill "Connected - SqlGuide" and the practice-engine switch to SQL Server. Run `SELECT COUNT(*) FROM Orders` in the Playground: 60.
2. Run the whole content check (section 4) with the same credentials.
3. Anything failing: first look at the exact SQL Server message (error text includes `Msg <number>, line <n>`), fix the T-SQL in `src/main/corpus/*`, re-run.

## 7. One-command T-SQL content verification

`test/mssql.live.test.ts` (skipped unless `SSG_MSSQL_SERVER` is set). It connects, **resets** the target database (default `SqlGuideVerify`, separate from your `SqlGuide`),
then checks: (1) seed row counts equal PGlite's; (2) for every exercise and scenario, `solution.mssql` executes on SQL Server and its result equals the PGlite
result under the grader's own `compareResults` (numeric tolerance 0.005, row order only if `orderMatters`); (3) every lesson example (`tsql ?? sql`) executes without error.

PowerShell, SQL login:
```powershell
$env:SSG_MSSQL_SERVER="localhost\SQLEXPRESS"; $env:SSG_MSSQL_USER="sa"; $env:SSG_MSSQL_PASSWORD="<password>"
npm run test:mssql
```
Fixed port: `$env:SSG_MSSQL_SERVER="localhost"; $env:SSG_MSSQL_PORT="1433"`.
LocalDB / Windows auth (needs msnodesqlv8 built for plain Node):
```powershell
$env:SSG_MSSQL_SERVER="(localdb)\MSSQLLocalDB"; $env:SSG_MSSQL_TRUSTED="1"
npm run test:mssql
```
Other variables: `SSG_MSSQL_DATABASE`, `SSG_MSSQL_ENCRYPT=1`. Each failing test name is the exercise/lesson id, and the assertion message carries the grader's explanation
(for example "Wrong number of rows" or "values do not match, first difference at row 3"). Two kinds of failure are expected to need human judgement:
a genuine T-SQL error (fix `solution.mssql` / `tsql`), or a legitimate PG/T-SQL semantic difference such as integer division or rounding (decide which engine is right, align both solutions and the prompt text).
Lesson examples that create `dbo.GetOpenOrders` / `dbo.OrdersByStatus` leave those procedures behind in the verify database; harmless.

## 8. Building the Windows installer

```powershell
npm run build:win      # electron-vite build + electron-builder --win --x64 -> dist-installers\Payirchi-0.1.0-win-x64.exe
```
Config: `electron-builder.yml` (appId `com.diwakar.sql-server-guide`, NSIS one-click per-user, `asar: false`, no publish or auto-update). Verified on Linux with `electron-builder --linux dir`: the package contains `out/main`, `out/preload`, `out/renderer`, `resources/packs/ai-devtools-support`, and does NOT contain `content-build/` or the `out/web` preview. Known pitfalls:
- **asar is off on purpose**: PGlite reads its WASM/data files from `node_modules` at runtime and `mssql`/`tedious` are loaded from `node_modules`. Do not turn asar on without `asarUnpack` for `@electric-sql/pglite`.
- **node_modules is shipped whole** (`files: node_modules/**`), so the installer is large (the Linux unpacked build is about 400 MB). Keep runtime libraries in `dependencies`; electron-builder prunes `devDependencies`.
- **Native modules**: `npmRebuild: false`. `mssql` is pure JS; only the optional Windows-auth route needs `msnodesqlv8` (section 6).
- **SmartScreen** shows a warning for the unsigned installer. **No icon**: `build/` is empty, so the default Electron icon is used; add `build/icon.png` (512 px or more) and `build/icon.ico`.
- First launch of the installed build is unverified on Windows: check the welcome screen, the two packs in the Library and the SQL sandbox, not only `npm run dev`.

## 9. What was verified here and what was not

**Verified on Linux, in this repository:**
- `npm run typecheck`, `npx vitest run`, `npx electron-vite build`, `npm run build:web`.
- The real main-process services end to end (`test/study-e2e.test.ts`): both built-in packs and their counts, every item type answered (including an SQL item graded against PGlite with its own solution), AI-grading failure not recorded, interviews, Pack Studio (outline, generate, extend, more items, regenerate, verify sources), manual editing, duplicate, export and import round trip with private notes excluded, read-only enforcement, deletion cleaning up progress, interviews and notes. The LLM, `fetch` and Electron dialogs were faked.
- Mock and real `StudyApi` expose the same methods and return the same result shapes (`test/contract-parity.test.ts`).
- The **real Electron 33 app** launched under Xvfb from the sources, and again from an `electron-builder --linux dir` package, driven with Playwright and a scripted fake AI engine (`STUDY_FAKE_LLM=1`, `scripts/smoke-electron.cjs`): welcome screen, library with both packs and correct counts, open a pack, read a lesson and mark it read, answer a multiple-choice, a flash-card and an AI-graded explain item, start a review, SQL sandbox query on PGlite, an SQL item graded through the real `answer()`, Pack Studio brief to outline to a generated tiny pack that validates, Settings, command palette, and closing the window during a live interview (the app asks, stays open on "Keep working", exits on "Close anyway"). No renderer errors were logged.
- The legacy progress import and the pinned data folder (`test/study-userdata.test.ts`; the packaged app's resolved `userData` was checked).
- The web preview in light and dark at 1440x900 and 1100x700: every screen and main state was screenshotted and reviewed.

**NOT verified (needs you, on Windows):**
- Anything on Windows: the NSIS installer, SmartScreen, DPAPI key storage, `.cmd` shims for the Claude CLI, file dialogs for import and export, printing the reference sheet to PDF, high-DPI scaling.
- The three real AI engines. Prompt quality and JSON compliance with a real model, real call times, and whether 600 s is enough on your machine.
- Pack Studio fetching real web pages (tests use a fake `fetch`); site-specific quirks, paywalls, JavaScript-only pages.
- Real SQL Server: all `solution.mssql` and `tsql` content (section 7), Windows authentication.
- Visual polish on a real display (screenshots were taken at 1440x900 and 1100x700 in headless Chromium and under Xvfb).
- Long-running behaviour: generating a deep pack, cancelling mid-way, closing the app during a job (jobs are in memory and are lost on quit; a half-written pack stays in the library with whatever was written, and you can delete it or extend it).

## 10. Known limitations

- Unfinished mock interviews survive a reload and an app restart (they are stored on disk and resumed with `getInterview`); the self-scoring step for interviews run without an AI engine keeps its draft only for the browser session.
- Jobs are held in memory: quitting the app cancels a running Pack Studio job; what was already written is kept.
- One Pack Studio job runs at a time; others queue.
- `sql` items in an imported pack are not graded automatically (only the built-in SQL pack has a grader behind it); they fall back to self-checking.
- Built-in packs are read-only; duplicate to edit. `verified` ticks on built-in lessons are stored separately in your data folder.
- The lint script is a stub; no end-to-end test runs in CI (the Electron smoke test is a manual script).
- `npm audit` reports findings from the electron-builder dev tree; review before distributing anything beyond yourself.
- The Windows-auth SQL route (`msnodesqlv8`) is untested.

## 11. Known risks in the SQL content (from the original build)

These come from the original SQL trainer build and are unchanged by the pack system; they still apply to the `sql-server` pack.

1. **All `solution.mssql` and `tsql` strings are unexecuted.** The static scan only rules out Postgres-only syntax. Constructs I consider riskiest:
   - `ex-window-12` (islands via `DATEADD(day, -CAST(ROW_NUMBER() OVER ... AS INT), OrderDate)` then `GROUP BY` the computed column in a CTE) and `ex-cte-03`/`sub-recursive` (recursive CTE type matching: anchor `CAST('2026-01-01' AS DATE)` vs `DATEADD(month, 1, MonthStart)`; T-SQL requires identical types, DATEADD on DATE returns DATE so it should be fine).
   - `ex-window-10`, `ex-window-08`, `ex-aggregation-07`, `ex-window-11`, `ex-cte-06`: `ROUND(100.0 * x / y, 2)` and `AVG(DECIMAL)` produce different scale/precision on T-SQL (decimal(38,6)) vs Postgres numeric; the grader tolerance 0.005 should absorb it, but a 3rd-decimal rounding edge could flip a value.
   - `ex-dates-*`, `ex-cte-05`, `sc-ageing-01`: `DATEDIFF(day, a, b)` counts midnight boundaries (fine for DATE columns); results equal Postgres date subtraction only because all columns are DATE.
   - `win-topn#3` (`CROSS APPLY`), `mod-merge#1` (`MERGE ... WITH (HOLDLOCK)`), `mod-output-rowcount#1` (`OUTPUT inserted/deleted` without INTO, allowed), `mod-transactions#2` (`THROW;` inside CATCH, `SET XACT_ABORT ON`), `perf-blocking#*` and `perf-isolation#*` (DMVs: need `VIEW SERVER STATE`; `DBCC OPENTRAN`/`USEROPTIONS` permissions), `found-server-instance#3` (hard-codes `SqlGuide.dbo.Customers`: fails if the database is named differently, e.g. `SqlGuideVerify` in the live test).
   - `perf-sniffing#3` calls `sp_recompile 'dbo.OrdersByStatus'`, which only works if `perf-sniffing#2` ran first (order-dependent).
   - T-SQL SELECT results with `PRINT` (e.g. `mod-output-rowcount#2`, `ss-procs-flow#2`) return no grid: the output goes to the messages channel, which the app does not show. The live test only asserts "no error".
2. **Connection pool vs session state.** `msQuery` uses a pooled `request()` per batch. `#temp` tables, `DECLARE`d variables, `SET` options and an unterminated `BEGIN TRANSACTION` do not persist across separate Run clicks and an open transaction can leak onto a pooled connection. Lesson examples were written to be self-contained within one batch; user experiments may surprise. A dedicated single connection per session would fix it.
3. `msQuery` splits only on `GO` lines (regex), so a `GO` inside a block comment or string would split wrongly.
4. **Grader and SQL Server**: `checkGradable` rejects `INTO`, `EXEC`, `CREATE` anywhere in the (comment/string-stripped) text, which also rejects a column or alias literally named like a keyword (the check is whole-word, so `CreatedAt` is fine). A leading `;WITH` is accepted (fixed in integration; it was rejected before). Multi-statement answers are rejected by design.
5. **mssql result typing**: `msQuery` uses `arrayRowMode` and `recordset.columns`; if a result has duplicate or unnamed columns the names may come back empty. `registry.toCell` converts DATE values to `YYYY-MM-DD` only when the time part is exactly midnight UTC, so a DATETIME at midnight would render as a date too.
6. **Windows auth path**: `import(/* @vite-ignore */ 'mssql/msnodesqlv8')` with a variable specifier is resolved at runtime from the unbundled main; unverified under electron-vite output and packaged builds.
7. **AI engines**: `claude -p` flags and `.cmd` shim spawning were written from docs, not tested; `ANTHROPIC_MODEL` value is unverified for API accounts; timeouts are 120 s (CLI), 180 s (API), 300 s (Ollama) with no cancel button; Ollama health check matches by model-name prefix.
8. **Auto-reconnect** at startup happens only for Windows-auth configs (SQL passwords are never stored), so a SQL-login user reconnects manually each launch.
9. **Content correctness** was checked only on PGlite (Postgres semantics): row counts and anomaly scenarios are asserted by tests, but explanations (`explainMd`, lesson prose) were not proofread against T-SQL behaviour.
