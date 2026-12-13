# Build contracts (read first)

Stack mirrors `/home/user/diwakarss/takshashila-pgp-guide` (read-only reference; copy patterns, not branding).
Types: `src/shared/ipc.ts` is frozen. Do not edit it; report needed changes instead.
Do NOT run git commands. Only touch the files you own.

## Practice schema (same names on both engines; plain INT keys, explicit ids in seed)
- Warehouses(WarehouseID PK, Name, City, Country)
- Customers(CustomerID PK, Name, Country, Segment ['Wholesale','Retail','Manufacturing'], CreditLimit DECIMAL(12,2), Email NULLable, CreatedAt DATE)
- Products(ProductID PK, SKU UNIQUE, Name, Category, UnitPrice DECIMAL(12,2), Discontinued INT 0/1)
- Inventory(WarehouseID FK, ProductID FK, QtyOnHand INT, ReorderLevel INT, PK(WarehouseID,ProductID))
- Orders(OrderID PK, CustomerID FK, WarehouseID FK, OrderDate DATE, Status ['Open','Shipped','Invoiced','Cancelled'], SyncStatus ['Synced','Pending','Failed'], SyncedAt DATE NULLable)
- OrderLines(OrderLineID PK, OrderID FK, ProductID FK, Qty INT, UnitPrice DECIMAL(12,2))
- Invoices(InvoiceID PK, OrderID FK, Amount DECIMAL(12,2), IssuedDate DATE, PaidDate DATE NULLable)
Sizes: 4 warehouses, ~25 customers (Nordic-heavy: Sweden, Norway, Denmark, Finland, Germany), ~30 products, ~60 orders across 2026, ~160 order lines, ~45 invoices.
Deliberate anomalies the seed MUST contain (scenarios rely on them): 3 customers with no orders; 2 orders with SyncStatus='Failed' and 3 'Pending' older than 7 days before 2026-12-01; 2 invoices whose Amount <> SUM(Qty*UnitPrice) of the order; 1 Shipped order with no invoice; 1 duplicate customer (same Name+Country, different ID); 2 customers with NULL Email; 1 order with no lines; 2 products never ordered; 3 inventory rows below ReorderLevel; 1 order line whose UnitPrice differs from Products.UnitPrice; 1 invoice paid before issued.
Identifiers are unquoted PascalCase in all SQL (Postgres folds to lowercase; result column names are compared case-insensitively).

## Module exports (main process)
- `src/main/db/schema.ts`: `ddl(d: Dialect): string[]`, `seed(d: Dialect): string[]`, `dropAll(d: Dialect): string[]`
- `src/main/db/pglite.ts`: `pgReady(): Promise<void>`, `pgQuery(sql): Promise<QueryResult[]>`, `pgReset(): Promise<void>`
- `src/main/db/mssql.ts`: `msConnect(cfg): Promise<void>` (creates database + schema if missing), `msQuery(sql): Promise<QueryResult[]>`, `msReset(): Promise<void>`, `msState()`
- `src/main/db/registry.ts`: `dbStatus()`, `dbConnectMssql(cfg)`, `dbUse(d)`, `dbReset()`, `runQuery(sql)`, `activeDialect()`
- `src/main/services/grader.ts`: `grade(exerciseId, sql): Promise<GradeResult>` (runs user SQL and canonical solution on the active engine inside the practice DB, compares columns count + rows; case-insensitive column names; numeric tolerance 0.005; row order only if orderMatters)
- `src/main/corpus/lessons.ts`: `export const LESSONS: Lesson[]`; `src/main/corpus/cheatsheet.ts`: `export const CHEATSHEET: CheatRow[]`
- `src/main/corpus/exercises.ts`: `export const EXERCISES: Exercise[]` (kind 'exercise'); `src/main/corpus/scenarios.ts`: `export const SCENARIOS: Exercise[]` (kind 'scenario')
- `src/main/engine/*`: `aiStatus()`, `aiUse(id)`, `aiSetApiKey(provider,key)`, `complete(system: string, user: string): Promise<string>`
- `src/main/services/tutor.ts`: `tutorAsk(req): Promise<TutorReply>`; `src/main/services/store.ts`: settings, saved queries, progress as JSON in `app.getPath('userData')`
- `src/main/index.ts` registers `ipcMain.handle('ssg:<method>')` for every `SsgApi` method; `src/preload/index.ts` exposes `window.ssg`.
