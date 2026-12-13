# HANDOVER: taking SQL Server Guide over on a Windows 11 laptop

> **Update 2026-12-13 (Windows 11, SQL Server 2022 Express, SQL login on `localhost:1433`).** Done: P0 items 1 to 3
> (app launched and smoke-tested on both engines; `npm run test:mssql` passes 230 of 230; UI connect creates and seeds
> `SqlGuide`). The only content fix needed was `found-server-instance#3` (hard-coded `SqlGuide.dbo`; the live test now
> substitutes its own database name). Also done: Claude Code tutor engine answers a hint without leaking the solution;
> `npm run build:win` produces the installer and the packaged build starts and connects; screenshots are in
> `docs/screenshots/`. Still open: running the installer end to end, Windows auth / LocalDB (P1 item 4), API-key and
> Ollama engines, icons, and everything under P2. New small issues seen: the top bar says "AI: not connected" until an
> engine is picked in Settings even when one is available; the Settings connect form does not prefill the last-used
> connection.

State at handover: code compiles (`npm run typecheck`), 510 unit/content tests pass on PGlite, `npx electron-vite build` succeeds.
The app has **never been launched** (the build sandbox had no Electron binary or display) and **no T-SQL has ever run on a real SQL Server**.
Your job, in order: run it, connect SQL Server, prove the T-SQL content, ship an installer.

## 1. Prerequisites and exact commands

1. Install Node.js LTS (22.x) from nodejs.org, and Git. Open PowerShell in the repo folder.
2. Install and start:
   ```powershell
   node --version          # v20 or v22
   npm install             # downloads the Electron binary (~100 MB) as normal on Windows
   npm run typecheck       # expect no output errors
   npm test                # expect: 5 files passed, 1 skipped (live SQL Server), 510 passed, 230 skipped
   npm run dev             # launches the Electron window with hot reload
   ```
3. If `npm install` fails on the Electron download, set `ELECTRON_MIRROR` or retry on another network; if it fails for `msnodesqlv8`
   you did not ask for it yet (it is NOT in package.json, see section 3).
