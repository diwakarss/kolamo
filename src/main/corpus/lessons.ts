import type { Lesson } from '../../shared/ipc'

// In bodyMd, a tilde stands in for a backtick (so inline code does not need escaping).
const md = (s: string): string => s.trim().replace(/~/g, '`')

export const LESSONS: Lesson[] = [
  // ───────────────────────── 1. Foundations ─────────────────────────
  {
    id: 'found-server-instance',
    module: '1. Foundations',
    order: 1,
    level: 'basic',
    title: 'Server, instance, database, schema',
    bodyMd: md(`
SQL Server is layered, and half of "I can't connect" tickets are someone confusing the layers.

| Layer | What it is | Example |
|---|---|---|
| Server | The machine (or VM) | ERP-SQL01 |
| Instance | One running SQL Server engine. A machine can host several | ERP-SQL01\\\\SQLEXPRESS, or the default instance ERP-SQL01 |
| Database | A set of files holding tables, views, procedures | SqlGuide |
| Schema | A namespace inside a database. Default is ~dbo~ | ~dbo.Customers~ |

A fully qualified name is ~server.database.schema.object~. Day to day you write ~schema.object~ and the connection decides the database. A wrong "current database" is a classic trap: the query runs fine and returns data, just from the wrong place. Check with ~SELECT DB_NAME()~.

**System databases** you must recognise:
- ~master~: instance-level metadata, logins, the list of databases. Lose it and the instance will not start.
- ~model~: the template every new database is copied from.
- ~msdb~: SQL Agent jobs, schedules, backup history. First stop when "the nightly job did not run".
- ~tempdb~: scratch space for temp tables, sorts, row versions. Recreated on every restart. If it fills the disk, everything slows down.

Do not store anything you care about in the system databases, and never run test updates in ~master~.

**Interview angle:** "What is the difference between an instance and a database?" or "Where would you look for failed backup jobs?" (answer: msdb).
`),
    examples: [
      {
        title: 'Where am I connected?',
        sql: `SELECT current_database() AS DbName, current_schema() AS SchemaName`,
        tsql: `SELECT @@SERVERNAME AS ServerName, DB_NAME() AS DbName, SCHEMA_NAME() AS SchemaName`,
        note: 'Run this first when a result looks wrong: wrong database is a very common cause.'
      },
      {
        title: 'List the tables in this database',
        sql: `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
        tsql: `SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`
      },
      {
        title: 'Fully qualified name',
        sql: `SELECT * FROM public.Customers ORDER BY CustomerID LIMIT 3`,
        tsql: `SELECT TOP (3) * FROM SqlGuide.dbo.Customers ORDER BY CustomerID`,
        note: 'SQL Server uses database.schema.table; Postgres has schema.table only (one database per connection). If you connected to a database with another name, replace SqlGuide with it.'
      }
    ]
  },
  {
    id: 'found-keys-relationships',
    module: '1. Foundations',
    order: 2,
    level: 'basic',
    title: 'Tables, keys and relationships',
    diagram: 'schema',
    bodyMd: md(`
A table is rows (records) and columns (attributes). Two kinds of key hold an ERP database together:

- **Primary key (PK)**: uniquely identifies a row, never NULL. ~Orders.OrderID~ is a PK. A PK can be **composite**: ~Inventory~ is keyed by (WarehouseID, ProductID).
- **Foreign key (FK)**: a column that must match a PK in another table. ~Orders.CustomerID~ points at ~Customers.CustomerID~. The database refuses an order for a customer that does not exist.

Relationships in this practice database:
- Customer 1 -> many Orders. Order 1 -> many OrderLines. Order 1 -> (usually) one Invoice.
- Products <-> Warehouses is many-to-many, resolved by the ~Inventory~ table. That "bridge" pattern is everywhere in ERP.

Why you care in support: to join two tables you need the path of keys between them. To get from a customer to the products they bought: Customers -> Orders -> OrderLines -> Products.

Two traps:
1. A UNIQUE constraint (like ~Products.SKU~) is not the PK, but it also forbids duplicates. NULLs behave differently between engines.
2. FKs are not always declared in real ERP databases. If you find "orphans" (child rows with no parent), the constraint is probably missing. Ask before assuming the data model.

**Interview angle:** "Walk me through how orders, lines and invoices relate" or "How would you find orders with no customer?"
`),
    examples: [
      {
        title: 'Follow a foreign key: orders with their customer',
        sql: `SELECT o.OrderID, o.OrderDate, c.Name AS Customer
FROM Orders o
JOIN Customers c ON c.CustomerID = o.CustomerID
ORDER BY o.OrderID
LIMIT 5`,
        tsql: `SELECT TOP (5) o.OrderID, o.OrderDate, c.Name AS Customer
FROM Orders o
JOIN Customers c ON c.CustomerID = o.CustomerID
ORDER BY o.OrderID`
      },
      {
        title: 'A composite key cannot repeat',
        sql: `SELECT WarehouseID, ProductID, COUNT(*) AS Dupes
FROM Inventory
GROUP BY WarehouseID, ProductID
HAVING COUNT(*) > 1`,
        note: 'Returns no rows: the PK guarantees it. Run this kind of check on tables that lack a PK.'
      },
      {
        title: 'List foreign keys from metadata',
        sql: `SELECT table_name, constraint_name FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' ORDER BY table_name, constraint_name`,
        tsql: `SELECT OBJECT_NAME(parent_object_id) AS TableName, name AS ConstraintName, OBJECT_NAME(referenced_object_id) AS ReferencesTable FROM sys.foreign_keys ORDER BY TableName`
      }
    ]
  },
  {
    id: 'found-data-types',
    module: '1. Foundations',
    order: 3,
    level: 'basic',
    title: 'Data types that matter',
    bodyMd: md(`
Wrong type choices cause silent bugs, so know the common ones.

| Need | Use | Avoid |
|---|---|---|
| Whole numbers | ~INT~, ~BIGINT~ | |
| Money, quantities with fixed decimals | ~DECIMAL(12,2)~ | ~FLOAT~ / ~REAL~ (binary approximations: 0.1 + 0.2 is not exactly 0.3) |
| Text, any language | ~NVARCHAR(n)~ (Unicode, 2 bytes/char) | ~VARCHAR~ if names like "Åre" or "Zürich" must survive |
| Text, ASCII only | ~VARCHAR(n)~ | |
| Date only | ~DATE~ | ~DATETIME~ when no time is needed |
| Date and time | ~DATETIME2(n)~ | old ~DATETIME~ (3 ms rounding, 1753 minimum) |
| Flag | ~BIT~ (0/1/NULL) | |

Details that bite:
- A Unicode literal needs the ~N~ prefix: ~N'Åre'~. Without it the text is converted to the database code page and can turn into ~?~.
- ~DECIMAL(p,s)~: p total digits, s after the point. DECIMAL(12,2) holds up to 9,999,999,999.99. Overflow raises an error; assigning too many decimals rounds.
- ~NVARCHAR(MAX)~ is for big text; do not use it for every column, it cannot be a normal index key.
- Comparing a VARCHAR column to an NVARCHAR value forces an implicit conversion that can stop an index being used (see the SARGability lesson).

**Interview angle:** "Why DECIMAL and not FLOAT for prices?" and "VARCHAR vs NVARCHAR?" Both have a one-sentence answer: exactness, and Unicode.
`),
    examples: [
      {
        title: 'DECIMAL division and scale',
        sql: `SELECT CAST(10 AS DECIMAL(10,2)) / 3 AS Result`,
        tsql: `SELECT CAST(10 AS DECIMAL(10,2)) / 3 AS Result`,
        note: 'Precision of a division result differs by engine (SQL Server gives 3.333333). Cast explicitly if you need a set scale.'
      },
      {
        title: 'Date versus timestamp',
        sql: `SELECT CAST('2026-12-01 13:45:10' AS TIMESTAMP) AS Ts, CAST('2026-12-01 13:45:10' AS DATE) AS D`,
        tsql: `SELECT CAST('2026-12-01 13:45:10' AS DATETIME2(0)) AS Ts, CAST('2026-12-01 13:45:10' AS DATE) AS D`,
        note: 'Casting to DATE drops the time, which is the usual fix for "orders from today" filters.'
      },
      {
        title: 'Unicode text',
        sql: `SELECT 'Åre' AS Town, LENGTH('Åre') AS Chars`,
        tsql: `SELECT N'Åre' AS Town, LEN(N'Åre') AS Chars, DATALENGTH(N'Åre') AS Bytes`,
        note: 'Bytes is 6 for NVARCHAR: two bytes per character.'
      }
    ]
  },
  {
    id: 'found-null-logic',
    module: '1. Foundations',
    order: 4,
    level: 'basic',
    title: 'NULL and three-valued logic',
    bodyMd: md(`
NULL means "unknown", not zero and not empty string. Because of that, a comparison has three outcomes: TRUE, FALSE, UNKNOWN. A WHERE clause keeps only TRUE.

Consequences:
- ~NULL = NULL~ is UNKNOWN, so ~WHERE Email = NULL~ never matches. Use ~IS NULL~ / ~IS NOT NULL~.
- ~Email <> 'x'~ excludes rows where Email is NULL (UNKNOWN is not TRUE). People expect them in the result and are surprised.
- ~NULL + 5~ is NULL. Arithmetic and string concatenation with NULL give NULL (T-SQL ~+~ concat; ~CONCAT()~ treats NULL as empty).
- Aggregates (SUM, AVG, COUNT(col)) skip NULLs; ~COUNT(*)~ counts rows.
- ~NOT IN~ with a NULL in the list returns nothing. See the NULL traps lesson.

Truth table cheat: TRUE AND UNKNOWN = UNKNOWN; FALSE AND UNKNOWN = FALSE; TRUE OR UNKNOWN = TRUE; NOT UNKNOWN = UNKNOWN.

In the practice data, Customers.Email and Orders.SyncedAt are nullable. "Orders that never synced" is ~SyncedAt IS NULL~, not ~= ''~.

Tools: ~COALESCE(a, b)~ picks the first non-NULL, ~NULLIF(a, b)~ returns NULL when they are equal (handy to avoid divide-by-zero).

**Interview angle:** "Why does WHERE col = NULL return nothing?" and "Why does my count of not-equal rows miss some?" Say "three-valued logic" and give the example.
`),
    examples: [
      {
        title: 'The wrong and right NULL test',
        sql: `SELECT
  (SELECT COUNT(*) FROM Customers WHERE Email = NULL) AS WrongWay,
  (SELECT COUNT(*) FROM Customers WHERE Email IS NULL) AS RightWay`,
        note: 'WrongWay is always 0. The seed has 2 customers without an email.'
      },
      {
        title: 'Not-equal drops NULLs',
        sql: `SELECT
  (SELECT COUNT(*) FROM Customers) AS AllCustomers,
  (SELECT COUNT(*) FROM Customers WHERE Email <> 'x@example.com') AS NotEqual,
  (SELECT COUNT(*) FROM Customers WHERE Email <> 'x@example.com' OR Email IS NULL) AS NotEqualOrNull`
      },
      {
        title: 'COUNT(*) versus COUNT(column)',
        sql: `SELECT COUNT(*) AS Rows_, COUNT(Email) AS WithEmail, COUNT(*) - COUNT(Email) AS WithoutEmail FROM Customers`
      }
    ]
  },
  {
    id: 'found-query-order',
    module: '1. Foundations',
    order: 5,
    level: 'intermediate',
    title: 'Logical query processing order',
    diagram: 'query-order',
    bodyMd: md(`
You write SELECT first, but the engine evaluates clauses in a different order:

1. ~FROM~ (and JOINs): build the working set
2. ~WHERE~: filter rows
3. ~GROUP BY~: form groups
4. ~HAVING~: filter groups
5. ~SELECT~: compute expressions and aliases
6. ~DISTINCT~
7. ~ORDER BY~
8. ~TOP~ / ~OFFSET-FETCH~ (LIMIT)

Almost every "why does this error / return that" question is explained by this list:

- **Alias in WHERE fails** (~WHERE Total > 100~ where Total is a SELECT alias): WHERE runs before SELECT, so the alias does not exist yet. Repeat the expression or use a CTE.
- **Alias in ORDER BY works**: ORDER BY runs after SELECT.
- **Aggregate in WHERE fails**: groups do not exist yet. Use HAVING.
- **WHERE vs HAVING**: WHERE filters rows before grouping (cheaper); HAVING filters the aggregated result.
- **Window functions** run at the SELECT step, so you cannot filter on them in WHERE of the same query. Wrap in a CTE (see the window lessons).
- **LEFT JOIN then WHERE on the right table** turns the outer join into an inner join (see the join placement lesson).

The optimizer may physically reorder work, but the result must match this logical order.

**Interview angle:** "In what order does SQL process a query?" is a very common opener. Recite the list and give one consequence, such as the alias rule.
`),
    examples: [
      {
        title: 'Alias works in ORDER BY, not WHERE',
        sql: `SELECT OrderLineID, Qty * UnitPrice AS LineTotal
FROM OrderLines
ORDER BY LineTotal DESC
LIMIT 5`,
        tsql: `SELECT TOP (5) OrderLineID, Qty * UnitPrice AS LineTotal
FROM OrderLines
ORDER BY LineTotal DESC`,
        note: 'Writing WHERE LineTotal > 100 here would fail: repeat Qty * UnitPrice > 100 instead.'
      },
      {
        title: 'WHERE first, then GROUP, then HAVING',
        sql: `SELECT CustomerID, COUNT(*) AS OpenOrders
FROM Orders
WHERE Status = 'Open'
GROUP BY CustomerID
HAVING COUNT(*) >= 2
ORDER BY OpenOrders DESC, CustomerID`
      },
      {
        title: 'Filter on an alias via a CTE',
        sql: `WITH Lines AS (
  SELECT OrderLineID, OrderID, Qty * UnitPrice AS LineTotal FROM OrderLines
)
SELECT * FROM Lines WHERE LineTotal > 500 ORDER BY LineTotal DESC`
      }
    ]
  },

  // ───────────────────────── 2. Selecting and filtering ─────────────────────────
  {
    id: 'sel-basics',
    module: '2. Selecting and filtering',
    order: 6,
    level: 'basic',
    title: 'SELECT, aliases and DISTINCT',
    bodyMd: md(`
~SELECT~ lists the columns or expressions you want; ~FROM~ says where they come from.

- Prefer an explicit column list over ~SELECT *~ in anything saved or shared: ~*~ breaks when columns are added and pulls data you do not need. ~SELECT *~ is fine for a quick look.
- **Column alias**: ~Qty * UnitPrice AS LineTotal~. Always use ~AS~ so a missing comma does not silently turn a column into an alias (~SELECT OrderID OrderDate~ gives one column called OrderDate!).
- **Table alias**: ~FROM Orders o~ then ~o.OrderID~. Needed for self-joins and keeps joins readable. Once you alias a table, use the alias everywhere in that query.
- **Expressions** can use arithmetic, functions and CASE.
- **DISTINCT** removes duplicate result rows (whole row, not one column). It is not a fix for a join that multiplies rows: if you need DISTINCT to "make the numbers right", the join is probably wrong.

In T-SQL, aliases with spaces use brackets: ~AS [Line Total]~ (Postgres uses double quotes). Avoid spaces entirely.

Names in this app are PascalCase and unquoted. SQL Server compares names case-insensitively by default collation, so ~customers~ works; do not rely on that in other engines.

**Interview angle:** "What does DISTINCT do and when is it a smell?" Answer: removes duplicate rows after SELECT; a smell when used to hide a bad join.
`),
    examples: [
      {
        title: 'Aliases and an expression',
        sql: `SELECT OrderLineID, OrderID, Qty, UnitPrice, Qty * UnitPrice AS LineTotal
FROM OrderLines
ORDER BY OrderLineID
LIMIT 10`,
        tsql: `SELECT TOP (10) OrderLineID, OrderID, Qty, UnitPrice, Qty * UnitPrice AS LineTotal
FROM OrderLines
ORDER BY OrderLineID`
      },
      {
        title: 'DISTINCT on one column',
        sql: `SELECT DISTINCT Country FROM Customers ORDER BY Country`
      },
      {
        title: 'DISTINCT applies to the combination',
        sql: `SELECT DISTINCT Country, Segment FROM Customers ORDER BY Country, Segment`,
        note: 'Two columns: you get each distinct pair, not each column separately.'
      }
    ]
  },
  {
    id: 'sel-where',
    module: '2. Selecting and filtering',
    order: 7,
    level: 'basic',
    title: 'WHERE: AND/OR precedence, IN, BETWEEN, LIKE',
    bodyMd: md(`
**AND binds tighter than OR.** This is the most common filter bug:

~~~
WHERE Country = 'Sweden' OR Country = 'Norway' AND Segment = 'Wholesale'
~~~

means Sweden (any segment) OR (Norway AND Wholesale). Use parentheses whenever you mix them.

**IN** is a tidy list of ORs: ~Status IN ('Open','Shipped')~.

**BETWEEN** is inclusive on both ends. For dates it is a trap when the column has a time part: ~BETWEEN '2026-03-01' AND '2026-03-31'~ misses everything after midnight on the 31st. Prefer a half-open range: ~>= '2026-03-01' AND < '2026-04-01'~. It works for DATE and DATETIME2 alike.

**LIKE** pattern matching: ~%~ any number of characters, ~_~ exactly one. ~LIKE 'Nor%'~ can use an index; ~LIKE '%son'~ cannot (leading wildcard means a scan). T-SQL also has ~[abc]~ character classes in LIKE.

Case sensitivity: SQL Server default collations are case-insensitive, so ~LIKE 'nor%'~ matches "Norway". Postgres is case-sensitive; use ~ILIKE~ there. This matters when your practice (Postgres) result differs from the real server.

**Interview angle:** "What does this WHERE return?" with mixed AND/OR, or "How do you get all of March 2026 safely?" (half-open range).
`),
    examples: [
      {
        title: 'Parentheses change the meaning',
        sql: `SELECT CustomerID, Name, Country, Segment FROM Customers
WHERE (Country = 'Sweden' OR Country = 'Norway') AND Segment = 'Wholesale'
ORDER BY CustomerID`
      },
      {
        title: 'IN and a half-open date range',
        sql: `SELECT OrderID, OrderDate, Status FROM Orders
WHERE Status IN ('Open', 'Shipped')
  AND OrderDate >= DATE '2026-03-01' AND OrderDate < DATE '2026-04-01'
ORDER BY OrderDate`,
        tsql: `SELECT OrderID, OrderDate, Status FROM Orders
WHERE Status IN ('Open', 'Shipped')
  AND OrderDate >= '2026-03-01' AND OrderDate < '2026-04-01'
ORDER BY OrderDate`
      },
      {
        title: 'LIKE with a trailing wildcard',
        sql: `SELECT Name, Country FROM Customers WHERE Name LIKE 'N%' ORDER BY Name`,
        note: 'Case-insensitive match on SQL Server by default; on Postgres use ILIKE.'
      }
    ]
  },
  {
    id: 'sel-null-traps',
    module: '2. Selecting and filtering',
    order: 8,
    level: 'intermediate',
    title: 'NULL traps: NOT IN, <>, and empty strings',
    bodyMd: md(`
The classic: **~NOT IN~ with a NULL in the list returns no rows.**

~x NOT IN (1, 2, NULL)~ expands to ~x<>1 AND x<>2 AND x<>NULL~. The last term is UNKNOWN, so the whole AND is never TRUE. A subquery that happens to return one NULL silently empties your result, and it works fine until the day a NULL appears in the data.

Safe patterns for "rows with no match":
- ~NOT EXISTS (SELECT 1 FROM ... WHERE ...)~: NULL-safe. Preferred.
- ~LEFT JOIN ... WHERE right.key IS NULL~: also fine.
- ~NOT IN~ only if the subquery column is NOT NULL, or add ~WHERE col IS NOT NULL~ inside it.

Other traps:
- ~<>~ and ~NOT LIKE~ drop NULL rows. Add ~OR col IS NULL~ if NULLs belong in the answer.
- Empty string is not NULL. A column may hold both ~''~ and NULL for "no value". In T-SQL, ~NULLIF(col, '')~ turns blanks into NULL; ~ISNULL(NULLIF(col,''),'n/a')~ normalises both. (Oracle treats '' as NULL; SQL Server and Postgres do not.)
- ~COUNT(col)~ ignores NULLs, so it may differ from COUNT(*).
- ~ORDER BY~: SQL Server sorts NULLs first ascending; Postgres sorts them last.

**Interview angle:** "What is wrong with this NOT IN query?" is a favourite expert-level screen. Explain three-valued logic and offer NOT EXISTS.
`),
    examples: [
      {
        title: 'NOT IN with a NULL in the list',
        sql: `SELECT COUNT(*) AS Matches FROM Customers WHERE Country NOT IN ('Sweden', NULL)`,
        note: 'Returns 0, not "all non-Swedish customers". The NULL poisons the list.'
      },
      {
        title: 'Customers with no orders: NOT EXISTS',
        sql: `SELECT c.CustomerID, c.Name FROM Customers c
WHERE NOT EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID)
ORDER BY c.CustomerID`,
        note: 'The seed has 3 such customers.'
      },
      {
        title: 'Keep NULLs in a not-equal filter',
        sql: `SELECT CustomerID, Name, Email FROM Customers
WHERE Email IS NULL OR Email NOT LIKE '%.se'
ORDER BY CustomerID`
      }
    ]
  },
  {
    id: 'sel-order-limit',
    module: '2. Selecting and filtering',
    order: 9,
    level: 'basic',
    title: 'ORDER BY, TOP, OFFSET-FETCH and LIMIT',
    bodyMd: md(`
Without ~ORDER BY~ a table has no guaranteed order. Two runs can differ. Always sort when order matters or when you take "the first N".

Row limiting differs by engine:

| Engine | Syntax |
|---|---|
| SQL Server | ~SELECT TOP (10) ...~ or ~OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY~ |
| Postgres | ~LIMIT 10 OFFSET 20~ (also supports FETCH FIRST) |

Rules for T-SQL:
- ~TOP~ goes right after SELECT; the parentheses are optional for constants but required for variables or expressions (~TOP (@n)~).
- ~OFFSET-FETCH~ is part of ORDER BY and **requires** an ORDER BY. It is the way to paginate.
- ~TOP (n) WITH TIES~ includes rows tied with the last one, so you may get more than n. Needs ORDER BY.
- ~TOP~ without ORDER BY returns arbitrary rows. A very common bug in "latest record" queries.

Sort details: multiple keys ~ORDER BY Country, Name DESC~; you can sort by alias, position (~ORDER BY 2~, avoid it) or an expression. Add a tiebreaker (a unique column) so pages do not overlap when the main key has ties.

OFFSET paging gets slower for deep pages (it still reads the skipped rows); for huge tables use keyset paging (~WHERE Id > @last ORDER BY Id~).

**Interview angle:** "Get the 5 most expensive products" or "Return page 3 with 10 rows per page." Know TOP, OFFSET-FETCH and the ORDER BY requirement.
`),
    examples: [
      {
        title: 'Five most expensive products',
        sql: `SELECT ProductID, Name, UnitPrice FROM Products ORDER BY UnitPrice DESC, ProductID LIMIT 5`,
        tsql: `SELECT TOP (5) ProductID, Name, UnitPrice FROM Products ORDER BY UnitPrice DESC, ProductID`
      },
      {
        title: 'Page 2 with 10 rows per page',
        sql: `SELECT OrderID, OrderDate FROM Orders ORDER BY OrderDate, OrderID OFFSET 10 ROWS FETCH NEXT 10 ROWS ONLY`,
        note: 'This form is valid in both engines. OrderID is the tiebreaker.'
      },
      {
        title: 'Top 3 including ties',
        sql: `SELECT ProductID, Name, UnitPrice FROM Products ORDER BY UnitPrice DESC FETCH FIRST 3 ROWS WITH TIES`,
        tsql: `SELECT TOP (3) WITH TIES ProductID, Name, UnitPrice FROM Products ORDER BY UnitPrice DESC`,
        note: 'May return more than 3 rows when prices tie.'
      }
    ]
  },
  {
    id: 'sel-case',
    module: '2. Selecting and filtering',
    order: 10,
    level: 'intermediate',
    title: 'CASE expressions',
    bodyMd: md(`
~CASE~ is SQL's if/else, and it returns a value (it is an expression, not a statement). Two forms:

~~~
CASE Status WHEN 'Open' THEN 1 WHEN 'Shipped' THEN 2 ELSE 9 END       -- simple
CASE WHEN CreditLimit >= 100000 THEN 'High' WHEN CreditLimit >= 20000 THEN 'Mid' ELSE 'Low' END  -- searched
~~~

Rules:
- Branches are tested top to bottom; the first match wins. Order your ranges accordingly.
- No ELSE and no match gives NULL. Add an ELSE so missing cases are visible.
- All branches must be type-compatible; the result type is the highest-precedence one. ~CASE WHEN x THEN 1 ELSE 'none' END~ fails in SQL Server because 'none' cannot convert to int.
- The simple form uses equality, so it cannot test NULL (~WHEN NULL~ never matches). Use the searched form with ~IS NULL~.

Where CASE is used: labels in SELECT, custom sort order in ORDER BY (~ORDER BY CASE Status WHEN 'Open' THEN 0 ELSE 1 END~), and inside aggregates for conditional counts (see the aggregation module).

T-SQL shortcut: ~IIF(cond, a, b)~ is CASE with one branch. Postgres has no IIF; use CASE.

**Interview angle:** "Label customers by credit band" or "Count open and shipped orders in one query" (CASE inside SUM).
`),
    examples: [
      {
        title: 'Credit band label',
        sql: `SELECT CustomerID, Name, CreditLimit,
  CASE WHEN CreditLimit >= 100000 THEN 'High'
       WHEN CreditLimit >= 20000 THEN 'Mid'
       ELSE 'Low' END AS CreditBand
FROM Customers ORDER BY CustomerID`
      },
      {
        title: 'Custom sort order',
        sql: `SELECT OrderID, Status FROM Orders
ORDER BY CASE Status WHEN 'Open' THEN 1 WHEN 'Shipped' THEN 2 WHEN 'Invoiced' THEN 3 ELSE 4 END, OrderID`
      },
      {
        title: 'IIF as shorthand',
        sql: `SELECT ProductID, Name, CASE WHEN Discontinued = 1 THEN 'Stop' ELSE 'Active' END AS Lifecycle FROM Products ORDER BY ProductID`,
        tsql: `SELECT ProductID, Name, IIF(Discontinued = 1, 'Stop', 'Active') AS Lifecycle FROM Products ORDER BY ProductID`
      }
    ]
  },

  // ───────────────────────── 3. Joins ─────────────────────────
  {
    id: 'join-inner',
    module: '3. Joins',
    order: 11,
    level: 'basic',
    title: 'INNER JOIN',
    diagram: 'join-inner',
    bodyMd: md(`
An INNER JOIN returns only rows that have a match on both sides. Rows without a partner disappear, from either table. That is the point, and also the trap.

~~~
FROM Orders o
JOIN Customers c ON c.CustomerID = o.CustomerID
~~~

~JOIN~ alone means ~INNER JOIN~. The ~ON~ clause states how rows pair up; ~WHERE~ filters afterwards. For inner joins the two are interchangeable for filtering, but keep the key match in ON and the business filter in WHERE for readability.

Reading a multi-table path: chain joins following the foreign keys. Customer -> Order -> Line -> Product:

~~~
FROM Customers c
JOIN Orders o ON o.CustomerID = c.CustomerID
JOIN OrderLines ol ON ol.OrderID = o.OrderID
JOIN Products p ON p.ProductID = ol.ProductID
~~~

Things to check every time:
1. **Join on the full key.** Joining Inventory on ProductID alone, when the key is (WarehouseID, ProductID), duplicates rows.
2. **Qualify columns** with the alias. An unqualified ~CustomerID~ present in two tables raises "ambiguous column name".
3. **Missing rows**: if the count after the join is lower than the count before, some rows had no match. Orders with no lines vanish from an Orders-OrderLines inner join.

**Interview angle:** "Which orders are missing from this report?" often means an inner join dropped rows that a LEFT JOIN would keep.
`),
    examples: [
      {
        title: 'Orders with customer name',
        sql: `SELECT o.OrderID, c.Name AS Customer, o.OrderDate, o.Status
FROM Orders o
JOIN Customers c ON c.CustomerID = o.CustomerID
ORDER BY o.OrderID`
      },
      {
        title: 'Four-table path: what each customer bought',
        sql: `SELECT c.Name AS Customer, p.Name AS Product, ol.Qty, ol.UnitPrice
FROM Customers c
JOIN Orders o ON o.CustomerID = c.CustomerID
JOIN OrderLines ol ON ol.OrderID = o.OrderID
JOIN Products p ON p.ProductID = ol.ProductID
ORDER BY c.Name, p.Name`
      },
      {
        title: 'Count rows before and after the join',
        sql: `SELECT (SELECT COUNT(*) FROM Orders) AS AllOrders,
       (SELECT COUNT(DISTINCT o.OrderID) FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID) AS OrdersWithLines`,
        note: 'The difference is the order that has no lines.'
      }
    ]
  },
  {
    id: 'join-left',
    module: '3. Joins',
    order: 12,
    level: 'basic',
    title: 'LEFT JOIN',
    diagram: 'join-left',
    bodyMd: md(`
A LEFT JOIN keeps every row from the left table. Where the right side has no match, its columns come back as NULL.

Use it when the question is "all X, and their Y if any":
- All customers with their order count (including zero)
- All products with stock, showing blanks for products never stocked

~~~
FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
~~~

Reading the output: a customer with 5 orders appears 5 times; a customer with none appears once, with NULLs in the Orders columns.

**Counting with LEFT JOIN**: ~COUNT(*)~ counts the NULL-extended row as 1, so a customer with no orders shows 1. Use ~COUNT(o.OrderID)~, which skips NULLs, to get 0.

**Which table is left?** The one you want to keep in full. Swapping them changes the result. A RIGHT JOIN is just a LEFT JOIN written backwards; most teams standardise on LEFT only and reorder the tables.

**Gotcha**: filtering the right table in WHERE (~WHERE o.Status = 'Open'~) removes the NULL rows and quietly turns your LEFT JOIN into an INNER JOIN. See the filter-placement lesson.

**Interview angle:** "List all customers and how many orders each has, including those with none." Expect to be watched for COUNT(*) vs COUNT(col).
`),
    examples: [
      {
        title: 'Orders per customer, including zero',
        sql: `SELECT c.CustomerID, c.Name, COUNT(o.OrderID) AS OrderCount
FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
GROUP BY c.CustomerID, c.Name
ORDER BY OrderCount, c.CustomerID`
      },
      {
        title: 'The COUNT(*) mistake',
        sql: `SELECT c.CustomerID, c.Name, COUNT(*) AS WrongCount
FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
GROUP BY c.CustomerID, c.Name
ORDER BY WrongCount, c.CustomerID`,
        note: 'Customers with no orders show 1 here, not 0.'
      },
      {
        title: 'Products with their total stock (NULL if never stocked)',
        sql: `SELECT p.ProductID, p.Name, SUM(i.QtyOnHand) AS TotalStock
FROM Products p
LEFT JOIN Inventory i ON i.ProductID = p.ProductID
GROUP BY p.ProductID, p.Name
ORDER BY p.ProductID`
      }
    ]
  },
  {
    id: 'join-full-cross-self',
    module: '3. Joins',
    order: 13,
    level: 'intermediate',
    title: 'RIGHT, FULL, CROSS and self joins',
    diagram: 'join-full',
    bodyMd: md(`
**RIGHT JOIN**: mirror of LEFT. Rarely needed; rewrite as a LEFT JOIN with the tables swapped.

**FULL OUTER JOIN**: keep unmatched rows from both sides. Its job is reconciliation: "what is in A but not B, and what is in B but not A". Example: compare two stock lists, or ERP orders against an integration log. Rows missing on one side show NULLs there.

**CROSS JOIN**: every row of A paired with every row of B (no ON). 4 warehouses x 30 products = 120 combinations. Accidentally producing one (a forgotten ON in old comma-style joins) is how a 1,000-row query becomes 10 million. Intentional uses: generate a grid, then LEFT JOIN actuals to find gaps.

**Self join**: a table joined to itself under two aliases. Typical uses: employees to managers, finding duplicates, comparing a row with its neighbour. Use ~a.Id < b.Id~ so each pair appears once and a row does not match itself.

~~~
FROM Customers a JOIN Customers b ON a.Name = b.Name AND a.Country = b.Country AND a.CustomerID < b.CustomerID
~~~

Tip: a missing ON clause in the modern ~JOIN~ syntax is a syntax error, which is good. The old comma syntax (~FROM A, B WHERE ...~) silently allows a cross join. Use explicit joins.

**Interview angle:** "How would you find duplicate customer records?" (self join or GROUP BY HAVING) and "What does a cross join do and when is it useful?"
`),
    examples: [
      {
        title: 'Self join: find the duplicate customer',
        sql: `SELECT a.CustomerID AS KeepID, b.CustomerID AS DuplicateID, a.Name, a.Country
FROM Customers a
JOIN Customers b ON b.Name = a.Name AND b.Country = a.Country AND b.CustomerID > a.CustomerID`
      },
      {
        title: 'Cross join to find warehouse/product gaps',
        sql: `SELECT w.Name AS Warehouse, p.SKU
FROM Warehouses w
CROSS JOIN Products p
LEFT JOIN Inventory i ON i.WarehouseID = w.WarehouseID AND i.ProductID = p.ProductID
WHERE i.ProductID IS NULL
ORDER BY w.Name, p.SKU`,
        note: 'Grid of all combinations, minus those that exist. Shows products a warehouse does not stock.'
      },
      {
        title: 'Full outer join to reconcile orders and invoices',
        sql: `SELECT o.OrderID AS OrderSide, i.OrderID AS InvoiceSide, o.Status
FROM Orders o
FULL OUTER JOIN Invoices i ON i.OrderID = o.OrderID
WHERE o.OrderID IS NULL OR i.OrderID IS NULL
ORDER BY o.OrderID`,
        note: 'Rows shown are present on one side only. Orders never invoiced appear with a NULL InvoiceSide.'
      }
    ]
  },
  {
    id: 'join-anti',
    module: '3. Joins',
    order: 14,
    level: 'intermediate',
    title: 'Anti-join: NOT EXISTS vs LEFT JOIN IS NULL',
    diagram: 'join-anti',
    bodyMd: md(`
An anti-join returns rows from A that have **no** match in B. This is the support engineer's bread and butter: customers who never ordered, orders without invoices, products never sold, lines whose product was deleted.

Three ways to write it:

1. **NOT EXISTS** (recommended)
~~~
WHERE NOT EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID)
~~~
2. **LEFT JOIN ... WHERE right.key IS NULL**
~~~
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID WHERE o.OrderID IS NULL
~~~
3. **NOT IN (subquery)**: breaks silently if the subquery returns any NULL. Avoid unless the column is NOT NULL.

NOT EXISTS vs LEFT JOIN: both give the same rows and usually the same plan in SQL Server. NOT EXISTS reads closest to the business question and cannot multiply rows. With LEFT JOIN, test a column that is NOT NULL in the right table (its key), never a nullable column, or you will mis-detect.

Related: **semi-join** (~EXISTS~) returns rows from A that do have a match, without duplicating A when B has many matches (unlike a plain join).

**Interview angle:** "Find customers who have never placed an order. Now do it a second way." Be ready to explain why NOT IN is dangerous.
`),
    examples: [
      {
        title: 'Customers who never ordered (NOT EXISTS)',
        sql: `SELECT c.CustomerID, c.Name FROM Customers c
WHERE NOT EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID)
ORDER BY c.CustomerID`
      },
      {
        title: 'Same, with LEFT JOIN ... IS NULL',
        sql: `SELECT c.CustomerID, c.Name FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
WHERE o.OrderID IS NULL
ORDER BY c.CustomerID`
      },
      {
        title: 'Shipped orders with no invoice',
        sql: `SELECT o.OrderID, o.OrderDate, o.CustomerID FROM Orders o
WHERE o.Status = 'Shipped'
  AND NOT EXISTS (SELECT 1 FROM Invoices i WHERE i.OrderID = o.OrderID)
ORDER BY o.OrderID`,
        note: 'The classic "we shipped but never billed" revenue leak.'
      }
    ]
  },
  {
    id: 'join-filter-placement',
    module: '3. Joins',
    order: 15,
    level: 'advanced',
    title: 'ON vs WHERE on outer joins',
    diagram: 'join-left',
    bodyMd: md(`
With an INNER JOIN, a condition in ON or WHERE gives the same answer. With an OUTER JOIN it does not.

- **ON** conditions decide which right-side rows match. Unmatched left rows are kept (with NULLs).
- **WHERE** conditions run after the join and discard rows. A test on the right table (~o.Status = 'Open'~) is false for the NULL-extended rows, so those left rows are discarded and your LEFT JOIN behaves like an INNER JOIN.

Goal: "all customers, and count only their **Open** orders".

Wrong:
~~~
FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
WHERE o.Status = 'Open'        -- customers with no open orders vanish
~~~
Right:
~~~
FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID AND o.Status = 'Open'
~~~

Rule of thumb:
- Filter on the **left** (preserved) table: WHERE.
- Filter on the **right** table while keeping unmatched left rows: ON.
- Want only unmatched rows: WHERE right.key IS NULL (an anti-join).

The same applies when the right side is itself two joins deep: put the later table's filters in its own ON clause, or use a derived table or CTE that is already filtered.

Debug habit: if your LEFT JOIN row count equals the INNER JOIN count, suspect a right-table filter in WHERE.

**Interview angle:** "This query should list all customers but some are missing. Why?" This is the answer.
`),
    examples: [
      {
        title: 'Wrong: WHERE kills the outer join',
        sql: `SELECT c.CustomerID, COUNT(o.OrderID) AS OpenOrders
FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
WHERE o.Status = 'Open'
GROUP BY c.CustomerID
ORDER BY c.CustomerID`,
        note: 'Only customers with at least one open order are returned.'
      },
      {
        title: 'Right: filter in ON, keep all customers',
        sql: `SELECT c.CustomerID, COUNT(o.OrderID) AS OpenOrders
FROM Customers c
LEFT JOIN Orders o ON o.CustomerID = c.CustomerID AND o.Status = 'Open'
GROUP BY c.CustomerID
ORDER BY c.CustomerID`
      },
      {
        title: 'Compare the row counts',
        sql: `SELECT
 (SELECT COUNT(DISTINCT c.CustomerID) FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID WHERE o.Status = 'Open') AS WhereVersion,
 (SELECT COUNT(DISTINCT c.CustomerID) FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID AND o.Status = 'Open') AS OnVersion`
      }
    ]
  },
  {
    id: 'join-fanout',
    module: '3. Joins',
    order: 16,
    level: 'advanced',
    title: 'Row multiplication (fan-out)',
    bodyMd: md(`
A join to a "many" table repeats the "one" side's values once per match. Aggregate those repeated values and you double count.

Order 10 has an invoice of 1,200 and 3 lines. Join Invoices to OrderLines and the 1,200 appears 3 times. ~SUM(i.Amount)~ now says 3,600. No error, wrong report. This is the number one source of "the totals do not match" tickets.

Warning signs:
- Row count after a join is higher than the "main" table.
- A total is a neat multiple of the real one.
- Someone added ~DISTINCT~ to "fix" it. DISTINCT on rows does not fix a SUM; it can also remove legitimate duplicates.

Fixes, best first:
1. **Aggregate the many side first**, then join the one-row-per-key result:
~~~
JOIN (SELECT OrderID, SUM(Qty*UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID) l ON l.OrderID = i.OrderID
~~~
2. Sum each fact separately in its own subquery or CTE and join on the key.
3. ~COUNT(DISTINCT o.OrderID)~ for counts (but not for SUM; two lines with the same amount would collapse).
4. Window functions that do not collapse rows (advanced).

Two fact tables hanging off the same parent (lines and invoices off Orders) is the worst case: joining both multiplies lines x invoices.

Always sanity check: compute the total from the source table alone, then compare with the joined total.

**Interview angle:** "Total invoiced by customer comes out too high after joining to order lines. Why and how do you fix it?"
`),
    examples: [
      {
        title: 'Inflated total from fan-out',
        sql: `SELECT SUM(i.Amount) AS InflatedTotal
FROM Invoices i
JOIN OrderLines ol ON ol.OrderID = i.OrderID`,
        note: 'Every invoice is counted once per order line.'
      },
      {
        title: 'The true total',
        sql: `SELECT SUM(Amount) AS TrueTotal FROM Invoices`
      },
      {
        title: 'Fix: aggregate lines first, then join',
        sql: `SELECT i.OrderID, i.Amount AS Invoiced, l.LineTotal
FROM Invoices i
JOIN (SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID) l ON l.OrderID = i.OrderID
ORDER BY i.OrderID`,
        note: 'One row per invoice, nothing multiplied.'
      }
    ]
  },

  // ───────────────────────── 4. Aggregation ─────────────────────────
  {
    id: 'agg-group-by',
    module: '4. Aggregation',
    order: 17,
    level: 'basic',
    title: 'GROUP BY and the COUNT variants',
    bodyMd: md(`
~GROUP BY~ collapses rows into one row per distinct combination of the grouped columns; aggregates (~COUNT, SUM, AVG, MIN, MAX~) summarise each group.

The rule: every column in SELECT must be either in GROUP BY or inside an aggregate. SQL Server enforces it strictly ("Column is invalid in the select list because it is not contained in an aggregate function or the GROUP BY clause").

Group by the columns you want in the report, not by a text name when an ID exists: two customers with the same name merge into one row if you group on Name only (and we have a deliberate duplicate in the data).

**The three counts**

| Expression | Counts |
|---|---|
| ~COUNT(*)~ | all rows in the group |
| ~COUNT(col)~ | rows where col is not NULL |
| ~COUNT(DISTINCT col)~ | distinct non-NULL values |

Example on Customers: COUNT(*) = all customers; COUNT(Email) = those with an email; COUNT(DISTINCT Country) = number of countries.

Other facts:
- ~SUM~, ~AVG~, ~MIN~, ~MAX~ ignore NULLs. AVG of (10, NULL, 20) is 15, not 10.
- Aggregating an empty set: COUNT gives 0, SUM/AVG give NULL. Wrap with ~COALESCE(SUM(x), 0)~.
- ~AVG~ over INT columns does integer division in SQL Server (AVG of 1 and 2 returns 1). Cast: ~AVG(CAST(Qty AS DECIMAL(12,2)))~.

**Interview angle:** "What is the difference between COUNT(*), COUNT(col) and COUNT(DISTINCT col)?" Asked at almost every level.
`),
    examples: [
      {
        title: 'Customers per country',
        sql: `SELECT Country, COUNT(*) AS Customers FROM Customers GROUP BY Country ORDER BY Customers DESC, Country`
      },
      {
        title: 'Three kinds of count',
        sql: `SELECT COUNT(*) AS AllRows, COUNT(Email) AS WithEmail, COUNT(DISTINCT Country) AS Countries FROM Customers`
      },
      {
        title: 'Revenue per customer from order lines',
        sql: `SELECT o.CustomerID, SUM(ol.Qty * ol.UnitPrice) AS Revenue
FROM Orders o
JOIN OrderLines ol ON ol.OrderID = o.OrderID
GROUP BY o.CustomerID
ORDER BY Revenue DESC`
      },
      {
        title: 'AVG on integers',
        sql: `SELECT AVG(Qty) AS IntAvg, AVG(CAST(Qty AS DECIMAL(12,2))) AS DecAvg FROM OrderLines`,
        note: 'On SQL Server IntAvg is truncated; Postgres returns a decimal for both.'
      }
    ]
  },
  {
    id: 'agg-having',
    module: '4. Aggregation',
    order: 18,
    level: 'basic',
    title: 'HAVING vs WHERE',
    bodyMd: md(`
Both filter, but at different points (see the processing order lesson).

- ~WHERE~ filters **rows** before grouping. It cannot see aggregates.
- ~HAVING~ filters **groups** after aggregation. It can use aggregates.

~~~
SELECT CustomerID, COUNT(*) AS Orders
FROM Orders
WHERE Status <> 'Cancelled'      -- row filter: before grouping
GROUP BY CustomerID
HAVING COUNT(*) > 3              -- group filter: after grouping
~~~

Put any condition that does not need an aggregate in WHERE. It is logically the same for plain columns but cheaper, because fewer rows are grouped, and it can use indexes.

Mistakes:
- ~WHERE COUNT(*) > 3~: error, aggregates are not allowed in WHERE.
- ~HAVING Status = 'Open'~ when Status is not grouped: error. Even when allowed, it belongs in WHERE.
- Using a SELECT alias in HAVING: not allowed in T-SQL or Postgres. Repeat the expression.
- Forgetting that HAVING with ~COUNT(*) > 1~ is the standard duplicate finder.

**Duplicate detection pattern**
~~~
SELECT Name, Country, COUNT(*) FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1
~~~

**Interview angle:** "Explain WHERE versus HAVING" and "Find duplicates." Both are two-minute classics.
`),
    examples: [
      {
        title: 'Customers with more than 3 non-cancelled orders',
        sql: `SELECT CustomerID, COUNT(*) AS Orders
FROM Orders
WHERE Status <> 'Cancelled'
GROUP BY CustomerID
HAVING COUNT(*) > 3
ORDER BY Orders DESC, CustomerID`
      },
      {
        title: 'Find duplicate customers',
        sql: `SELECT Name, Country, COUNT(*) AS Copies FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1`
      },
      {
        title: 'Orders whose total is above 5000',
        sql: `SELECT OrderID, SUM(Qty * UnitPrice) AS OrderTotal
FROM OrderLines
GROUP BY OrderID
HAVING SUM(Qty * UnitPrice) > 5000
ORDER BY OrderTotal DESC`
      }
    ]
  },
  {
    id: 'agg-conditional',
    module: '4. Aggregation',
    order: 19,
    level: 'intermediate',
    title: 'Conditional aggregation with CASE',
    bodyMd: md(`
Put a CASE inside an aggregate to compute several filtered numbers in one pass. It is how you build a cross-tab or a status breakdown without running the query four times.

~~~
SUM(CASE WHEN Status = 'Open' THEN 1 ELSE 0 END)  AS OpenOrders
~~~
- For counts: ~SUM(CASE WHEN cond THEN 1 ELSE 0 END)~, or ~COUNT(CASE WHEN cond THEN 1 END)~ (COUNT ignores the NULL that CASE gives when there is no ELSE).
- For amounts: ~SUM(CASE WHEN cond THEN Amount ELSE 0 END)~.

Typical ERP report: one row per customer, columns per status.

Why it beats several queries: one scan, consistent numbers, simple to chart.

Also useful for percentages: ~100.0 * SUM(CASE WHEN SyncStatus='Failed' THEN 1 ELSE 0 END) / COUNT(*)~. Use ~100.0~ (a decimal) so you do not get integer division and a result of 0.

PIVOT exists in T-SQL, but it needs the column values hard-coded and is harder to read; conditional aggregation is portable and what most people write.

Common traps:
- Forgetting the ELSE in a SUM branch gives NULL for empty groups rather than 0.
- Integer division: ~COUNT(...) / COUNT(*)~ with ints returns 0 or 1. Multiply by 1.0 or cast first.

**Interview angle:** "In one query, show for each customer the number of open, shipped and cancelled orders." Expect CASE inside SUM.
`),
    examples: [
      {
        title: 'Status breakdown per customer',
        sql: `SELECT CustomerID,
  SUM(CASE WHEN Status = 'Open' THEN 1 ELSE 0 END) AS OpenOrders,
  SUM(CASE WHEN Status = 'Shipped' THEN 1 ELSE 0 END) AS Shipped,
  SUM(CASE WHEN Status = 'Invoiced' THEN 1 ELSE 0 END) AS Invoiced,
  SUM(CASE WHEN Status = 'Cancelled' THEN 1 ELSE 0 END) AS Cancelled
FROM Orders GROUP BY CustomerID ORDER BY CustomerID`
      },
      {
        title: 'Percentage of orders per sync status',
        sql: `SELECT SyncStatus, COUNT(*) AS Orders, ROUND(100.0 * COUNT(*) / (SELECT COUNT(*) FROM Orders), 1) AS Pct
FROM Orders GROUP BY SyncStatus ORDER BY Orders DESC`,
        note: '100.0 forces decimal division.'
      },
      {
        title: 'Paid versus unpaid invoice amounts',
        sql: `SELECT SUM(CASE WHEN PaidDate IS NOT NULL THEN Amount ELSE 0 END) AS Paid,
       SUM(CASE WHEN PaidDate IS NULL THEN Amount ELSE 0 END) AS Unpaid
FROM Invoices`
      }
    ]
  },
  {
    id: 'agg-after-join',
    module: '4. Aggregation',
    order: 20,
    level: 'advanced',
    title: 'Aggregating after a join without double counting',
    bodyMd: md(`
The recipe: **make each side one row per join key, then join.** Never aggregate across two many-sides at once.

Question: "For each customer, show total invoiced and total ordered value." Orders have many lines and (at most) one invoice, so Invoices -> Orders -> OrderLines multiplies the invoice by the number of lines.

Safe structure with two pre-aggregated derived tables (or CTEs):

~~~
WITH Lines AS (SELECT OrderID, SUM(Qty*UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID),
     Inv   AS (SELECT OrderID, SUM(Amount) AS Invoiced FROM Invoices GROUP BY OrderID)
SELECT o.CustomerID, SUM(l.LineTotal) AS Ordered, SUM(i.Invoiced) AS Invoiced
FROM Orders o
LEFT JOIN Lines l ON l.OrderID = o.OrderID
LEFT JOIN Inv i ON i.OrderID = o.OrderID
GROUP BY o.CustomerID
~~~

Now every join is one-to-one on OrderID, so nothing multiplies. LEFT JOINs keep orders that have no lines or no invoice; the SUMs ignore the NULLs.

Check the result: ~SUM(Ordered)~ across customers should equal ~SELECT SUM(Qty*UnitPrice) FROM OrderLines~ for orders you included. If it does not, find which join multiplied.

Rules of thumb:
- Join on the full key.
- Aggregate first, join second when a table is on the "many" side.
- COUNT(DISTINCT ...) rescues counts, not sums.

**Interview angle:** "Why is my total double the real figure?" followed by "show me the corrected query."
`),
    examples: [
      {
        title: 'Ordered versus invoiced per customer',
        sql: `WITH Lines AS (SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID),
     Inv AS (SELECT OrderID, SUM(Amount) AS Invoiced FROM Invoices GROUP BY OrderID)
SELECT o.CustomerID, SUM(l.LineTotal) AS Ordered, SUM(i.Invoiced) AS Invoiced
FROM Orders o
LEFT JOIN Lines l ON l.OrderID = o.OrderID
LEFT JOIN Inv i ON i.OrderID = o.OrderID
GROUP BY o.CustomerID
ORDER BY o.CustomerID`
      },
      {
        title: 'Control total',
        sql: `SELECT (SELECT SUM(Qty * UnitPrice) FROM OrderLines) AS AllLines,
       (SELECT SUM(Amount) FROM Invoices) AS AllInvoices`,
        note: 'Compare these to your report totals.'
      },
      {
        title: 'Naive version that double counts',
        sql: `SELECT o.CustomerID, SUM(ol.Qty * ol.UnitPrice) AS Ordered, SUM(i.Amount) AS Invoiced
FROM Orders o
JOIN OrderLines ol ON ol.OrderID = o.OrderID
JOIN Invoices i ON i.OrderID = o.OrderID
GROUP BY o.CustomerID
ORDER BY o.CustomerID`,
        note: 'Invoiced is multiplied by the number of lines. Compare with the first example.'
      }
    ]
  },

  // ───────────────────────── 5. Subqueries and CTEs ─────────────────────────
  {
    id: 'sub-scalar-in-exists',
    module: '5. Subqueries and CTEs',
    order: 21,
    level: 'intermediate',
    title: 'Scalar subqueries, IN and EXISTS',
    bodyMd: md(`
A subquery is a SELECT inside another statement. Three shapes:

- **Scalar**: returns one value; usable anywhere an expression is. ~WHERE UnitPrice > (SELECT AVG(UnitPrice) FROM Products)~. If it returns more than one row, you get an error ("Subquery returned more than 1 value").
- **List**: used with ~IN~. ~WHERE CustomerID IN (SELECT CustomerID FROM Orders WHERE Status = 'Open')~.
- **Existence**: ~EXISTS (SELECT 1 FROM ...)~ is true if the subquery returns any row. What you SELECT inside does not matter.

**IN vs EXISTS**
- Same results for simple cases; the optimizer often produces the same plan.
- EXISTS stops at the first match and is NULL-safe. ~NOT EXISTS~ is the correct anti-join; ~NOT IN~ breaks on NULLs.
- IN is more readable for a short literal list or a single non-null column.

A subquery used with IN does not multiply rows the way a join does, which makes it a handy way to filter ("customers who have an open order") without needing DISTINCT.

Common mistakes:
- Scalar subquery returning multiple rows. Fix with an aggregate, TOP (1) with ORDER BY, or a join.
- Unqualified column names resolving to the outer table: ~WHERE CustomerID IN (SELECT CustomerID FROM Customers)~ is silently comparing the outer column to itself when the inner table lacks that column. Alias and qualify.

**Interview angle:** "Customers who placed an order above the average order value." and "EXISTS versus IN, which is faster?" (answer: usually same; EXISTS is safer with NULLs).
`),
    examples: [
      {
        title: 'Scalar subquery: products above average price',
        sql: `SELECT ProductID, Name, UnitPrice FROM Products
WHERE UnitPrice > (SELECT AVG(UnitPrice) FROM Products)
ORDER BY UnitPrice DESC`
      },
      {
        title: 'IN: customers with an open order',
        sql: `SELECT CustomerID, Name FROM Customers
WHERE CustomerID IN (SELECT CustomerID FROM Orders WHERE Status = 'Open')
ORDER BY CustomerID`
      },
      {
        title: 'EXISTS: same question, different form',
        sql: `SELECT c.CustomerID, c.Name FROM Customers c
WHERE EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID AND o.Status = 'Open')
ORDER BY c.CustomerID`
      }
    ]
  },
  {
    id: 'sub-correlated',
    module: '5. Subqueries and CTEs',
    order: 22,
    level: 'advanced',
    title: 'Correlated subqueries',
    bodyMd: md(`
A correlated subquery refers to a column of the outer query, so conceptually it runs once per outer row.

~~~
SELECT c.Name,
  (SELECT MAX(o.OrderDate) FROM Orders o WHERE o.CustomerID = c.CustomerID) AS LastOrder
FROM Customers c
~~~

The inner query uses ~c.CustomerID~ from the outer one. Customers with no orders get NULL, so it behaves like a LEFT JOIN with an aggregate.

Typical uses:
- "Latest row per group" (latest order per customer).
- Compare each row with an aggregate over its own group: lines above the average for their own order.
- EXISTS / NOT EXISTS (always correlated).

Performance: the optimizer often rewrites a correlated subquery into a join, so it can be fine. But a correlated subquery in the SELECT list that is not rewritten can run per row, which is slow on big tables. Alternatives: a pre-aggregated derived table with a join, or a window function (see the window lessons).

Debugging tip: copy the inner query out, replace the outer reference with a literal (~c.CustomerID~ -> 7), and run it alone.

Do not forget that a scalar correlated subquery must return at most one row, or SQL Server raises an error at runtime.

For "latest order row per customer" the modern answer is ROW_NUMBER, because with correlated MAX you only get the date, and ties on the date return several rows.

**Interview angle:** "Show each customer with the date of their most recent order" is a standard correlated or window question. Offer both and explain the trade-off.
`),
    examples: [
      {
        title: 'Latest order date per customer',
        sql: `SELECT c.CustomerID, c.Name,
  (SELECT MAX(o.OrderDate) FROM Orders o WHERE o.CustomerID = c.CustomerID) AS LastOrder
FROM Customers c
ORDER BY c.CustomerID`
      },
      {
        title: 'Lines above the average of their own order',
        sql: `SELECT ol.OrderID, ol.OrderLineID, ol.Qty * ol.UnitPrice AS LineTotal
FROM OrderLines ol
WHERE ol.Qty * ol.UnitPrice > (SELECT AVG(x.Qty * x.UnitPrice) FROM OrderLines x WHERE x.OrderID = ol.OrderID)
ORDER BY ol.OrderID, ol.OrderLineID`
      },
      {
        title: 'Order count in the SELECT list',
        sql: `SELECT c.CustomerID, (SELECT COUNT(*) FROM Orders o WHERE o.CustomerID = c.CustomerID) AS OrderCount
FROM Customers c ORDER BY OrderCount DESC, c.CustomerID`
      }
    ]
  },
  {
    id: 'sub-cte-derived',
    module: '5. Subqueries and CTEs',
    order: 23,
    level: 'intermediate',
    title: 'Derived tables and CTEs',
    bodyMd: md(`
A **derived table** is a subquery in FROM, with a mandatory alias:

~~~
FROM (SELECT OrderID, SUM(Qty*UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID) t
~~~

A **CTE** (common table expression) names the same thing up front with ~WITH~:

~~~
WITH OrderTotals AS (SELECT OrderID, SUM(Qty*UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID)
SELECT ... FROM OrderTotals
~~~

Why use CTEs: top-down readability, several steps chained (~WITH a AS (...), b AS (...)~), reuse of the same CTE twice in one statement, and filtering on a window function or aggregate result by wrapping it.

T-SQL specifics:
- The statement before ~WITH~ must end with a semicolon. Many people start with ~;WITH~. Forgetting this gives "Incorrect syntax near the keyword WITH".
- A CTE lasts for one statement only. It is not a temp table and is not materialised: referencing it twice may run the logic twice.
- ~ORDER BY~ is not allowed inside a CTE or derived table unless ~TOP~ is used.
- Column names must be unique, and either aliased in the inner SELECT or listed: ~WITH T(a, b) AS (...)~.
- A CTE can be the target of UPDATE or DELETE in T-SQL, a neat way to delete duplicates.

When a result is reused several times or is big, a temp table with an index can beat a CTE.

**Interview angle:** "Rewrite this nested subquery using a CTE" or "What is the difference between a CTE and a temp table?"
`),
    examples: [
      {
        title: 'CTE: average order total',
        sql: `WITH OrderTotals AS (
  SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID
)
SELECT COUNT(*) AS Orders, AVG(LineTotal) AS AvgOrderValue, MAX(LineTotal) AS Largest FROM OrderTotals`
      },
      {
        title: 'Chained CTEs: orders above average',
        sql: `WITH OrderTotals AS (
  SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID
),
Avg_ AS (SELECT AVG(LineTotal) AS AvgTotal FROM OrderTotals)
SELECT t.OrderID, t.LineTotal
FROM OrderTotals t CROSS JOIN Avg_ a
WHERE t.LineTotal > a.AvgTotal
ORDER BY t.LineTotal DESC`,
        tsql: `;WITH OrderTotals AS (
  SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID
),
Avg_ AS (SELECT AVG(LineTotal) AS AvgTotal FROM OrderTotals)
SELECT t.OrderID, t.LineTotal
FROM OrderTotals t CROSS JOIN Avg_ a
WHERE t.LineTotal > a.AvgTotal
ORDER BY t.LineTotal DESC`,
        note: 'The leading semicolon is the safe habit in T-SQL.'
      },
      {
        title: 'Derived table instead of a CTE',
        sql: `SELECT c.Name, t.Orders
FROM Customers c
JOIN (SELECT CustomerID, COUNT(*) AS Orders FROM Orders GROUP BY CustomerID) t ON t.CustomerID = c.CustomerID
ORDER BY t.Orders DESC, c.Name`
      }
    ]
  },
  {
    id: 'sub-recursive',
    module: '5. Subqueries and CTEs',
    order: 24,
    level: 'advanced',
    title: 'Recursive CTEs (briefly)',
    bodyMd: md(`
A recursive CTE refers to itself. It has an **anchor** (starting rows), then ~UNION ALL~, then a **recursive member** that builds on the previous step. It stops when the recursive part returns no rows.

Two classic uses:
1. **Hierarchies**: org charts, bills of materials (BOM), category trees. In ERP, BOM explosion ("which components make up this product, at every level") is the big one.
2. **Generating sequences**: a list of numbers or dates when you need gap-free periods (months with zero orders still show up).

Syntax differences:
- SQL Server: ~WITH name AS (...)~ with no RECURSIVE keyword.
- Postgres: ~WITH RECURSIVE name AS (...)~.

Safety:
- A wrong join gives an endless loop. SQL Server stops at 100 levels by default with an error; raise or remove the limit with ~OPTION (MAXRECURSION 0)~ only when you are sure it terminates. Always include a termination condition.
- Cycle in data (A is parent of B, B of A) also loops forever; track the path or a depth counter.
- Types must match between anchor and recursive member (a common T-SQL error: varchar length mismatch).

The practice schema has no hierarchy table, so the examples below generate a month calendar and join it to Orders to show months with zero orders.

**Interview angle:** Usually "what is a recursive CTE and where do you use it?" For a live task you may get an employee/manager or BOM table. The anchor/recursive/terminate structure is what they look for.
`),
    examples: [
      {
        title: 'Numbers 1 to 5',
        sql: `WITH RECURSIVE n AS (
  SELECT 1 AS Num
  UNION ALL
  SELECT Num + 1 FROM n WHERE Num < 5
)
SELECT Num FROM n`,
        tsql: `WITH n AS (
  SELECT 1 AS Num
  UNION ALL
  SELECT Num + 1 FROM n WHERE Num < 5
)
SELECT Num FROM n`
      },
      {
        title: 'Orders per month, including empty months',
        sql: `WITH RECURSIVE m AS (
  SELECT DATE '2026-01-01' AS MonthStart
  UNION ALL
  SELECT CAST(MonthStart + INTERVAL '1 month' AS DATE) FROM m WHERE MonthStart < DATE '2026-12-01'
)
SELECT m.MonthStart, COUNT(o.OrderID) AS Orders
FROM m
LEFT JOIN Orders o ON CAST(DATE_TRUNC('month', o.OrderDate) AS DATE) = m.MonthStart
GROUP BY m.MonthStart
ORDER BY m.MonthStart`,
        tsql: `WITH m AS (
  SELECT CAST('2026-01-01' AS DATE) AS MonthStart
  UNION ALL
  SELECT DATEADD(month, 1, MonthStart) FROM m WHERE MonthStart < '2026-12-01'
)
SELECT m.MonthStart, COUNT(o.OrderID) AS Orders
FROM m
LEFT JOIN Orders o ON DATEFROMPARTS(YEAR(o.OrderDate), MONTH(o.OrderDate), 1) = m.MonthStart
GROUP BY m.MonthStart
ORDER BY m.MonthStart`
      }
    ]
  },

  // ───────────────────────── 6. Window functions ─────────────────────────
  {
    id: 'win-ranking',
    module: '6. Window functions',
    order: 25,
    level: 'intermediate',
    title: 'ROW_NUMBER, RANK, DENSE_RANK and PARTITION BY',
    diagram: 'window',
    bodyMd: md(`
A window function computes a value for each row using a "window" of related rows, **without collapsing** them the way GROUP BY does. Syntax: ~function() OVER (PARTITION BY ... ORDER BY ...)~.

- ~PARTITION BY~ splits rows into independent groups (like GROUP BY, but rows stay). Omit it for one big group.
- ~ORDER BY~ inside OVER defines the ranking order. It is independent of the final ORDER BY.

The three ranking functions differ only on ties:

| Price | ROW_NUMBER | RANK | DENSE_RANK |
|---|---|---|---|
| 90 | 1 | 1 | 1 |
| 80 | 2 | 2 | 2 |
| 80 | 3 | 2 | 2 |
| 70 | 4 | 4 | 3 |

- **ROW_NUMBER**: unique 1,2,3... Ties broken arbitrarily unless you add a tiebreaker column.
- **RANK**: ties share a rank, then a gap.
- **DENSE_RANK**: ties share a rank, no gap.

Rules and traps:
- Window functions are evaluated at the SELECT step, so you cannot use them in WHERE or HAVING. Wrap in a CTE or derived table and filter outside.
- ROW_NUMBER requires ORDER BY in OVER (T-SQL). If the order is not deterministic, results can change between runs.
- Aggregates work as window functions too: ~SUM(x) OVER (PARTITION BY g)~ gives each row its group total, handy for "share of group".

**Interview angle:** "Explain the difference between RANK, DENSE_RANK and ROW_NUMBER", usually followed by a live query like "rank products by price within each category".
`),
    examples: [
      {
        title: 'Three ranking functions side by side',
        sql: `SELECT Category, Name, UnitPrice,
  ROW_NUMBER() OVER (PARTITION BY Category ORDER BY UnitPrice DESC) AS RowNum,
  RANK() OVER (PARTITION BY Category ORDER BY UnitPrice DESC) AS Rnk,
  DENSE_RANK() OVER (PARTITION BY Category ORDER BY UnitPrice DESC) AS DenseRnk
FROM Products
ORDER BY Category, UnitPrice DESC, Name`
      },
      {
        title: 'Share of group with a windowed SUM',
        sql: `SELECT Category, Name, UnitPrice,
  ROUND(100.0 * UnitPrice / SUM(UnitPrice) OVER (PARTITION BY Category), 1) AS PctOfCategory
FROM Products ORDER BY Category, UnitPrice DESC, Name`
      },
      {
        title: 'Cannot filter on a window function directly',
        sql: `SELECT * FROM (
  SELECT ProductID, Name, UnitPrice, RANK() OVER (ORDER BY UnitPrice DESC) AS Rnk FROM Products
) t
WHERE Rnk <= 3
ORDER BY Rnk, ProductID`,
        note: 'Putting RANK() in WHERE directly is an error; wrap it first.'
      }
    ]
  },
  {
    id: 'win-topn',
    module: '6. Window functions',
    order: 26,
    level: 'advanced',
    title: 'Top N per group',
    diagram: 'window',
    bodyMd: md(`
"Top 3 products per category", "latest order per customer", "biggest invoice per country". The pattern is always the same:

1. Compute the metric per row or per group.
2. Rank within the group with ~ROW_NUMBER() OVER (PARTITION BY group ORDER BY metric DESC)~.
3. In an outer query, keep ~rn <= N~.

~~~
WITH ranked AS (
  SELECT ..., ROW_NUMBER() OVER (PARTITION BY CustomerID ORDER BY OrderDate DESC, OrderID DESC) AS rn
  FROM Orders
)
SELECT * FROM ranked WHERE rn = 1
~~~

Which function?
- **ROW_NUMBER** when you want exactly N rows per group, even if values tie. Add a tiebreaker such as the key.
- **RANK / DENSE_RANK** when ties should all be included ("everyone who shares the top price").

Alternatives and why they lose:
- ~TOP (1)~ per group needs ~CROSS APPLY~ in T-SQL (valid, and fast with the right index), but is not portable.
- Correlated ~MAX()~ subquery returns the date but duplicates rows on ties and does not give you the other columns easily.
- ~GROUP BY~ cannot return non-aggregated columns of the winning row.

Index tip: an index on (group column, order column DESC) makes the ROW_NUMBER sort cheap.

Remember the filter is in the outer query because windows are evaluated after WHERE.

**Interview angle:** "Return the most recent order for each customer." This is the single most common live window question. State your tiebreaker aloud.
`),
    examples: [
      {
        title: 'Most recent order per customer',
        sql: `WITH ranked AS (
  SELECT OrderID, CustomerID, OrderDate, Status,
    ROW_NUMBER() OVER (PARTITION BY CustomerID ORDER BY OrderDate DESC, OrderID DESC) AS rn
  FROM Orders
)
SELECT OrderID, CustomerID, OrderDate, Status FROM ranked WHERE rn = 1 ORDER BY CustomerID`,
        tsql: `;WITH ranked AS (
  SELECT OrderID, CustomerID, OrderDate, Status,
    ROW_NUMBER() OVER (PARTITION BY CustomerID ORDER BY OrderDate DESC, OrderID DESC) AS rn
  FROM Orders
)
SELECT OrderID, CustomerID, OrderDate, Status FROM ranked WHERE rn = 1 ORDER BY CustomerID`
      },
      {
        title: 'Top 2 products by revenue in each category',
        sql: `WITH rev AS (
  SELECT p.Category, p.Name, SUM(ol.Qty * ol.UnitPrice) AS Revenue
  FROM Products p JOIN OrderLines ol ON ol.ProductID = p.ProductID
  GROUP BY p.Category, p.Name
),
ranked AS (
  SELECT Category, Name, Revenue, ROW_NUMBER() OVER (PARTITION BY Category ORDER BY Revenue DESC, Name) AS rn FROM rev
)
SELECT Category, Name, Revenue FROM ranked WHERE rn <= 2 ORDER BY Category, rn`,
        tsql: `;WITH rev AS (
  SELECT p.Category, p.Name, SUM(ol.Qty * ol.UnitPrice) AS Revenue
  FROM Products p JOIN OrderLines ol ON ol.ProductID = p.ProductID
  GROUP BY p.Category, p.Name
),
ranked AS (
  SELECT Category, Name, Revenue, ROW_NUMBER() OVER (PARTITION BY Category ORDER BY Revenue DESC, Name) AS rn FROM rev
)
SELECT Category, Name, Revenue FROM ranked WHERE rn <= 2 ORDER BY Category, rn`
      },
      {
        title: 'Alternative: CROSS APPLY (T-SQL only)',
        sql: `SELECT c.CustomerID, c.Name, lo.OrderID, lo.OrderDate
FROM Customers c
JOIN LATERAL (SELECT o.OrderID, o.OrderDate FROM Orders o WHERE o.CustomerID = c.CustomerID ORDER BY o.OrderDate DESC, o.OrderID DESC LIMIT 1) lo ON TRUE
ORDER BY c.CustomerID`,
        tsql: `SELECT c.CustomerID, c.Name, lo.OrderID, lo.OrderDate
FROM Customers c
CROSS APPLY (SELECT TOP (1) o.OrderID, o.OrderDate FROM Orders o WHERE o.CustomerID = c.CustomerID ORDER BY o.OrderDate DESC, o.OrderID DESC) lo
ORDER BY c.CustomerID`,
        note: 'CROSS APPLY is the T-SQL name for Postgres LATERAL. Customers with no orders drop out; use OUTER APPLY / LEFT JOIN LATERAL to keep them.'
      }
    ]
  },
  {
    id: 'win-running',
    module: '6. Window functions',
    order: 27,
    level: 'advanced',
    title: 'Running totals and window frames',
    diagram: 'window',
    bodyMd: md(`
A running total is an aggregate window with an ORDER BY:

~~~
SUM(Amount) OVER (ORDER BY IssuedDate, InvoiceID ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
~~~

The **frame** (~ROWS BETWEEN ... AND ...~) says which rows around the current one are included.
- ~UNBOUNDED PRECEDING~: from the first row of the partition.
- ~n PRECEDING / n FOLLOWING~: a sliding window, e.g. a 3-row moving average: ~ROWS BETWEEN 2 PRECEDING AND CURRENT ROW~.
- ~CURRENT ROW~.

**The default-frame trap.** If you write ~SUM(x) OVER (ORDER BY d)~ with no frame, the default is ~RANGE UNBOUNDED PRECEDING~ to current row. RANGE treats rows with the same ORDER BY value as peers, so two invoices on the same date both show the same running total (the sum including both). It is also slower on SQL Server because RANGE uses an on-disk worktable. Always write ~ROWS~ explicitly and add a unique tiebreaker to the ORDER BY.

Restart per group with ~PARTITION BY~: running total per customer.

Related:
- ~SUM(x) OVER ()~: grand total on every row (for percent of total).
- ~FIRST_VALUE / LAST_VALUE~: LAST_VALUE with the default frame returns the current row, not the last one, for the same reason. Set the frame to ~UNBOUNDED FOLLOWING~.

Before window functions (SQL Server 2012) you needed a self join or a correlated subquery. If you meet an old version, expect that.

**Interview angle:** "Show a running total of invoiced amount by date" and "why do two rows with the same date show the same total?" (RANGE default).
`),
    examples: [
      {
        title: 'Running total of invoices',
        sql: `SELECT InvoiceID, IssuedDate, Amount,
  SUM(Amount) OVER (ORDER BY IssuedDate, InvoiceID ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS RunningTotal
FROM Invoices ORDER BY IssuedDate, InvoiceID`
      },
      {
        title: 'Running total restarting per customer',
        sql: `SELECT o.CustomerID, i.InvoiceID, i.IssuedDate, i.Amount,
  SUM(i.Amount) OVER (PARTITION BY o.CustomerID ORDER BY i.IssuedDate, i.InvoiceID ROWS UNBOUNDED PRECEDING) AS CustomerRunning
FROM Invoices i JOIN Orders o ON o.OrderID = i.OrderID
ORDER BY o.CustomerID, i.IssuedDate, i.InvoiceID`
      },
      {
        title: '3-invoice moving average',
        sql: `SELECT InvoiceID, IssuedDate, Amount,
  ROUND(AVG(Amount) OVER (ORDER BY IssuedDate, InvoiceID ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS MovingAvg3
FROM Invoices ORDER BY IssuedDate, InvoiceID`
      }
    ]
  },
  {
    id: 'win-lag-lead',
    module: '6. Window functions',
    order: 28,
    level: 'advanced',
    title: 'LAG and LEAD',
    diagram: 'window',
    bodyMd: md(`
~LAG(col, n, default)~ reads the value from n rows **before** the current row in the window order; ~LEAD~ reads from n rows after. Default n is 1, default fallback is NULL.

This replaces self joins like "join each row to the previous one":

~~~
LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID)
~~~

Uses in support work:
- **Gaps between events**: days since the customer's previous order, time between a status change and the next.
- **Change detection**: compare a value to the previous value (price changed? status changed?).
- **Missing sequence numbers**: ~LEAD(Id) - Id > 1~ finds gaps in a series (a missing document number in an invoice run can be an audit issue).

Details:
- The first row of each partition has no previous row, so LAG is NULL (unless you pass a default). Handle it with ~COALESCE~ or by filtering ~WHERE prev IS NOT NULL~ in an outer query.
- You must supply ORDER BY in OVER. Add a tiebreaker.
- You cannot filter on LAG in WHERE of the same query. Wrap in a CTE.
- Date arithmetic differs: ~DATEDIFF(day, prev, curr)~ in T-SQL, ~curr - prev~ in Postgres.

Compared with a self join, LAG is shorter, easier to read and usually faster.

**Interview angle:** "For each customer, show the number of days between consecutive orders" or "find gaps in invoice numbers".
`),
    examples: [
      {
        title: 'Days since previous order per customer',
        sql: `SELECT CustomerID, OrderID, OrderDate,
  LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID) AS PrevOrderDate,
  OrderDate - LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID) AS DaysSincePrev
FROM Orders ORDER BY CustomerID, OrderDate, OrderID`,
        tsql: `SELECT CustomerID, OrderID, OrderDate,
  LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID) AS PrevOrderDate,
  DATEDIFF(day, LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID), OrderDate) AS DaysSincePrev
FROM Orders ORDER BY CustomerID, OrderDate, OrderID`,
        note: 'date - date gives integer days in Postgres.'
      },
      {
        title: 'Gaps in invoice numbers with LEAD',
        sql: `WITH x AS (
  SELECT InvoiceID, LEAD(InvoiceID) OVER (ORDER BY InvoiceID) AS NextID FROM Invoices
)
SELECT InvoiceID, NextID, NextID - InvoiceID - 1 AS MissingCount FROM x WHERE NextID - InvoiceID > 1`,
        tsql: `;WITH x AS (
  SELECT InvoiceID, LEAD(InvoiceID) OVER (ORDER BY InvoiceID) AS NextID FROM Invoices
)
SELECT InvoiceID, NextID, NextID - InvoiceID - 1 AS MissingCount FROM x WHERE NextID - InvoiceID > 1`
      },
      {
        title: 'Default value for the first row',
        sql: `SELECT InvoiceID, Amount, Amount - LAG(Amount, 1, 0) OVER (ORDER BY InvoiceID) AS ChangeFromPrevious FROM Invoices ORDER BY InvoiceID`
      }
    ]
  },
  {
    id: 'win-dedupe',
    module: '6. Window functions',
    order: 29,
    level: 'expert',
    title: 'De-duplication with ROW_NUMBER',
    diagram: 'window',
    bodyMd: md(`
Duplicates are everywhere in ERP master data: the same customer keyed twice by two people, an import run twice. The pattern:

1. Decide what makes two rows "the same" (~PARTITION BY Name, Country~).
2. Decide which to keep (~ORDER BY CustomerID~ keeps the oldest id; or by latest activity).
3. Number them with ROW_NUMBER. Rows with ~rn = 1~ are keepers, ~rn > 1~ are duplicates.

~~~
SELECT *, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers
~~~

**Always SELECT first.** Review exactly which rows are marked as duplicates before you delete anything.

**T-SQL trick**: you can DELETE through a CTE; SQL Server removes the underlying rows:
~~~
WITH d AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers)
DELETE FROM d WHERE rn > 1;
~~~
Postgres cannot delete through a CTE like this; use ~DELETE ... WHERE CustomerID IN (SELECT ... WHERE rn > 1)~.

**But in a real ERP, do not just delete.** The duplicate customer probably has orders, invoices and contacts pointing at it. A foreign key will block the delete (good), or without one you create orphans (bad). The right fix is to re-point the child rows to the surviving id (UPDATE), then delete or deactivate the duplicate, inside a transaction, with a before/after count. In Jeeves-like systems prefer the application's merge function if it has one.

Also decide what "same" means: trailing spaces, case, or punctuation may hide duplicates (~UPPER(TRIM(Name))~).

**Interview angle:** "Delete duplicate rows but keep one." Mention SELECT first, tiebreaker, child rows, and transaction.
`),
    examples: [
      {
        title: 'Mark duplicates (preview only)',
        sql: `SELECT CustomerID, Name, Country, rn FROM (
  SELECT CustomerID, Name, Country, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers
) t
WHERE Name IN (SELECT Name FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1)
ORDER BY Name, rn`
      },
      {
        title: 'Which rows would be removed',
        sql: `WITH d AS (
  SELECT CustomerID, Name, Country, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers
)
SELECT CustomerID, Name, Country FROM d WHERE rn > 1`,
        tsql: `;WITH d AS (
  SELECT CustomerID, Name, Country, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers
)
SELECT CustomerID, Name, Country FROM d WHERE rn > 1`
      },
      {
        title: 'Does the duplicate have orders? (re-point before delete)',
        sql: `SELECT c.CustomerID, c.Name, COUNT(o.OrderID) AS Orders
FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID
WHERE c.Name IN (SELECT Name FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1)
GROUP BY c.CustomerID, c.Name ORDER BY c.Name, c.CustomerID`
      },
      {
        title: 'T-SQL delete via CTE (do not run blindly)',
        sql: `SELECT 'T-SQL only: WITH d AS (... ROW_NUMBER() ...) DELETE FROM d WHERE rn > 1' AS Pattern`,
        tsql: `SELECT * INTO #CustomersCopy FROM Customers;
;WITH d AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM #CustomersCopy
)
DELETE FROM d WHERE rn > 1;
SELECT @@ROWCOUNT AS RowsDeleted;
DROP TABLE #CustomersCopy;`,
        note: 'Runs on a temp-table copy because the real duplicate has orders and the foreign key would block the delete. On real data you would first repoint the orders to the surviving CustomerID.'
      }
    ]
  },

  // ───────────────────────── 7. Modifying data safely ─────────────────────────
  {
    id: 'mod-insert-update-delete',
    module: '7. Modifying data safely',
    order: 30,
    level: 'intermediate',
    title: 'INSERT, UPDATE (with join) and DELETE',
    bodyMd: md(`
**INSERT**: always list the columns; positional inserts break when a column is added.
~~~
INSERT INTO Warehouses (WarehouseID, Name, City, Country) VALUES (99, 'Test', 'Oslo', 'Norway');
INSERT INTO Archive (a, b) SELECT a, b FROM Source WHERE ...;   -- insert from a query
~~~

**UPDATE**: without WHERE it updates **every row**. The most expensive typo in support.
~~~
UPDATE Orders SET SyncStatus = 'Pending' WHERE SyncStatus = 'Failed';
~~~

**UPDATE with a join** (set values from another table), syntax differs:

| | Syntax |
|---|---|
| SQL Server | ~UPDATE o SET o.x = c.y FROM Orders o JOIN Customers c ON ... WHERE ...~ |
| Postgres | ~UPDATE Orders SET x = c.y FROM Customers c WHERE c.CustomerID = Orders.CustomerID AND ...~ |

In T-SQL the alias after UPDATE is the table being changed; the FROM clause provides the join. If the join matches several source rows for one target row, SQL Server picks one **arbitrarily** and does not warn you. Check that the join is one-to-one.

**DELETE**: same rule, no WHERE means every row. ~TRUNCATE TABLE~ removes all rows fast, cannot be filtered, and is blocked by foreign keys. Deletes can also fail on FK constraints, which is protection, not a nuisance.

**The safe habit**
1. Write the filter as a SELECT first. Check the row count and a few rows.
2. Change SELECT to UPDATE/DELETE, keeping the exact same WHERE.
3. Run inside a transaction and check the row count.

All examples below run inside BEGIN ... ROLLBACK, so the practice data stays unchanged.

**Interview angle:** "How do you update a table from another table?" and "What do you do before running a DELETE in production?"
`),
    examples: [
      {
        title: 'INSERT then check (rolled back)',
        sql: `BEGIN;
INSERT INTO Warehouses (WarehouseID, Name, City, Country) VALUES (99, 'Test Warehouse', 'Oslo', 'Norway');
SELECT * FROM Warehouses WHERE WarehouseID = 99;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
INSERT INTO Warehouses (WarehouseID, Name, City, Country) VALUES (99, 'Test Warehouse', 'Oslo', 'Norway');
SELECT * FROM Warehouses WHERE WarehouseID = 99;
ROLLBACK TRANSACTION;`
      },
      {
        title: 'UPDATE with a join (rolled back)',
        sql: `BEGIN;
UPDATE Orders SET SyncStatus = 'Pending'
FROM Customers c
WHERE c.CustomerID = Orders.CustomerID AND c.Country = 'Sweden' AND Orders.SyncStatus = 'Failed';
SELECT OrderID, SyncStatus FROM Orders WHERE SyncStatus = 'Pending' ORDER BY OrderID;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
UPDATE o SET o.SyncStatus = 'Pending'
FROM Orders o
JOIN Customers c ON c.CustomerID = o.CustomerID
WHERE c.Country = 'Sweden' AND o.SyncStatus = 'Failed';
SELECT OrderID, SyncStatus FROM Orders WHERE SyncStatus = 'Pending' ORDER BY OrderID;
ROLLBACK TRANSACTION;`,
        note: 'SELECT-first version: replace UPDATE ... SET with SELECT and keep the same FROM/WHERE.'
      },
      {
        title: 'DELETE with a subquery (rolled back)',
        sql: `BEGIN;
DELETE FROM OrderLines WHERE OrderID IN (SELECT OrderID FROM Orders WHERE Status = 'Cancelled');
SELECT COUNT(*) AS LinesLeft FROM OrderLines;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
DELETE FROM OrderLines WHERE OrderID IN (SELECT OrderID FROM Orders WHERE Status = 'Cancelled');
SELECT COUNT(*) AS LinesLeft FROM OrderLines;
ROLLBACK TRANSACTION;`
      }
    ]
  },
  {
    id: 'mod-transactions',
    module: '7. Modifying data safely',
    order: 31,
    level: 'intermediate',
    title: 'Transactions: BEGIN, COMMIT, ROLLBACK',
    bodyMd: md(`
A transaction groups statements so they succeed or fail together (atomicity). The ACID basics: Atomic, Consistent, Isolated, Durable.

T-SQL:
~~~
BEGIN TRANSACTION;
  UPDATE ...;
  -- check the result with SELECT / @@ROWCOUNT
COMMIT TRANSACTION;     -- keep
-- or
ROLLBACK TRANSACTION;   -- undo everything since BEGIN
~~~

Defaults and behaviour you must know:
- SQL Server runs in **autocommit** by default: each statement is its own transaction and commits immediately. No BEGIN means no undo.
- Locks taken by a transaction are held **until COMMIT or ROLLBACK**. An open transaction left in a SSMS tab is a classic cause of blocking: everyone else waits on you. Always finish what you start; ~SELECT @@TRANCOUNT~ tells you if you still have one open.
- Some errors do not abort the transaction automatically. ~SET XACT_ABORT ON~ makes any runtime error roll back the whole transaction. Use it in scripts.
- Robust pattern with ~TRY/CATCH~:
~~~
BEGIN TRY
  BEGIN TRANSACTION; ...; COMMIT;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK;
  THROW;
END CATCH
~~~
- DDL (CREATE/ALTER) is transactional in both SQL Server and Postgres, but not in MySQL.
- Postgres: BEGIN/COMMIT/ROLLBACK, and a failed statement leaves the transaction in an aborted state until you ROLLBACK.

Practice rule: in a production fix, run UPDATE inside BEGIN TRANSACTION, verify counts and sample rows, and only then COMMIT. If the count is not what you expected, ROLLBACK.

**Interview angle:** "What happens if you forget to commit?" (locks, blocking) and "How do you make a multi-step update safe?"
`),
    examples: [
      {
        title: 'Update, verify, roll back',
        sql: `BEGIN;
UPDATE Products SET UnitPrice = UnitPrice * 1.10 WHERE Category = (SELECT Category FROM Products ORDER BY ProductID LIMIT 1);
SELECT ProductID, Name, UnitPrice FROM Products ORDER BY ProductID LIMIT 5;
ROLLBACK;
SELECT ProductID, Name, UnitPrice FROM Products ORDER BY ProductID LIMIT 5;`,
        tsql: `BEGIN TRANSACTION;
UPDATE Products SET UnitPrice = UnitPrice * 1.10 WHERE Category = (SELECT TOP (1) Category FROM Products ORDER BY ProductID);
SELECT TOP (5) ProductID, Name, UnitPrice FROM Products ORDER BY ProductID;
ROLLBACK TRANSACTION;
SELECT TOP (5) ProductID, Name, UnitPrice FROM Products ORDER BY ProductID;`,
        note: 'The two SELECTs show changed prices inside the transaction and the originals after the rollback.'
      },
      {
        title: 'Robust T-SQL pattern with TRY/CATCH',
        sql: `SELECT 'See tsql tab: BEGIN TRY / BEGIN TRANSACTION / COMMIT / BEGIN CATCH / ROLLBACK / THROW' AS Pattern`,
        tsql: `SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
    UPDATE Orders SET SyncStatus = 'Pending' WHERE SyncStatus = 'Failed';
    SELECT @@ROWCOUNT AS RowsChanged;
  ROLLBACK TRANSACTION;  -- use COMMIT TRANSACTION when you are sure
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;`
      },
      {
        title: 'Is a transaction left open?',
        sql: `SELECT 'Postgres: SELECT txid_current_if_assigned()' AS Hint`,
        tsql: `SELECT @@TRANCOUNT AS OpenTransactions`,
        note: 'If this is above 0 in your own session, COMMIT or ROLLBACK before you walk away.'
      }
    ]
  },
  {
    id: 'mod-output-rowcount',
    module: '7. Modifying data safely',
    order: 32,
    level: 'advanced',
    title: 'SELECT-first, @@ROWCOUNT and OUTPUT',
    bodyMd: md(`
Three tools for knowing exactly what a data change did.

**1. SELECT first.** Turn your UPDATE/DELETE into a SELECT with the same FROM and WHERE and read the rows. "I expected 3 and it says 3,000" is cheap to find out before the change, expensive after.

**2. @@ROWCOUNT** (T-SQL): rows affected by the previous statement. Read it **immediately**; the next statement resets it, including a plain ~IF~ or ~SET~ in some cases. Save it: ~DECLARE @n INT = @@ROWCOUNT;~. Postgres reports "UPDATE 3" in the client, or use ~GET DIAGNOSTICS~ inside PL/pgSQL.

**3. OUTPUT clause** (T-SQL): returns the changed rows, with ~inserted.~ (new values) and ~deleted.~ (old values), as part of the statement itself. It gives you an audit trail of what you touched:
~~~
UPDATE Orders SET SyncStatus = 'Pending'
OUTPUT inserted.OrderID, deleted.SyncStatus AS OldStatus, inserted.SyncStatus AS NewStatus
WHERE SyncStatus = 'Failed';
~~~
You can ~OUTPUT ... INTO #Audit~ to keep the rows for a rollback script. Postgres has ~RETURNING~, which returns only the new values (no old ones) for UPDATE.

Why this matters in support: before a data fix, save the original values somewhere (a backup table, or OUTPUT INTO) so you can revert a single row without restoring the database. Many 2nd-line teams require it for change approval.

Also: ~SELECT ... INTO NewTable FROM Table WHERE ...~ (T-SQL) or ~CREATE TABLE x AS SELECT ...~ (Postgres) makes a quick backup copy of the rows you are about to change.

**Interview angle:** "How do you prove what a fix changed?" Talk about counts, OUTPUT and a backup copy.
`),
    examples: [
      {
        title: 'RETURNING / OUTPUT (rolled back)',
        sql: `BEGIN;
UPDATE Orders SET SyncStatus = 'Pending' WHERE SyncStatus = 'Failed' RETURNING OrderID, SyncStatus;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
UPDATE Orders SET SyncStatus = 'Pending'
OUTPUT inserted.OrderID, deleted.SyncStatus AS OldStatus, inserted.SyncStatus AS NewStatus
WHERE SyncStatus = 'Failed';
ROLLBACK TRANSACTION;`,
        note: 'OUTPUT can show old and new; RETURNING shows new only.'
      },
      {
        title: 'Rowcount as a guard',
        sql: `SELECT COUNT(*) AS WouldChange FROM Orders WHERE SyncStatus = 'Failed'`,
        tsql: `BEGIN TRANSACTION;
UPDATE Orders SET SyncStatus = 'Pending' WHERE SyncStatus = 'Failed';
DECLARE @n INT = @@ROWCOUNT;
IF @n <> 2
BEGIN
  ROLLBACK TRANSACTION;
  PRINT 'Unexpected row count, rolled back';
END
ELSE
BEGIN
  PRINT 'Row count OK (rolled back anyway in this demo)';
  ROLLBACK TRANSACTION;
END`,
        note: 'The seed has 2 Failed orders, so the guard expects 2.'
      },
      {
        title: 'Backup the rows first',
        sql: `BEGIN;
CREATE TEMP TABLE Backup_Orders AS SELECT * FROM Orders WHERE SyncStatus = 'Failed';
SELECT COUNT(*) AS BackedUp FROM Backup_Orders;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
SELECT * INTO #Backup_Orders FROM Orders WHERE SyncStatus = 'Failed';
SELECT COUNT(*) AS BackedUp FROM #Backup_Orders;
ROLLBACK TRANSACTION;`
      }
    ]
  },
  {
    id: 'mod-merge',
    module: '7. Modifying data safely',
    order: 33,
    level: 'expert',
    title: 'Upsert and MERGE (with caution)',
    bodyMd: md(`
An **upsert** means "update the row if it exists, otherwise insert it".

**T-SQL MERGE**
~~~
MERGE Inventory AS t
USING (SELECT 1 AS WarehouseID, 5 AS ProductID, 40 AS QtyOnHand) AS s
   ON t.WarehouseID = s.WarehouseID AND t.ProductID = s.ProductID
WHEN MATCHED THEN UPDATE SET t.QtyOnHand = s.QtyOnHand
WHEN NOT MATCHED THEN INSERT (WarehouseID, ProductID, QtyOnHand, ReorderLevel) VALUES (s.WarehouseID, s.ProductID, s.QtyOnHand, 0);
~~~
It must end with a semicolon.

Why "with caution": MERGE has a long record of bugs in SQL Server (race conditions under concurrency, errors with triggers, filtered indexes, indexed views). Many experienced DBAs avoid it in OLTP code. Safer patterns:
- Two statements in one transaction: ~UPDATE ... WHERE key = @k~, then ~IF @@ROWCOUNT = 0 INSERT ...~, with ~WITH (UPDLOCK, SERIALIZABLE)~ to prevent two sessions both inserting.
- If you do use MERGE, add ~WITH (HOLDLOCK)~ on the target and test under concurrency.

The source must produce **at most one row per target key**, otherwise MERGE raises an error ("attempted to UPDATE or DELETE the same row more than once").

**Postgres**: ~INSERT ... ON CONFLICT (key) DO UPDATE SET ...~ is the upsert; PG 15 and later also has MERGE.

Lesson for support: be wary of integration jobs that use MERGE for syncing orders. When a sync "silently duplicated" or "overwrote" rows, check the match key first (is it unique? is it the whole key?).

**Interview angle:** "How do you insert a row if it does not exist, safely?" The safe answer shows awareness of the race condition between the check and the insert.
`),
    examples: [
      {
        title: 'Upsert one stock row (rolled back)',
        sql: `BEGIN;
INSERT INTO Inventory (WarehouseID, ProductID, QtyOnHand, ReorderLevel) VALUES (1, 1, 77, 10)
ON CONFLICT (WarehouseID, ProductID) DO UPDATE SET QtyOnHand = EXCLUDED.QtyOnHand;
SELECT WarehouseID, ProductID, QtyOnHand FROM Inventory WHERE WarehouseID = 1 AND ProductID = 1;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
MERGE Inventory WITH (HOLDLOCK) AS t
USING (SELECT 1 AS WarehouseID, 1 AS ProductID, 77 AS QtyOnHand, 10 AS ReorderLevel) AS s
   ON t.WarehouseID = s.WarehouseID AND t.ProductID = s.ProductID
WHEN MATCHED THEN UPDATE SET t.QtyOnHand = s.QtyOnHand
WHEN NOT MATCHED THEN INSERT (WarehouseID, ProductID, QtyOnHand, ReorderLevel)
     VALUES (s.WarehouseID, s.ProductID, s.QtyOnHand, s.ReorderLevel);
SELECT WarehouseID, ProductID, QtyOnHand FROM Inventory WHERE WarehouseID = 1 AND ProductID = 1;
ROLLBACK TRANSACTION;`
      },
      {
        title: 'Two-step upsert pattern (T-SQL)',
        sql: `SELECT 'UPDATE first, INSERT if @@ROWCOUNT = 0, inside one transaction with UPDLOCK, SERIALIZABLE' AS Pattern`,
        tsql: `BEGIN TRANSACTION;
UPDATE Inventory WITH (UPDLOCK, SERIALIZABLE) SET QtyOnHand = 77 WHERE WarehouseID = 1 AND ProductID = 1;
IF @@ROWCOUNT = 0
  INSERT INTO Inventory (WarehouseID, ProductID, QtyOnHand, ReorderLevel) VALUES (1, 1, 77, 10);
ROLLBACK TRANSACTION;`
      }
    ]
  },

  // ───────────────────────── 8. SQL Server specifics ─────────────────────────
  {
    id: 'ss-strings',
    module: '8. SQL Server specifics',
    order: 34,
    level: 'intermediate',
    title: 'String functions',
    bodyMd: md(`
The T-SQL string toolbox, with the quirks:

| Task | T-SQL | Postgres |
|---|---|---|
| Length | ~LEN(s)~ (ignores trailing spaces) / ~DATALENGTH(s)~ (bytes) | ~LENGTH(s)~ |
| Substring | ~SUBSTRING(s, start, length)~ (1-based, length required) | ~SUBSTRING(s FROM a FOR n)~ |
| Find position | ~CHARINDEX(find, s)~ (0 if not found) | ~POSITION(find IN s)~ / ~STRPOS~ |
| Concatenate | ~s1 + s2~ or ~CONCAT(a,b,...)~ | ~s1 \\|\\| s2~ or ~CONCAT~ |
| Left/right | ~LEFT(s,n)~, ~RIGHT(s,n)~ | same |
| Trim | ~TRIM~ (2017+), ~LTRIM~, ~RTRIM~ | ~TRIM~ |
| Replace | ~REPLACE(s, a, b)~ | same |
| Join rows into a list | ~STRING_AGG(col, ', ') WITHIN GROUP (ORDER BY col)~ (2017+) | ~STRING_AGG(col, ', ' ORDER BY col)~ |

Traps:
- ~+~ with NULL gives NULL; ~CONCAT~ treats NULL as an empty string. ~'Order ' + 5~ fails (int to varchar conversion); use ~CONCAT~ or ~CAST~.
- ~LEN('abc   ')~ is 3. If trailing spaces matter, use DATALENGTH or append a character.
- SUBSTRING with CHARINDEX = 0 when the character is missing gives odd results; guard with CASE.
- ~STRING_AGG~ does not exist before SQL Server 2017. The old workaround is ~FOR XML PATH('')~. You will still see it in legacy ERP queries.
- ~STRING_AGG~ ordering needs ~WITHIN GROUP~, otherwise the order is arbitrary.

Typical task: extract the domain from an email: ~SUBSTRING(Email, CHARINDEX('@', Email) + 1, LEN(Email))~.

**Interview angle:** "Split the email into user and domain", "build a comma-separated list of products per order" (STRING_AGG).
`),
    examples: [
      {
        title: 'Email domain extraction',
        sql: `SELECT Name, Email, SUBSTRING(Email FROM POSITION('@' IN Email) + 1) AS Domain FROM Customers WHERE Email IS NOT NULL ORDER BY CustomerID LIMIT 8`,
        tsql: `SELECT TOP (8) Name, Email, SUBSTRING(Email, CHARINDEX('@', Email) + 1, LEN(Email)) AS Domain FROM Customers WHERE Email IS NOT NULL ORDER BY CustomerID`
      },
      {
        title: 'CONCAT with a NULL',
        sql: `SELECT Name, CONCAT(Name, ' <', Email, '>') AS ViaConcat, Name || ' <' || Email || '>' AS ViaOperator FROM Customers ORDER BY CustomerID LIMIT 5`,
        tsql: `SELECT TOP (5) Name, CONCAT(Name, ' <', Email, '>') AS ViaConcat, Name + ' <' + Email + '>' AS ViaPlus FROM Customers ORDER BY CustomerID`,
        note: 'For customers with a NULL Email, the operator gives NULL; CONCAT keeps the rest.'
      },
      {
        title: 'Products per order as a list',
        sql: `SELECT ol.OrderID, STRING_AGG(p.SKU, ', ' ORDER BY p.SKU) AS SKUs
FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID
GROUP BY ol.OrderID ORDER BY ol.OrderID`,
        tsql: `SELECT ol.OrderID, STRING_AGG(p.SKU, ', ') WITHIN GROUP (ORDER BY p.SKU) AS SKUs
FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID
GROUP BY ol.OrderID ORDER BY ol.OrderID`
      }
    ]
  },
  {
    id: 'ss-dates',
    module: '8. SQL Server specifics',
    order: 35,
    level: 'intermediate',
    title: 'Date functions',
    bodyMd: md(`
Core T-SQL date functions:

| Task | T-SQL | Postgres |
|---|---|---|
| Now | ~GETDATE()~ (datetime), ~SYSDATETIME()~ (datetime2), ~GETUTCDATE()~ | ~NOW()~ |
| Today (date only) | ~CAST(GETDATE() AS DATE)~ | ~CURRENT_DATE~ |
| Add | ~DATEADD(day, 30, d)~ | ~d + INTERVAL '30 days'~ |
| Difference | ~DATEDIFF(day, a, b)~ | ~b - a~ (dates) |
| Parts | ~YEAR(d)~, ~MONTH(d)~, ~DATEPART(week, d)~, ~DATENAME(month, d)~ | ~EXTRACT(YEAR FROM d)~ |
| End of month | ~EOMONTH(d)~ | ~date_trunc~ trick |
| Format | ~FORMAT(d, 'yyyy-MM')~ | ~to_char(d, 'YYYY-MM')~ |

Traps:
- **DATEDIFF counts boundaries crossed, not elapsed time.** ~DATEDIFF(year, '2026-12-31', '2027-01-01')~ is 1 although one day passed. For ages in days it is fine; for months or years be careful.
- ~DATEDIFF(day, a, b)~ is b minus a: argument order matters. A negative result usually means swapped arguments.
- ~FORMAT~ is convenient but slow (CLR based). Do not use it on millions of rows or in WHERE; use ~YEAR/MONTH~ or ~EOMONTH~ instead.
- Comparing a datetime column with a date: ~WHERE OrderDate = '2026-03-05'~ misses rows with a time part. Use a half-open range.
- Date string literals: use the unambiguous ISO form ~'20260305'~ or ~'2026-03-05'~ with DATE/DATETIME2. With old DATETIME, ~'2026-03-05'~ can be read as year-day-month under some language settings (e.g. British). ~'YYYYMMDD'~ is always safe.
- ~GETDATE()~ returns the server's local time; when data is in UTC use ~GETUTCDATE()~.

Very common ERP question: orders older than N days that are still open (aging).

**Interview angle:** "Show orders from the last 30 days", "Group by month", "Last day of the previous month".
`),
    examples: [
      {
        title: 'Age of open orders at 1 Dec 2026',
        sql: `SELECT OrderID, OrderDate, DATE '2026-12-01' - OrderDate AS AgeDays FROM Orders WHERE Status = 'Open' ORDER BY AgeDays DESC, OrderID`,
        tsql: `SELECT OrderID, OrderDate, DATEDIFF(day, OrderDate, '2026-12-01') AS AgeDays FROM Orders WHERE Status = 'Open' ORDER BY AgeDays DESC, OrderID`
      },
      {
        title: 'Orders and revenue per month',
        sql: `SELECT EXTRACT(YEAR FROM o.OrderDate) AS Yr, EXTRACT(MONTH FROM o.OrderDate) AS Mon, COUNT(DISTINCT o.OrderID) AS Orders
FROM Orders o GROUP BY EXTRACT(YEAR FROM o.OrderDate), EXTRACT(MONTH FROM o.OrderDate) ORDER BY Yr, Mon`,
        tsql: `SELECT YEAR(o.OrderDate) AS Yr, MONTH(o.OrderDate) AS Mon, COUNT(DISTINCT o.OrderID) AS Orders
FROM Orders o GROUP BY YEAR(o.OrderDate), MONTH(o.OrderDate) ORDER BY Yr, Mon`
      },
      {
        title: 'Due date 30 days after issue, and end of the issue month',
        sql: `SELECT InvoiceID, IssuedDate,
  CAST(IssuedDate + INTERVAL '30 days' AS DATE) AS DueDate,
  CAST(DATE_TRUNC('month', IssuedDate) + INTERVAL '1 month' - INTERVAL '1 day' AS DATE) AS MonthEnd
FROM Invoices ORDER BY InvoiceID LIMIT 5`,
        tsql: `SELECT TOP (5) InvoiceID, IssuedDate, DATEADD(day, 30, IssuedDate) AS DueDate, EOMONTH(IssuedDate) AS MonthEnd
FROM Invoices ORDER BY InvoiceID`
      },
      {
        title: 'Invoice paid before it was issued',
        sql: `SELECT InvoiceID, IssuedDate, PaidDate FROM Invoices WHERE PaidDate < IssuedDate`,
        note: 'Impossible dates are a data quality issue worth reporting, not hiding.'
      }
    ]
  },
  {
    id: 'ss-null-cast',
    module: '8. SQL Server specifics',
    order: 36,
    level: 'intermediate',
    title: 'ISNULL vs COALESCE, CAST, CONVERT, TRY_CONVERT',
    bodyMd: md(`
**ISNULL(a, b)** (T-SQL only) vs **COALESCE(a, b, c, ...)** (ANSI, works everywhere):

| | ISNULL | COALESCE |
|---|---|---|
| Arguments | exactly 2 | 2 or more |
| Result type | type of the **first** argument | highest precedence of all |
| Portable | no | yes |

The type rule bites: ~ISNULL(@s, 'long text here')~ where ~@s~ is ~VARCHAR(3)~ **truncates** the replacement to 3 characters. COALESCE does not. Default to COALESCE unless you have a performance reason.

~NULLIF(a, b)~ returns NULL if a = b. Use it to avoid divide by zero: ~x / NULLIF(y, 0)~.

**Conversions**
- ~CAST(x AS type)~: ANSI, portable.
- ~CONVERT(type, x, style)~: T-SQL, with a style number for dates, e.g. ~CONVERT(VARCHAR(10), d, 23)~ gives ~yyyy-mm-dd~, ~112~ gives ~yyyymmdd~.
- ~TRY_CAST~ / ~TRY_CONVERT~: return NULL instead of an error when the value cannot be converted. Essential when cleaning imported text (~TRY_CONVERT(DATE, '2026-02-30')~ is NULL; CONVERT would fail the whole query).

Implicit conversion happens when types differ, and the **data type precedence** decides who converts: a string compared with an int tries to convert the string to int and fails on 'A12'. Also when a column of one type is compared to a parameter of another, SQL Server converts the column and can lose its index (see the SARGability lesson).

Integer division: ~7 / 2~ is 3. Use ~7 / 2.0~ or CAST first.

**Interview angle:** "Difference between ISNULL and COALESCE?" and "How do you safely convert dirty text to numbers?" (TRY_CONVERT).
`),
    examples: [
      {
        title: 'Replace NULL emails, protect divide by zero',
        sql: `SELECT CustomerID, COALESCE(Email, '(no email)') AS EmailShown FROM Customers WHERE Email IS NULL ORDER BY CustomerID`,
        tsql: `SELECT CustomerID, ISNULL(Email, '(no email)') AS EmailShown, COALESCE(Email, '(no email)') AS EmailCoalesced FROM Customers WHERE Email IS NULL ORDER BY CustomerID`
      },
      {
        title: 'Percent of reorder level, divide-by-zero safe',
        sql: `SELECT WarehouseID, ProductID, QtyOnHand, ReorderLevel, ROUND(100.0 * QtyOnHand / NULLIF(ReorderLevel, 0), 0) AS PctOfReorder
FROM Inventory ORDER BY PctOfReorder, WarehouseID, ProductID LIMIT 10`,
        tsql: `SELECT TOP (10) WarehouseID, ProductID, QtyOnHand, ReorderLevel, ROUND(100.0 * QtyOnHand / NULLIF(ReorderLevel, 0), 0) AS PctOfReorder
FROM Inventory ORDER BY PctOfReorder, WarehouseID, ProductID`
      },
      {
        title: 'Integer division and TRY_CONVERT',
        sql: `SELECT 7 / 2 AS IntDiv, 7 / 2.0 AS DecDiv, CASE WHEN Name ~ '^[0-9]+$' THEN CAST(Name AS INT) END AS NameAsInt FROM Customers ORDER BY CustomerID LIMIT 3`,
        tsql: `SELECT TOP (3) 7 / 2 AS IntDiv, 7 / 2.0 AS DecDiv, TRY_CONVERT(INT, Name) AS NameAsInt, CONVERT(VARCHAR(10), GETDATE(), 23) AS TodayIso FROM Customers ORDER BY CustomerID`,
        note: 'TRY_CONVERT returns NULL for non-numeric text. Postgres has no equivalent, so a regex guard is used here.'
      }
    ]
  },
  {
    id: 'ss-temp-vars',
    module: '8. SQL Server specifics',
    order: 37,
    level: 'intermediate',
    title: 'Variables, temp tables and table variables',
    bodyMd: md(`
**Variables**
~~~
DECLARE @cutoff DATE = '2026-12-01', @n INT;
SET @n = (SELECT COUNT(*) FROM Orders WHERE OrderDate < @cutoff);
SELECT @n AS OldOrders;
~~~
A variable lives for one batch (until ~GO~ in SSMS). ~SET~ assigns one value; ~SELECT @n = ...~ can assign several but silently keeps the **last** row if the query returns many. Prefer SET for scalar subqueries.

**Temp tables (#t)**: real tables in ~tempdb~, visible to your session (and called procedures); dropped at disconnect or ~DROP TABLE~. ~##t~ is global (visible to everyone) and rarely a good idea.
~~~
SELECT OrderID, OrderDate INTO #Late FROM Orders WHERE SyncStatus <> 'Synced';
~~~

**Table variables (@t)**: ~DECLARE @t TABLE (Id INT, Val VARCHAR(20))~. Also stored in tempdb despite folklore, but scoped to the batch, not affected by ROLLBACK, and historically get no statistics (the optimizer assumes 1 row, improved in newer versions).

| | #temp table | @table variable |
|---|---|---|
| Statistics / indexes | yes | limited |
| Good for | many rows, reuse, joins | few rows (hundreds) |
| Survives ROLLBACK | no (rolled back) | yes |
| Scope | session | batch |

Use a temp table when the intermediate result is large or reused; use a CTE for readability on one statement.

Postgres equivalents: ~CREATE TEMP TABLE x AS SELECT ...~ and, for parameters, CTEs or psql variables.

**Interview angle:** "Temp table or table variable?" and "What does DECLARE do?" Mention statistics and scope.
`),
    examples: [
      {
        title: 'A variable as a parameter',
        sql: `WITH p AS (SELECT DATE '2026-12-01' AS Cutoff)
SELECT COUNT(*) AS OrdersBeforeCutoff FROM Orders o CROSS JOIN p WHERE o.OrderDate < p.Cutoff`,
        tsql: `DECLARE @cutoff DATE = '2026-12-01';
SELECT COUNT(*) AS OrdersBeforeCutoff FROM Orders WHERE OrderDate < @cutoff;`
      },
      {
        title: 'Temp table for an intermediate result',
        sql: `CREATE TEMP TABLE LateOrders AS SELECT OrderID, CustomerID, SyncStatus FROM Orders WHERE SyncStatus <> 'Synced';
SELECT SyncStatus, COUNT(*) AS Orders FROM LateOrders GROUP BY SyncStatus ORDER BY SyncStatus;
DROP TABLE LateOrders;`,
        tsql: `SELECT OrderID, CustomerID, SyncStatus INTO #LateOrders FROM Orders WHERE SyncStatus <> 'Synced';
SELECT SyncStatus, COUNT(*) AS Orders FROM #LateOrders GROUP BY SyncStatus ORDER BY SyncStatus;
DROP TABLE #LateOrders;`
      },
      {
        title: 'Table variable',
        sql: `SELECT 'T-SQL: DECLARE @t TABLE (...)' AS Hint`,
        tsql: `DECLARE @Top TABLE (CustomerID INT, Orders INT);
INSERT INTO @Top SELECT TOP (3) CustomerID, COUNT(*) FROM Orders GROUP BY CustomerID ORDER BY COUNT(*) DESC;
SELECT t.CustomerID, c.Name, t.Orders FROM @Top t JOIN Customers c ON c.CustomerID = t.CustomerID;`
      }
    ]
  },
  {
    id: 'ss-procs-flow',
    module: '8. SQL Server specifics',
    order: 38,
    level: 'intermediate',
    title: 'Views, stored procedures and control flow (reading level)',
    bodyMd: md(`
You will read these in ERP databases more often than you write them.

**View**: a saved SELECT with a name. No data of its own (unless it is an indexed view). Used to hide joins: ~SELECT * FROM vw_OpenOrders~. Read its definition with ~sp_helptext 'vw_OpenOrders'~ or ~OBJECT_DEFINITION(OBJECT_ID('vw_OpenOrders'))~. A trap: a view that selects ~*~ is frozen with the column list from when it was created.

**Stored procedure**: saved T-SQL with parameters, logic and possibly changes to data.
~~~
CREATE PROCEDURE dbo.GetOpenOrders @CustomerID INT
AS
BEGIN
  SET NOCOUNT ON;
  SELECT OrderID, OrderDate FROM Orders WHERE CustomerID = @CustomerID AND Status = 'Open';
END
~~~
Run it with ~EXEC dbo.GetOpenOrders @CustomerID = 7~. ~SET NOCOUNT ON~ stops "n rows affected" messages (which confuse some client apps). Procs hold the business logic of many ERPs; when an integration "does something odd", read the procedure it calls.

**Control flow**
- ~IF cond ... ELSE ...~ and multi-statement blocks use ~BEGIN ... END~. Without BEGIN/END an IF governs only the next statement; classic bug.
- ~WHILE cond BEGIN ... END~ for loops. Row-by-row loops are slow; use set-based SQL first.
- ~TRY ... CATCH~ with ~ERROR_MESSAGE()~, ~ERROR_NUMBER()~, ~ERROR_LINE()~.
- ~IF EXISTS (SELECT 1 FROM ...)~ is the idiomatic existence test.
- ~PRINT~ for messages; ~RAISERROR~ or ~THROW~ for errors.

Functions: scalar user-defined functions in a WHERE or SELECT list can force row-by-row execution and block parallelism; an inline table-valued function behaves like a parameterised view and is fine.

**Interview angle:** "What is the difference between a view and a stored procedure?" and reading an unfamiliar procedure aloud.
`),
    examples: [
      {
        title: 'The body of a procedure is just a query',
        sql: `SELECT OrderID, OrderDate FROM Orders WHERE CustomerID = 7 AND Status = 'Open' ORDER BY OrderDate`,
        tsql: `CREATE OR ALTER PROCEDURE dbo.GetOpenOrders @CustomerID INT
AS
BEGIN
  SET NOCOUNT ON;
  SELECT OrderID, OrderDate FROM Orders WHERE CustomerID = @CustomerID AND Status = 'Open' ORDER BY OrderDate;
END
GO
EXEC dbo.GetOpenOrders @CustomerID = 7;`,
        note: 'CREATE OR ALTER needs SQL Server 2016 SP1 or later. Drop the practice procedure when you are done.'
      },
      {
        title: 'IF EXISTS and WHILE',
        sql: `SELECT CASE WHEN EXISTS (SELECT 1 FROM Orders WHERE SyncStatus = 'Failed') THEN 'Failed syncs exist' ELSE 'All good' END AS Check_`,
        tsql: `IF EXISTS (SELECT 1 FROM Orders WHERE SyncStatus = 'Failed')
  PRINT 'Failed syncs exist';
ELSE
  PRINT 'All good';

DECLARE @i INT = 1;
WHILE @i <= 3
BEGIN
  PRINT CONCAT('Pass ', @i);
  SET @i += 1;
END`
      },
      {
        title: 'Reading a view definition',
        sql: `SELECT table_name FROM information_schema.views WHERE table_schema = 'public'`,
        tsql: `SELECT name, OBJECT_DEFINITION(object_id) AS Definition FROM sys.views`
      }
    ]
  },

  // ───────────────────────── 9. Performance and troubleshooting ─────────────────────────
  {
    id: 'perf-indexes',
    module: '9. Performance and troubleshooting',
    order: 39,
    level: 'intermediate',
    title: 'Indexes: clustered vs nonclustered',
    bodyMd: md(`
An index is a sorted structure (a B-tree) that lets the engine find rows without reading the whole table.

**Clustered index**: the table itself stored in key order. Only **one** per table. By default the primary key creates it. Lookups by the clustering key are fastest, and the key is copied into every nonclustered index, so keep it narrow, unique and ever-increasing (an INT identity is ideal; a GUID causes page splits and fragmentation).

**Nonclustered index**: a separate structure with the indexed columns plus a pointer back to the row (the clustering key). A table can have many. A **key lookup** is the extra trip from the index to the table to fetch columns the index lacks.

**Covering index**: a nonclustered index that contains every column the query needs, so no lookup. Add non-key columns with ~INCLUDE~:
~~~
CREATE NONCLUSTERED INDEX IX_Orders_Customer ON Orders (CustomerID, OrderDate) INCLUDE (Status);
~~~

Column order matters: put equality columns first, then range or sort columns. An index on (CustomerID, OrderDate) helps ~WHERE CustomerID = 5 ORDER BY OrderDate~, but not a query that filters on OrderDate alone.

Costs: every index slows INSERT/UPDATE/DELETE and uses space. Do not index everything. Find slow queries first.

Missing and unused indexes: ~sys.dm_db_missing_index_details~ suggests candidates (read them critically, they are hints) and ~sys.dm_db_index_usage_stats~ shows what is never read.

Diagnosis vocabulary: **scan** (read everything) vs **seek** (jump to matching rows). A scan on a small table is fine.

**Interview angle:** "Clustered vs nonclustered?" "What is a covering index?" "A query is slow, what do you check?"
`),
    examples: [
      {
        title: 'See the indexes that exist',
        sql: `SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname`,
        tsql: `SELECT OBJECT_NAME(i.object_id) AS TableName, i.name AS IndexName, i.type_desc FROM sys.indexes i WHERE OBJECTPROPERTY(i.object_id, 'IsUserTable') = 1 ORDER BY TableName, IndexName`
      },
      {
        title: 'Create a covering index, look at the plan, undo',
        sql: `BEGIN;
CREATE INDEX IX_Orders_Customer ON Orders (CustomerID, OrderDate);
EXPLAIN SELECT OrderID, OrderDate FROM Orders WHERE CustomerID = 5 ORDER BY OrderDate;
ROLLBACK;`,
        tsql: `CREATE NONCLUSTERED INDEX IX_Orders_Customer ON Orders (CustomerID, OrderDate) INCLUDE (Status);
SELECT OrderID, OrderDate, Status FROM Orders WHERE CustomerID = 5 ORDER BY OrderDate;
DROP INDEX IX_Orders_Customer ON Orders;`,
        note: 'On a 60-row table the planner may ignore the index; the point is the syntax. Drop the practice index afterwards.'
      },
      {
        title: 'Duplicate-index check: composite key order',
        sql: `SELECT WarehouseID, ProductID, QtyOnHand FROM Inventory WHERE WarehouseID = 1 ORDER BY ProductID`,
        note: 'The PK (WarehouseID, ProductID) supports this seek; a filter on ProductID alone would not use it well.'
      }
    ]
  },
  {
    id: 'perf-sargable',
    module: '9. Performance and troubleshooting',
    order: 40,
    level: 'advanced',
    title: 'SARGability: why an index is ignored',
    bodyMd: md(`
SARGable means the search argument can use an index seek. A predicate stops being SARGable when you wrap the **column** in a function or expression, because the engine cannot use the sorted order of raw values.

| Not SARGable | SARGable rewrite |
|---|---|
| ~WHERE YEAR(OrderDate) = 2026~ | ~WHERE OrderDate >= '2026-01-01' AND OrderDate < '2027-01-01'~ |
| ~WHERE CONVERT(DATE, CreatedAt) = '2026-03-05'~ | ~WHERE CreatedAt >= '2026-03-05' AND CreatedAt < '2026-03-06'~ |
| ~WHERE Name LIKE '%berg'~ | ~WHERE Name LIKE 'Berg%'~ (leading wildcard cannot seek) |
| ~WHERE ISNULL(SyncedAt, '1900-01-01') < '2026-01-01'~ | ~WHERE SyncedAt < '2026-01-01' OR SyncedAt IS NULL~ |
| ~WHERE Qty * 2 > 100~ | ~WHERE Qty > 50~ |
| ~WHERE UPPER(Email) = 'A@B.SE'~ | compare directly (default collation is case-insensitive) |

Also **implicit conversions**: if a VARCHAR column is compared with an NVARCHAR parameter (very common from .NET apps that default to Unicode), SQL Server converts the **column** (data type precedence) and the index on it cannot seek. Symptoms: a scan plus a warning "CONVERT_IMPLICIT" in the plan. Fix by matching the parameter type to the column type.

Other index-killers: ~OR~ across different columns, ~NOT IN~ / ~<>~ on selective columns, functions on joined columns (~ON LEFT(a.Code,3) = b.Code~).

How to prove it: compare the execution plan (seek vs scan) and ~SET STATISTICS IO ON~ (logical reads) before and after the rewrite.

Do not "fix" with hints. Rewrite the predicate first.

**Interview angle:** "Why is this query slow even though there is an index on the column?" The answer is nearly always a function on the column or an implicit conversion.
`),
    examples: [
      {
        title: 'Non-SARGable: function on the column',
        sql: `SELECT COUNT(*) AS Orders2026 FROM Orders WHERE EXTRACT(YEAR FROM OrderDate) = 2026`,
        tsql: `SELECT COUNT(*) AS Orders2026 FROM Orders WHERE YEAR(OrderDate) = 2026`,
        note: 'Same result as the next one, but cannot seek an index on OrderDate.'
      },
      {
        title: 'SARGable: range on the raw column',
        sql: `SELECT COUNT(*) AS Orders2026 FROM Orders WHERE OrderDate >= DATE '2026-01-01' AND OrderDate < DATE '2027-01-01'`,
        tsql: `SELECT COUNT(*) AS Orders2026 FROM Orders WHERE OrderDate >= '2026-01-01' AND OrderDate < '2027-01-01'`
      },
      {
        title: 'Leading wildcard vs prefix',
        sql: `SELECT Name FROM Customers WHERE Name LIKE 'N%' ORDER BY Name`,
        note: 'Prefix LIKE can seek. A leading wildcard (LIKE %N) cannot.'
      },
      {
        title: 'Implicit conversion (T-SQL)',
        sql: `SELECT SKU FROM Products WHERE SKU = 'SKU-001'`,
        tsql: `-- Column is VARCHAR; N'...' is NVARCHAR, so the column is converted row by row
SELECT SKU FROM Products WHERE SKU = N'SKU-001';
-- Match the type instead:
SELECT SKU FROM Products WHERE SKU = 'SKU-001';`,
        note: 'Check "Warnings" on the plan for CONVERT_IMPLICIT.'
      }
    ]
  },
  {
    id: 'perf-plans-stats',
    module: '9. Performance and troubleshooting',
    order: 41,
    level: 'advanced',
    title: 'Execution plans and SET STATISTICS IO/TIME',
    bodyMd: md(`
When someone says "the query is slow", measure first.

**SET STATISTICS IO ON** and **SET STATISTICS TIME ON** (T-SQL) print to the Messages tab:
- **logical reads**: pages read from memory. The best single number for comparing two versions of a query: it does not vary with server load.
- physical reads: pages read from disk (cold cache).
- CPU time vs elapsed time: a big gap means waiting (blocking, I/O, network) rather than computing.

**Execution plan** (SSMS: Ctrl+M for the actual plan, Ctrl+L for the estimated one). Read right to left, top to bottom; the arrows are thicker with more rows. Look for:
- **Scan vs Seek** on large tables (Table/Clustered Index Scan).
- **Key Lookup** repeated for many rows: consider a covering index.
- **Estimated vs actual rows** wildly different: out-of-date statistics or parameter sniffing.
- Warnings: implicit conversion, missing index hint, spill to tempdb (sort or hash with too little memory).
- Thick arrows into a **Nested Loops** join with a big outer side, or a **Sort** on a large set.
- Percentages are estimates of cost, not actual time. Do not trust them blindly.

In Postgres use ~EXPLAIN~ (estimated) and ~EXPLAIN ANALYZE~ (actually runs it, careful with UPDATE/DELETE: wrap in a transaction and roll back).

Common fix order: write a SARGable predicate, ensure the right index, update statistics (~UPDATE STATISTICS Orders~), reduce the rows early (filter before joining), then consider hints as a last resort.

Production caution: the actual plan runs the query; do not do it against a production database during peak load without need.

**Interview angle:** "How do you troubleshoot a slow query?" Give a sequence: reproduce, plan, IO stats, predicate/index, statistics, parameters.
`),
    examples: [
      {
        title: 'Measure a query (T-SQL)',
        sql: `EXPLAIN SELECT o.OrderID, c.Name FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID WHERE o.Status = 'Open'`,
        tsql: `SET STATISTICS IO ON;
SET STATISTICS TIME ON;
SELECT o.OrderID, c.Name FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID WHERE o.Status = 'Open';
SET STATISTICS IO OFF;
SET STATISTICS TIME OFF;`,
        note: 'In Postgres, EXPLAIN shows the plan as text rows. In SSMS, enable the actual plan (Ctrl+M) as well.'
      },
      {
        title: 'Compare two versions by logical reads',
        sql: `SELECT COUNT(*) AS N FROM Orders WHERE OrderDate >= DATE '2026-06-01' AND OrderDate < DATE '2026-07-01'`,
        tsql: `SET STATISTICS IO ON;
SELECT COUNT(*) AS N FROM Orders WHERE MONTH(OrderDate) = 6 AND YEAR(OrderDate) = 2026;
SELECT COUNT(*) AS N FROM Orders WHERE OrderDate >= '2026-06-01' AND OrderDate < '2026-07-01';
SET STATISTICS IO OFF;`,
        note: 'Compare the "logical reads" lines for the two statements. On tiny tables they will match; the habit is what matters.'
      },
      {
        title: 'Refresh statistics',
        sql: `ANALYZE Orders`,
        tsql: `UPDATE STATISTICS Orders;`
      }
    ]
  },
  {
    id: 'perf-blocking',
    module: '9. Performance and troubleshooting',
    order: 42,
    level: 'expert',
    title: 'Blocking and deadlocks',
    bodyMd: md(`
**Blocking**: session A holds a lock, session B needs it and waits. It is normal for short periods. It becomes an incident when A's transaction is open for a long time ("the ERP is frozen for everybody").

Find it:
~~~
EXEC sp_who2;     -- look at the BlkBy column
SELECT session_id, blocking_session_id, wait_type, wait_time, status, command, DB_NAME(database_id) AS db
FROM sys.dm_exec_requests WHERE blocking_session_id <> 0;
~~~
Follow ~blocking_session_id~ up to the **head blocker**, a session that is blocking others but is not blocked itself. Often it shows as ~sleeping~ with an open transaction (someone left a window open, or an app did not commit). Get its text with ~sys.dm_exec_sql_text(sql_handle)~ and its open transactions via ~DBCC OPENTRAN~.

Resolution order: identify the owner, ask them to commit or rollback; if that is impossible and approved, ~KILL <session_id>~ (rolls back its work, which can itself take a long time; do not kill and kill again). Then find why the transaction was long (missing index making an UPDATE scan and lock many rows, a batch job in business hours, a client that opens a transaction and waits for user input).

**Deadlock**: A holds X and wants Y, B holds Y and wants X. The engine picks a victim, kills it and returns **error 1205** to that session. Not a hang. The other session continues. Investigate through the ~system_health~ Extended Events session (it records deadlock graphs by default) or trace flags 1222.
Typical prevention: access tables in the same order everywhere, keep transactions short, add indexes so statements lock fewer rows, retry the victim in the application.

Wait types worth knowing: ~LCK_M_*~ (waiting for a lock = blocking), ~PAGEIOLATCH_*~ (disk reads), ~CXPACKET~ (parallelism), ~ASYNC_NETWORK_IO~ (client is slow reading results).

**Interview angle:** "Users say the system is hanging. What do you do?" Walk through sp_who2, head blocker, what it is running, decision to wait/kill.
`),
    examples: [
      {
        title: 'Who is blocking whom',
        sql: `SELECT pid, state, wait_event_type, wait_event FROM pg_stat_activity ORDER BY pid`,
        tsql: `SELECT r.session_id, r.blocking_session_id, r.wait_type, r.wait_time, r.status, r.command
FROM sys.dm_exec_requests r
WHERE r.blocking_session_id <> 0;`,
        note: 'Postgres equivalent view is pg_stat_activity (plus pg_blocking_pids(pid)).'
      },
      {
        title: 'Head blocker and what it ran',
        sql: `SELECT 'Use sp_who2 / sys.dm_exec_requests on SQL Server' AS Hint`,
        tsql: `SELECT s.session_id, s.login_name, s.host_name, s.program_name, s.status, t.text AS LastSql
FROM sys.dm_exec_sessions s
LEFT JOIN sys.dm_exec_connections c ON c.session_id = s.session_id
OUTER APPLY sys.dm_exec_sql_text(c.most_recent_sql_handle) t
WHERE s.session_id IN (SELECT blocking_session_id FROM sys.dm_exec_requests WHERE blocking_session_id <> 0);`
      },
      {
        title: 'Open transactions in the current database',
        sql: `SELECT 'SQL Server: DBCC OPENTRAN' AS Hint`,
        tsql: `DBCC OPENTRAN;
SELECT * FROM sys.dm_tran_active_transactions;`
      }
    ]
  },
  {
    id: 'perf-isolation',
    module: '9. Performance and troubleshooting',
    order: 43,
    level: 'expert',
    title: 'Isolation levels and the NOLOCK caveat',
    bodyMd: md(`
Isolation decides what a transaction can see while others change data.

| Level | Dirty reads | Notes |
|---|---|---|
| READ UNCOMMITTED | yes | what NOLOCK does; no shared locks |
| READ COMMITTED (default) | no | readers block on writers' locks |
| READ COMMITTED SNAPSHOT (RCSI) | no | readers use row versions; no blocking |
| REPEATABLE READ | no | holds read locks until commit |
| SNAPSHOT | no | transaction-wide consistent view, versions in tempdb |
| SERIALIZABLE | no | strictest, range locks, most blocking |

**Why "just add NOLOCK" is not a fix.** ~WITH (NOLOCK)~ (or READ UNCOMMITTED) removes blocking by reading uncommitted data:
- **Dirty reads**: you may see data that is later rolled back, so a report shows an order that never existed.
- **Missing or duplicated rows** when pages split during the scan (allocation-order scans).
- Errors such as "could not continue scan with NOLOCK due to data movement".

Acceptable for rough monitoring queries on huge tables where small inaccuracy is fine, not for financial reconciliation.

Better: turn on **READ_COMMITTED_SNAPSHOT** for the database (~ALTER DATABASE x SET READ_COMMITTED_SNAPSHOT ON~). Readers stop blocking and still see only committed data. Costs: tempdb version store space. Postgres works this way by default (MVCC).

Set it per session: ~SET TRANSACTION ISOLATION LEVEL SNAPSHOT;~. Check the setting: ~SELECT name, is_read_committed_snapshot_on FROM sys.databases~.

**Interview angle:** "Our reports block order entry. Would you add NOLOCK?" Explain dirty reads and offer RCSI.
`),
    examples: [
      {
        title: 'NOLOCK hint and the session-level equivalent',
        sql: `SELECT Status, COUNT(*) AS Orders FROM Orders GROUP BY Status ORDER BY Status`,
        tsql: `SELECT Status, COUNT(*) AS Orders FROM Orders WITH (NOLOCK) GROUP BY Status ORDER BY Status;
-- same effect for the whole session:
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SELECT Status, COUNT(*) AS Orders FROM Orders GROUP BY Status;
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;`,
        note: 'Works, but you may read data that is later rolled back.'
      },
      {
        title: 'Check and enable row versioning',
        sql: `SHOW transaction_isolation`,
        tsql: `SELECT name, is_read_committed_snapshot_on, snapshot_isolation_state_desc FROM sys.databases WHERE name = DB_NAME();
-- ALTER DATABASE CURRENT SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;  -- needs exclusive access, plan a window`,
        note: 'Postgres defaults to READ COMMITTED with MVCC, so readers do not block writers.'
      },
      {
        title: 'Current isolation level',
        sql: `SELECT current_setting('transaction_isolation') AS IsolationLevel`,
        tsql: `DBCC USEROPTIONS;`
      }
    ]
  },
  {
    id: 'perf-sniffing',
    module: '9. Performance and troubleshooting',
    order: 44,
    level: 'expert',
    title: 'Parameter sniffing awareness',
    bodyMd: md(`
When SQL Server compiles a stored procedure or parameterised query, it looks at the **parameter values of the first call** ("sniffs" them) and builds a plan tuned for those values. The plan is cached and reused for later calls.

That is great when data is evenly distributed. When the data is skewed it hurts:
- First call: ~@Status = 'Cancelled'~ (rare, a few rows) -> plan uses an index seek plus key lookups.
- Later call: ~@Status = 'Invoiced'~ (most rows) -> reuses the same plan; thousands of lookups; 40 seconds.

Symptom pattern: "The procedure is fast in SSMS but slow from the application", or "it was fast yesterday and slow today, nothing changed". SSMS uses different SET options (ARITHABORT), so it gets its own plan. A plan eviction (restart, statistics update, memory pressure) can flip which parameter was sniffed first.

Confirm: compare estimated vs actual rows in the actual plan; test with different parameters; check the plan's compiled parameter values (Properties pane of the first operator).

Mitigations, mild to heavy:
- ~OPTION (RECOMPILE)~ on the statement: new plan each run (CPU cost, fine for reports).
- ~OPTION (OPTIMIZE FOR UNKNOWN)~ or ~OPTIMIZE FOR (@Status = 'Invoiced')~.
- Update statistics; consider a better index.
- Split into separate procedures for rare vs common cases.
- Query Store (2016+) lets you force a known-good plan.
- Clearing the whole plan cache (~DBCC FREEPROCCACHE~) is a production sledgehammer. Remove one plan instead (~DBCC FREEPROCCACHE (plan_handle)~) or use ~sp_recompile~ on one procedure.

**Interview angle:** "A procedure is suddenly slow but nothing changed. What do you suspect?" Parameter sniffing and stale statistics, then how you prove it.
`),
    examples: [
      {
        title: 'The skew that causes it',
        sql: `SELECT Status, COUNT(*) AS Orders FROM Orders GROUP BY Status ORDER BY Orders DESC`,
        note: 'Very uneven counts per value are the ingredient for a bad sniffed plan.'
      },
      {
        title: 'Typical mitigation',
        sql: `SELECT OrderID, OrderDate FROM Orders WHERE Status = 'Open' ORDER BY OrderDate`,
        tsql: `CREATE OR ALTER PROCEDURE dbo.OrdersByStatus @Status VARCHAR(20)
AS
BEGIN
  SET NOCOUNT ON;
  SELECT OrderID, OrderDate FROM Orders WHERE Status = @Status ORDER BY OrderDate
  OPTION (RECOMPILE);
END
GO
EXEC dbo.OrdersByStatus @Status = 'Open';`,
        note: 'RECOMPILE trades a bit of CPU per call for a plan that fits the actual parameter.'
      },
      {
        title: 'Inspect and refresh',
        sql: `ANALYZE Orders`,
        tsql: `EXEC sp_recompile 'dbo.OrdersByStatus';
UPDATE STATISTICS Orders;`
      }
    ]
  },

  // ───────────────────────── 10. Support engineer playbook ─────────────────────────
  {
    id: 'pb-reproduce',
    module: '10. Support engineer playbook',
    order: 45,
    level: 'intermediate',
    title: 'Reproduce before you theorise',
    bodyMd: md(`
Your 17 years of troubleshooting is the asset. In SQL terms: do not guess why "the numbers are wrong"; first make the problem small, repeatable and measurable.

A routine that works:
1. **Restate the symptom in data terms.** "Order 1042 shows as unpaid" becomes: which row, which table, which column, what value did you expect, and from where?
2. **Find the smallest failing case.** One order, one customer, one date. Query just that.
3. **Check the basics first.** Right database/server? Right environment (test vs prod)? Are you filtering the same way the report does (date range, status, customer group)?
4. **Count at each step.** Rows in the base table, rows after each join, rows after filters. The step where the number changes is where to look.
5. **Compare with something known.** Another customer who works, yesterday's figure, the application's screen.
6. **Only then hypothesise,** and test each hypothesis with one query that can prove it false.

Anti-patterns: changing data to "see if it fixes it"; re-running the job before capturing evidence (you destroy the failed state); trusting the report instead of the source tables.

Capture evidence for the ticket: the query, the row counts, timestamps, and what you ruled out. A good hand-over note is half the value of 2nd-line support.

Starter queries for any case: the full row from each related table, and a count by status.

**Interview angle:** "Customer says an order is missing from the report. How do you approach it?" The interviewer wants to hear a method, not a guess.
`),
    examples: [
      {
        title: 'Look at one order across all tables',
        sql: `SELECT o.OrderID, o.Status, o.SyncStatus, o.SyncedAt, ol.OrderLineID, ol.Qty, ol.UnitPrice, i.InvoiceID, i.Amount
FROM Orders o
LEFT JOIN OrderLines ol ON ol.OrderID = o.OrderID
LEFT JOIN Invoices i ON i.OrderID = o.OrderID
WHERE o.OrderID = 10
ORDER BY ol.OrderLineID`,
        note: 'LEFT JOINs so you see what is missing, not only what exists.'
      },
      {
        title: 'Row counts step by step',
        sql: `SELECT 'Orders' AS Step, COUNT(*) AS N FROM Orders
UNION ALL SELECT 'Orders with lines', COUNT(DISTINCT OrderID) FROM OrderLines
UNION ALL SELECT 'Orders with invoice', COUNT(DISTINCT OrderID) FROM Invoices
UNION ALL SELECT 'Open or shipped', COUNT(*) FROM Orders WHERE Status IN ('Open', 'Shipped')`
      },
      {
        title: 'Where is the problem concentrated?',
        sql: `SELECT SyncStatus, Status, COUNT(*) AS Orders FROM Orders GROUP BY SyncStatus, Status ORDER BY SyncStatus, Status`
      }
    ]
  },
  {
    id: 'pb-reconcile',
    module: '10. Support engineer playbook',
    order: 46,
    level: 'advanced',
    title: 'Reconcile totals between tables',
    bodyMd: md(`
"The invoice does not match the order." Reconciliation means computing the same quantity from two sources and listing the differences.

Method:
1. **Define the expected relationship.** Invoice Amount should equal the sum of the order's lines (Qty x UnitPrice), possibly minus discounts, plus freight or tax. Confirm the rule with the business before calling it a bug.
2. **Aggregate each side to one row per key** (avoid fan-out), then join.
3. **List the differences**, with the amount of the difference, not just a flag.
4. **Classify:** missing on one side, different amount, rounding (a cent or less), timing (posted after the cut-off).

~~~
SELECT i.InvoiceID, i.OrderID, i.Amount, l.LineTotal, i.Amount - l.LineTotal AS Diff
FROM Invoices i
JOIN (SELECT OrderID, SUM(Qty*UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID) l ON l.OrderID = i.OrderID
WHERE i.Amount <> l.LineTotal
~~~

Related reconciliations you will meet:
- Shipped orders with no invoice (revenue leak): anti-join.
- Order line prices that differ from the product master price (price changed after the order, or a manual override).
- Stock vs sum of movements; balance vs sum of postings.

Decimal comparison: compare with a tolerance when rounding exists, ~ABS(a - b) > 0.005~.

A reconcile query that returns no rows is a good result: keep it as a saved check.

**Interview angle:** "Two reports show different revenue totals for the same month. What do you do?" Explain definitions first, then per-key comparison.
`),
    examples: [
      {
        title: 'Invoice amount versus order line total',
        sql: `SELECT i.InvoiceID, i.OrderID, i.Amount, l.LineTotal, i.Amount - l.LineTotal AS Diff
FROM Invoices i
JOIN (SELECT OrderID, SUM(Qty * UnitPrice) AS LineTotal FROM OrderLines GROUP BY OrderID) l ON l.OrderID = i.OrderID
WHERE ABS(i.Amount - l.LineTotal) > 0.005
ORDER BY i.InvoiceID`,
        note: 'The seed has 2 such invoices.'
      },
      {
        title: 'Order line price differs from the product master',
        sql: `SELECT ol.OrderLineID, ol.OrderID, p.SKU, ol.UnitPrice AS LinePrice, p.UnitPrice AS MasterPrice
FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID
WHERE ol.UnitPrice <> p.UnitPrice
ORDER BY ol.OrderLineID`
      },
      {
        title: 'Shipped but not invoiced',
        sql: `SELECT o.OrderID, o.CustomerID, o.OrderDate
FROM Orders o LEFT JOIN Invoices i ON i.OrderID = o.OrderID
WHERE o.Status = 'Shipped' AND i.InvoiceID IS NULL ORDER BY o.OrderID`
      }
    ]
  },
  {
    id: 'pb-orphans-dupes',
    module: '10. Support engineer playbook',
    order: 47,
    level: 'advanced',
    title: 'Find orphans, gaps and duplicates',
    bodyMd: md(`
Data quality checks you can run in your sleep. Keep them in a saved script.

**Orphans** (child rows whose parent is missing): anti-join child to parent on the foreign key.
~~~
SELECT ol.* FROM OrderLines ol LEFT JOIN Orders o ON o.OrderID = ol.OrderID WHERE o.OrderID IS NULL
~~~
In this practice database the foreign keys prevent them, but in real ERP systems (imports, disabled constraints, archive jobs) they exist.

**Childless parents** (parent without children): orders with no lines, customers with no orders, products never ordered. Not always an error: a new customer legitimately has no orders. An order with no lines usually is an error.

**Duplicates**: GROUP BY the business key with HAVING COUNT(*) > 1. Decide what the business key is (Name+Country for customers; SKU for products).

**Out of range or impossible values**: invoice paid before issued, negative quantities, dates in the future, stock below reorder level.

**Stuck workflow**: records that never reached their final state, such as orders with SyncStatus Failed, or Pending for over 7 days.

For each finding, report: how many, an example ID, the likely cause and whether it is safe to fix. Resist the urge to fix on the spot.

**Interview angle:** "How would you check the integrity of an order table that has no foreign keys?" List orphans, duplicates and impossible values, then say you would add the constraint after cleaning.
`),
    examples: [
      {
        title: 'Orders with no lines, products never ordered',
        sql: `SELECT 'Order without lines' AS Finding, CAST(o.OrderID AS VARCHAR(20)) AS Id FROM Orders o WHERE NOT EXISTS (SELECT 1 FROM OrderLines ol WHERE ol.OrderID = o.OrderID)
UNION ALL
SELECT 'Product never ordered', p.SKU FROM Products p WHERE NOT EXISTS (SELECT 1 FROM OrderLines ol WHERE ol.ProductID = p.ProductID)`
      },
      {
        title: 'Customers: no orders, duplicates, no email',
        sql: `SELECT 'No orders' AS Finding, COUNT(*) AS N FROM Customers c WHERE NOT EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID)
UNION ALL SELECT 'Duplicate name+country', COUNT(*) FROM (SELECT Name, Country FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1) d
UNION ALL SELECT 'Missing email', COUNT(*) FROM Customers WHERE Email IS NULL`
      },
      {
        title: 'Stuck sync: Failed, or Pending for over 7 days',
        sql: `SELECT OrderID, OrderDate, SyncStatus, SyncedAt FROM Orders
WHERE SyncStatus = 'Failed' OR (SyncStatus = 'Pending' AND OrderDate < DATE '2026-11-24')
ORDER BY SyncStatus, OrderDate`,
        tsql: `SELECT OrderID, OrderDate, SyncStatus, SyncedAt FROM Orders
WHERE SyncStatus = 'Failed' OR (SyncStatus = 'Pending' AND OrderDate < DATEADD(day, -7, '2026-12-01'))
ORDER BY SyncStatus, OrderDate`
      },
      {
        title: 'Stock below reorder level',
        sql: `SELECT i.WarehouseID, p.SKU, i.QtyOnHand, i.ReorderLevel FROM Inventory i JOIN Products p ON p.ProductID = i.ProductID WHERE i.QtyOnHand < i.ReorderLevel ORDER BY i.WarehouseID, p.SKU`
      }
    ]
  },
  {
    id: 'pb-what-changed',
    module: '10. Support engineer playbook',
    order: 48,
    level: 'advanced',
    title: 'Find what changed',
    bodyMd: md(`
"It worked last week." The cause is nearly always a change: data, configuration, schema, code, volume or environment. SQL helps with the first three.

**Data that changed recently.** Look for timestamp columns: ~CreatedAt~, ~OrderDate~, ~SyncedAt~, or audit columns such as ~ModifiedDate~, ~ChangedBy~. Query "rows since the problem started". If the ERP keeps a log or history table (most do), read it.

**Compare before and after.** Count by day or status around the incident date and look for a step change: orders per day, failed syncs per day, average line price.

**Schema or code changes (SQL Server).**
~~~
SELECT name, type_desc, create_date, modify_date FROM sys.objects ORDER BY modify_date DESC;
~~~
Shows the most recently altered procedures, views, tables. ~sys.dm_exec_procedure_stats~ shows how often and how long procedures ran since the plan was cached (~last_execution_time~, ~total_elapsed_time~). SQL Agent job history is in ~msdb.dbo.sysjobhistory~.

**Configuration**: ~sys.configurations~, database options in ~sys.databases~, and for a "nothing changed" claim, ask for the deployment record anyway.

**Environment**: volume growth (rows per table), disk space, backup or maintenance jobs running at the time, statistics update.

Never conclude without a timeline. Write down: first bad record, last good record, what changed between them. A timeline question to the customer ("when exactly did you first notice, and what was done that day?") is often faster than any query.

**Interview angle:** "A report broke on Monday, nothing was deployed. Where do you look?" Data volume, jobs, statistics, plan changes, then object modify dates.
`),
    examples: [
      {
        title: 'Orders per month by sync status (find the step change)',
        sql: `SELECT EXTRACT(MONTH FROM OrderDate) AS Mon, SyncStatus, COUNT(*) AS Orders FROM Orders GROUP BY EXTRACT(MONTH FROM OrderDate), SyncStatus ORDER BY Mon, SyncStatus`,
        tsql: `SELECT MONTH(OrderDate) AS Mon, SyncStatus, COUNT(*) AS Orders FROM Orders GROUP BY MONTH(OrderDate), SyncStatus ORDER BY Mon, SyncStatus`
      },
      {
        title: 'Recently created customers',
        sql: `SELECT CustomerID, Name, Country, CreatedAt FROM Customers WHERE CreatedAt >= DATE '2026-09-01' ORDER BY CreatedAt DESC`,
        tsql: `SELECT CustomerID, Name, Country, CreatedAt FROM Customers WHERE CreatedAt >= '2026-09-01' ORDER BY CreatedAt DESC`
      },
      {
        title: 'Recently modified database objects (T-SQL)',
        sql: `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
        tsql: `SELECT TOP (20) name, type_desc, create_date, modify_date FROM sys.objects WHERE is_ms_shipped = 0 ORDER BY modify_date DESC`
      },
      {
        title: 'Price drift against the master',
        sql: `SELECT ol.OrderID, p.SKU, ol.UnitPrice AS OrderedAt, p.UnitPrice AS CurrentPrice FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice`
      }
    ]
  },
  {
    id: 'pb-safe-fix',
    module: '10. Support engineer playbook',
    order: 49,
    level: 'expert',
    title: 'A safe data fix: transaction plus verification',
    bodyMd: md(`
A data fix is a change to production without a code release. Done wrong it is the fastest way to turn an incident into a disaster. The checklist:

1. **Get approval and a ticket.** Who asked, who approved, which environment. Test in a copy first when you can.
2. **State the exact target.** "Set the unit price on order line 77 to the master price". Not "fix the prices".
3. **SELECT first.** Run the filter as a SELECT. Count, eyeball rows, check that no extra rows match.
4. **Back up the rows.** ~SELECT * INTO Backup_OrderLines_INC1234 FROM OrderLines WHERE ...~ (or CREATE TABLE AS in Postgres), or use OUTPUT.
5. **Open a transaction** and run the UPDATE with the **same WHERE**.
6. **Check the rowcount** matches step 3. If not, ROLLBACK.
7. **Verify** with a query that proves the fix (not just "1 row affected"). Check related totals (the order total, the invoice difference).
8. **COMMIT** only when satisfied. Then verify again outside the transaction.
9. **Write down** what you did, with the script and counts, in the ticket.

Guards: never run a DELETE/UPDATE selected from the editor with a partial selection; keep a key-based WHERE; prefer primary key lists to loose conditions; have ~SET XACT_ABORT ON~; watch for triggers that fire on your update (they can change other tables); watch for open transactions after your script.

In SSMS, one way to avoid fat-finger disasters: write ~ROLLBACK~ as the last line first, run for the counts, then change to COMMIT.

**Interview angle:** "Describe how you would correct bad data in production." They want the checklist: SELECT first, backup, transaction, rowcount, verify, document.
`),
    examples: [
      {
        title: 'Fix the order line price (rolled back)',
        sql: `BEGIN;
SELECT ol.OrderLineID, ol.UnitPrice AS OldPrice, p.UnitPrice AS NewPrice FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice;
UPDATE OrderLines SET UnitPrice = p.UnitPrice FROM Products p WHERE p.ProductID = OrderLines.ProductID AND OrderLines.UnitPrice <> p.UnitPrice;
SELECT COUNT(*) AS StillDifferent FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
SELECT ol.OrderLineID, ol.UnitPrice AS OldPrice, p.UnitPrice AS NewPrice FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice;
UPDATE ol SET ol.UnitPrice = p.UnitPrice FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice;
SELECT @@ROWCOUNT AS RowsChanged;
SELECT COUNT(*) AS StillDifferent FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice;
ROLLBACK TRANSACTION;`,
        note: 'The first SELECT and the final count are the verification. Change ROLLBACK to COMMIT only after review. @@ROWCOUNT is read immediately after the UPDATE.'
      },
      {
        title: 'Reset failed syncs with a backup (rolled back)',
        sql: `BEGIN;
CREATE TEMP TABLE Backup_Inc1234 AS SELECT * FROM Orders WHERE SyncStatus = 'Failed';
UPDATE Orders SET SyncStatus = 'Pending', SyncedAt = NULL WHERE OrderID IN (SELECT OrderID FROM Backup_Inc1234);
SELECT SyncStatus, COUNT(*) AS Orders FROM Orders WHERE OrderID IN (SELECT OrderID FROM Backup_Inc1234) GROUP BY SyncStatus;
ROLLBACK;`,
        tsql: `BEGIN TRANSACTION;
SELECT * INTO #Backup_Inc1234 FROM Orders WHERE SyncStatus = 'Failed';
UPDATE Orders SET SyncStatus = 'Pending', SyncedAt = NULL WHERE OrderID IN (SELECT OrderID FROM #Backup_Inc1234);
SELECT SyncStatus, COUNT(*) AS Orders FROM Orders WHERE OrderID IN (SELECT OrderID FROM #Backup_Inc1234) GROUP BY SyncStatus;
ROLLBACK TRANSACTION;`,
        note: 'The WHERE of the UPDATE is driven by the backup keys, so it cannot touch other rows.'
      }
    ]
  },
  {
    id: 'pb-talk-through',
    module: '10. Support engineer playbook',
    order: 50,
    level: 'intermediate',
    title: 'Talking through a query in the interview',
    bodyMd: md(`
In a live assessment, how you think is scored as much as the final SQL. A routine that works:

1. **Clarify the question.** Which table has the grain you need (one row per what)? What counts as a "customer": any with an order, or all? How should ties, NULLs and cancelled orders be treated? Say your assumptions aloud.
2. **Name the tables and the join path** before typing. "Customers to Orders on CustomerID, Orders to OrderLines on OrderID."
3. **Build in layers.** Start with the base SELECT, run it, add a join, run, add the filter, run. Narrate row counts. This catches fan-out early.
4. **State the order of evaluation** if relevant: "filter before grouping, so WHERE; filter on the sum, so HAVING."
5. **Mention traps proactively.** NULLs, NOT IN, integer division, double counting, time part of dates, the LEFT JOIN filter in ON vs WHERE.
6. **Verify.** Compare a total with a simple query, check one customer by hand, test the empty case.
7. **Say what you would do next** in production: indexes, running first in a transaction, asking for the real definition of the metric.

If you are stuck: write the pseudo-steps in comments, solve a smaller version, or say "I would normally look up the exact syntax of X; the idea is this". Honesty about syntax is fine for an experienced support engineer; confusion about logic is not.

Syntax habits that read as professional: uppercase keywords, one clause per line, meaningful aliases, qualified columns, trailing semicolon, a comment for non-obvious logic.

**Interview angle:** this is the meta-lesson. Whatever the question, structure your answer: clarify, plan, build in layers, check, mention risks.
`),
    examples: [
      {
        title: 'Layer 1: base set',
        sql: `SELECT o.OrderID, o.CustomerID, o.Status FROM Orders o WHERE o.Status <> 'Cancelled'`,
        note: 'Start small and run it. Note the row count.'
      },
      {
        title: 'Layer 2: add the join and the aggregate',
        sql: `SELECT c.Name, COUNT(DISTINCT o.OrderID) AS Orders, SUM(ol.Qty * ol.UnitPrice) AS Revenue
FROM Customers c
JOIN Orders o ON o.CustomerID = c.CustomerID AND o.Status <> 'Cancelled'
JOIN OrderLines ol ON ol.OrderID = o.OrderID
GROUP BY c.CustomerID, c.Name
ORDER BY Revenue DESC`,
        note: 'Grouping by CustomerID as well as Name keeps the duplicate customer apart. COUNT(DISTINCT) is needed because the lines multiply the orders.'
      },
      {
        title: 'Layer 3: the verification query',
        sql: `SELECT (SELECT SUM(ol.Qty * ol.UnitPrice) FROM OrderLines ol JOIN Orders o ON o.OrderID = ol.OrderID WHERE o.Status <> 'Cancelled') AS ControlTotal`,
        note: 'Revenue column of the previous query should sum to this figure.'
      }
    ]
  },
]