4. App data lives in `%APPDATA%\sql-server-guide` (settings, saved queries, progress, `pgdata\` for the PGlite database).
   Set `SSG_USERDATA=C:\temp\ssg-test` before `npm run dev` for a throwaway profile.

## 2. First-run smoke test checklist

Tick each; note failures under section 7.

- **Window and shell**: window opens, sidebar shows Learn / Playground / Exercises / Scenarios / Reference / Settings, top bar shows the engine pill "Practice engine (Postgres)". Dark/light/system theme switch works (Settings). No red errors in DevTools (Ctrl+Shift+I) console.
- **Learn**: modules list in the sidebar (10 modules, 50 lessons); open a lesson, markdown renders (tables, code blocks); diagrams render for lessons that have one (schema, join-inner/left/full/anti, query-order, window); an example's Run button executes and shows a grid; "open in Playground" moves the SQL; marking a lesson read updates progress.
- **Playground**: CodeMirror editor with SQL highlighting; Ctrl+Enter runs; multi-statement script returns multiple grids; a syntax error shows an error banner (not a crash); Copy CSV works; save, rename, load and delete a saved query; engine toggle is disabled or errors politely when SQL Server is not connected.
- **Exercises**: list filters by level/topic; open one, write the answer, "Check" passes with the sidebar tick; deliberately wrong answer gives a useful message (wrong columns, wrong rows, wrong order); hint and reveal work; typing `DELETE ...` is refused as ungradable.
- **Scenarios**: same board as Exercises; open `sc-sync-01` and confirm the ticket text matches the data returned by the solution.
- **Reference**: cheat sheet table (T-SQL vs Postgres columns), search/filter, the schema diagram.
- **Settings**: DB connect card, AI card, Appearance, Progress counts, **Reset progress** (confirm dialog, counts go to 0; it uses the new `resetProgress` IPC), Reset practice data button (re-seeds the active engine).
- **Persistence**: close and reopen the app; progress, saved queries and (PGlite) data persist; "Reset practice data" restores the seed.

## 3. Connecting a real SQL Server on Windows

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

## 4. One-command T-SQL content verification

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

## 5. AI tutor setup and testing

The tutor panel (button in the top bar) calls `tutorAsk`. Settings > AI lists three engines and their health.
- **Claude Code CLI (uses your Claude subscription)**: install per Anthropic's docs (`npm install -g @anthropic-ai/claude-code` or the native installer) and run `claude` once in a terminal to sign in. Settings should then show "Claude Code <version>". The app runs `claude -p` with the prompt on stdin from a temp directory. If the app cannot find it (GUI apps do not inherit your shell PATH), set the binary via env `SSG_CLAUDE_BIN=C:\Users\<you>\AppData\Roaming\npm\claude.cmd` or the `claudeBin` setting in `settings.json`. `.cmd` shims are spawned with `shell:true`.
- **API key**: paste an Anthropic API key in Settings. It is encrypted with Electron `safeStorage` (DPAPI on Windows). The model id is the `ANTHROPIC_MODEL` constant in `src/main/engine/apiAnthropic.ts` ('claude-sonnet-5-5'); confirm it is a valid id for your account.
- **Ollama**: install Ollama for Windows, then `ollama pull qwen3:8b` (the app picks `gpt-oss:20b` at 30 GB+ RAM, `qwen3:8b` at 16 GB+, else `llama3.2:3b`; override with `localModel` in `settings.json`). Ollama must be on `127.0.0.1:11434`.
Test: choose an engine, open the tutor on an exercise, ask "give me a hint". It must NOT paste the full solution. Then ask "reveal the solution" and check it does. Force an SQL error in the Playground and use "ask tutor about this error". Disconnect (stop Ollama, or `SSG_DEV_FAKE_MISSING=claude`) and confirm the panel shows a readable message rather than hanging (timeouts are 2 to 5 minutes, see risk list).

## 6. Building the Windows installer

```powershell
npm run build:win      # electron-vite build + electron-builder --win --x64 -> dist-installers\SQL-Server-Guide-0.1.0-win-x64.exe
```
Config: `electron-builder.yml` (appId `com.diwakar.sql-server-guide`, NSIS one-click per-user, `asar: false`, no publish/auto-update). Known pitfalls:
- **asar is off on purpose**: PGlite reads its WASM/data files from `node_modules` at runtime, and `mssql`/`tedious` are loaded from `node_modules` (the main bundle externalises them). Do not turn asar on without `asarUnpack` for `@electric-sql/pglite`.
- **node_modules is shipped whole** (`files: node_modules/**`): the installer will be large (hundreds of MB unpacked, PGlite plus dev-only packages that electron-builder prunes only if they are in `devDependencies`; keep runtime libs in `dependencies`). Check the installed size and trim if needed.
- **Native modules**: `npmRebuild: false`. `mssql` is pure JS, so the default route needs no rebuild. If you adopt `msnodesqlv8`, run `electron-rebuild` first (`npx electron-rebuild -f -w msnodesqlv8`) and remove `npmRebuild: false`'s assumption by verifying `node_modules\msnodesqlv8\build\Release\*.node` is in the package.
- **SmartScreen**: the installer is unsigned; Windows shows "Windows protected your PC": More info > Run anyway. Signing needs a code-signing certificate (not set up).
- **No icon**: `build/` is empty, so the default Electron icon is used. Add `build/icon.png` (512x512 or larger) and `build/icon.ico`.
- First launch of a packaged build: confirm the preload is found (`out\preload\index.cjs` path in `src/main/index.ts`), that PGlite seeds (Learn runs examples), and that SQL Server connect works from the installed app, not just from `npm run dev`.
- macOS: `npm run build:mac` builds an arm64 dmg; untested.

## 7. Prioritised TODO (unverified or unfinished)

P0 (blocks "it works"):
1. Launch the app and run the section 2 checklist. Nothing in `src/renderer` has been rendered. Fix whatever breaks.
2. Run `npm run test:mssql` against real SQL Server and fix every failure in `src/main/corpus/exercises.ts`, `scenarios.ts`, `lessons.ts`. Highest-risk T-SQL is listed in section 8.
3. Connect from the UI (SQL login route first), confirm `msConnect` creates the database and seeds (`src/main/db/mssql.ts`, `src/main/db/schema.ts` `ddl('mssql')`/`seed('mssql')`; the mssql DDL and the large multi-row INSERT statements have never run).

P1:
4. Windows auth / LocalDB route: `msnodesqlv8` install, rebuild, and the connection string in `buildConfig` (`driver: 'msnodesqlv8'`, `trustedConnection`) are untested. If `mssql/msnodesqlv8` resolution fails under the bundled ESM main, adjust `loadDriver`.
5. AI engines end to end (section 5); tutor never leaking solutions; behaviour on timeouts.
6. Build the installer, install it on a clean user, repeat the smoke test (section 6).
7. Add `build/icon.png` and `build/icon.ico`; take screenshots into `docs/screenshots/` and link them from README.md.

P2:
8. Persistent PGlite data is created once; if `src/main/db/schema.ts` seed changes, existing users must press "Reset practice data" (no schema version check). Consider storing a seed version.
9. `README`, `package.json` author/licence metadata are placeholders for a private project (licence is MIT per LICENSE).
10. 26 `npm audit` findings come from dev tooling (electron-builder tree); review before distributing anything.
11. Bundle size warning: renderer chunk is about 1.7 MB (CodeMirror + react-markdown); optional code splitting.
12. Playwright/Electron end-to-end tests (the reference app keeps a `vitest.e2e.config.ts`); none exist here.
13. Lint is a stub (`npm run lint`).

## 8. Known risks from the build agents (concrete)

Six agents wrote disjoint parts in parallel without compiling. The integration pass fixed typing, wiring and content issues (below), but these remain:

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
10. Renderer UI never executed: layout, keyboard shortcuts, CodeMirror theming, diagram SVGs, and the tutor panel are compile-checked only.

### Integration changes already made (so you do not redo them)
- Added `resetProgress(): Promise<Progress>` to `SsgApi`, wired in main (`store.resetProgress`), preload, and a Settings "Reset progress" button with `window.confirm`.
- Preload `call` helper retyped so it type-checks against `SsgApi`; duplicate `Window.ssg` declaration removed (single one in `src/preload/index.d.ts`).
- `dbConnectMssql` handler only persists the connection config when the connect actually succeeded.
- Grader accepts a leading `;` before `WITH` (T-SQL habit; test added in `test/grader.test.ts`).
- Seed: the invoice of OrderID 35 is now unpaid, so scenario `sc-customer-03` (NULL-email customers who owe money) returns a row (it returned none before). Header comment in `schema.ts` updated.
- Lesson `win-dedupe#4` T-SQL example now deletes from a temp-table copy (deleting the duplicate customer directly violates the Orders foreign key).
- Removed unused `electron-updater` and `yaml`; added `@types/mssql`, `vitest.config.ts`, `electron-builder.yml`, `test/content.test.ts`, `test/pglite-persist.test.ts`, `test/mssql.live.test.ts`; `license` set to MIT to match `LICENSE`.
