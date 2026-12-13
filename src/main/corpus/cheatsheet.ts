import type { CheatRow } from '../../shared/ipc'

export const CHEATSHEET: CheatRow[] = [
  // Row limiting and paging
  { topic: 'Limit rows', tsql: 'SELECT TOP (10) * FROM t ORDER BY c', postgres: 'SELECT * FROM t ORDER BY c LIMIT 10', note: 'TOP without ORDER BY gives arbitrary rows.' },
  { topic: 'Top with ties', tsql: 'SELECT TOP (3) WITH TIES * FROM t ORDER BY c DESC', postgres: 'SELECT * FROM t ORDER BY c DESC FETCH FIRST 3 ROWS WITH TIES', note: 'May return more than 3 rows.' },
  { topic: 'Pagination', tsql: 'ORDER BY id OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY', postgres: 'ORDER BY id LIMIT 10 OFFSET 20', note: 'T-SQL OFFSET requires ORDER BY. Postgres also accepts the FETCH form.' },
  { topic: 'Top-N per group', tsql: 'ROW_NUMBER() OVER (PARTITION BY g ORDER BY x DESC) then WHERE rn <= N', postgres: 'same, or JOIN LATERAL (... LIMIT N)', note: 'T-SQL alternative: CROSS APPLY (SELECT TOP (N) ...).' },
  { topic: 'Latest row per group', tsql: 'ROW_NUMBER() OVER (PARTITION BY k ORDER BY d DESC) = 1', postgres: 'DISTINCT ON (k) ... ORDER BY k, d DESC', note: 'DISTINCT ON is Postgres only.' },

  // Strings
  { topic: 'String concat', tsql: "a + b  or  CONCAT(a, b)", postgres: "a || b  or  CONCAT(a, b)", note: '+ gives NULL if either side is NULL; CONCAT skips NULL.' },
  { topic: 'String length', tsql: 'LEN(s)', postgres: 'LENGTH(s)', note: 'LEN ignores trailing spaces; DATALENGTH gives bytes.' },
  { topic: 'Substring', tsql: 'SUBSTRING(s, 1, 3)', postgres: 'SUBSTRING(s FROM 1 FOR 3)', note: '1-based. T-SQL requires the length argument.' },
  { topic: 'Find position', tsql: "CHARINDEX('@', s)", postgres: "POSITION('@' IN s)  or  STRPOS(s, '@')", note: 'Returns 0 if not found.' },
  { topic: 'Trim', tsql: 'LTRIM(RTRIM(s))  or  TRIM(s)', postgres: 'TRIM(s)', note: 'TRIM needs SQL Server 2017+.' },
  { topic: 'String aggregation', tsql: "STRING_AGG(x, ', ') WITHIN GROUP (ORDER BY x)", postgres: "STRING_AGG(x, ', ' ORDER BY x)", note: 'SQL Server 2017+. Older: FOR XML PATH.' },
  { topic: 'Case-insensitive match', tsql: "WHERE s LIKE 'abc%'", postgres: "WHERE s ILIKE 'abc%'", note: 'Default SQL Server collation is case-insensitive.' },
  { topic: 'Unicode literal', tsql: "N'Åre'", postgres: "'Åre'", note: 'Without the N prefix T-SQL may lose characters.' },

  // Nulls
  { topic: 'Null replacement', tsql: 'ISNULL(a, b)  or  COALESCE(a, b, c)', postgres: 'COALESCE(a, b, c)', note: 'ISNULL takes the type of the first argument and can truncate.' },
  { topic: 'Null to value / avoid divide by zero', tsql: 'x / NULLIF(y, 0)', postgres: 'x / NULLIF(y, 0)', note: 'Same in both.' },
  { topic: 'Null sort order', tsql: 'NULLs first in ASC', postgres: 'NULLs last in ASC (NULLS FIRST/LAST available)', note: 'Postgres only has NULLS FIRST/LAST syntax.' },
  { topic: 'Not-in safe form', tsql: 'WHERE NOT EXISTS (SELECT 1 FROM b WHERE b.k = a.k)', postgres: 'WHERE NOT EXISTS (SELECT 1 FROM b WHERE b.k = a.k)', note: 'NOT IN returns nothing if the list contains a NULL.' },

  // Dates
  { topic: 'Current date/time', tsql: 'GETDATE(), SYSDATETIME(), GETUTCDATE()', postgres: 'NOW(), CURRENT_TIMESTAMP', note: 'GETDATE is server local time, datetime precision.' },
  { topic: 'Today (date only)', tsql: 'CAST(GETDATE() AS DATE)', postgres: 'CURRENT_DATE', note: '' },
  { topic: 'Add to a date', tsql: 'DATEADD(day, 30, d)', postgres: "d + INTERVAL '30 days'", note: 'Postgres: date + 30 also works for DATE.' },
  { topic: 'Date difference', tsql: 'DATEDIFF(day, a, b)', postgres: 'b - a', note: 'DATEDIFF counts boundaries crossed, argument order is start, end.' },
  { topic: 'Date parts', tsql: 'YEAR(d), MONTH(d), DATEPART(week, d)', postgres: 'EXTRACT(YEAR FROM d)', note: 'Do not use these on the column in WHERE (not SARGable).' },
  { topic: 'End of month', tsql: 'EOMONTH(d)', postgres: "(DATE_TRUNC('month', d) + INTERVAL '1 month - 1 day')::date", note: '' },
  { topic: 'Format a date', tsql: "FORMAT(d, 'yyyy-MM')  or  CONVERT(VARCHAR(10), d, 23)", postgres: "TO_CHAR(d, 'YYYY-MM')", note: 'FORMAT is slow on large sets. Style 23 is yyyy-mm-dd, 112 is yyyymmdd.' },
  { topic: 'Date range filter', tsql: "d >= '2026-03-01' AND d < '2026-04-01'", postgres: "d >= DATE '2026-03-01' AND d < DATE '2026-04-01'", note: 'Half-open range beats BETWEEN for datetimes.' },

  // Casting
  { topic: 'Cast', tsql: 'CAST(x AS INT)  or  CONVERT(INT, x)', postgres: 'CAST(x AS INT)  or  x::int', note: 'CONVERT has style codes for dates.' },
  { topic: 'Safe cast', tsql: 'TRY_CAST(x AS INT)  or  TRY_CONVERT(DATE, x)', postgres: 'no direct equivalent (regex guard + CASE)', note: 'Returns NULL instead of an error.' },
  { topic: 'Integer division', tsql: '7 / 2 = 3;  7 / 2.0 = 3.5', postgres: '7 / 2 = 3;  7 / 2.0 = 3.5', note: 'Multiply by 1.0 or CAST for decimal results.' },

  // Types, identity, booleans
  { topic: 'Auto number column', tsql: 'id INT IDENTITY(1,1) PRIMARY KEY', postgres: 'id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY', note: 'Postgres also has SERIAL.' },
  { topic: 'Last inserted id', tsql: 'SCOPE_IDENTITY()  or  OUTPUT inserted.id', postgres: 'INSERT ... RETURNING id', note: 'Avoid @@IDENTITY (affected by triggers).' },
  { topic: 'Boolean', tsql: 'BIT (0/1/NULL)', postgres: 'BOOLEAN (true/false)', note: 'No boolean expressions as values in T-SQL: use CASE.' },
  { topic: 'Date/time types', tsql: 'DATE, DATETIME2(n), DATETIMEOFFSET', postgres: 'DATE, TIMESTAMP, TIMESTAMPTZ', note: 'Avoid old DATETIME for new work.' },

  // Identifiers
  { topic: 'Quote identifiers', tsql: '[Order Date]  or  "Order Date"', postgres: '"Order Date"', note: 'Postgres folds unquoted names to lowercase.' },
  { topic: 'Qualified name', tsql: 'server.database.schema.table', postgres: 'schema.table', note: 'Default schema in SQL Server is dbo.' },

  // Temp, variables, control flow
  { topic: 'Temp table', tsql: 'SELECT ... INTO #t FROM ...;  CREATE TABLE #t (...)', postgres: 'CREATE TEMP TABLE t AS SELECT ...', note: '#t is session scoped; ##t is global.' },
  { topic: 'Table variable', tsql: 'DECLARE @t TABLE (id INT, v VARCHAR(20))', postgres: 'no equivalent (use temp table or CTE)', note: 'Batch scoped, not rolled back.' },
  { topic: 'Variables', tsql: "DECLARE @d DATE = '2026-12-01';  SET @d = ...", postgres: 'no session variables in plain SQL (use CTE or psql :var)', note: 'In PL/pgSQL use DECLARE inside a block.' },
  { topic: 'IIF / CHOOSE', tsql: "IIF(c, a, b);  CHOOSE(2, 'x', 'y', 'z')", postgres: 'CASE WHEN c THEN a ELSE b END', note: 'CHOOSE picks by 1-based index.' },
  { topic: 'If exists', tsql: 'IF EXISTS (SELECT 1 FROM t WHERE ...) BEGIN ... END', postgres: 'IF EXISTS (...) THEN ... END IF; (PL/pgSQL)', note: 'Use BEGIN/END for multi-statement blocks.' },
  { topic: 'Loop', tsql: 'WHILE @i < 10 BEGIN ... SET @i += 1 END', postgres: 'LOOP / WHILE ... LOOP (PL/pgSQL)', note: 'Prefer set-based SQL to loops.' },

  // DML
  { topic: 'Update with join', tsql: 'UPDATE a SET a.x = b.y FROM A a JOIN B b ON ... WHERE ...', postgres: 'UPDATE A SET x = b.y FROM B b WHERE b.k = A.k AND ...', note: 'Check the join is one-to-one first.' },
  { topic: 'Show changed rows', tsql: 'UPDATE ... OUTPUT inserted.id, deleted.x', postgres: 'UPDATE ... RETURNING id, x', note: 'OUTPUT can show old values.' },
  { topic: 'Rows affected', tsql: '@@ROWCOUNT (read right after the statement)', postgres: 'client message, or GET DIAGNOSTICS n = ROW_COUNT', note: '' },
  { topic: 'Upsert', tsql: 'MERGE t USING s ON ... WHEN MATCHED THEN UPDATE ... WHEN NOT MATCHED THEN INSERT ...;', postgres: 'INSERT ... ON CONFLICT (k) DO UPDATE SET ...', note: 'MERGE is bug-prone; consider UPDATE then INSERT with locks.' },
  { topic: 'Delete duplicates', tsql: 'WITH d AS (SELECT ROW_NUMBER() OVER (PARTITION BY k ORDER BY id) rn FROM t) DELETE FROM d WHERE rn > 1', postgres: 'DELETE FROM t WHERE id IN (SELECT id FROM (... ROW_NUMBER ...) x WHERE rn > 1)', note: 'T-SQL can delete through a CTE. SELECT first.' },
  { topic: 'Copy rows to a new table', tsql: 'SELECT * INTO Backup_t FROM t WHERE ...', postgres: 'CREATE TABLE backup_t AS SELECT * FROM t WHERE ...', note: 'Quick backup before a data fix.' },

  // Transactions and errors
  { topic: 'Transaction', tsql: 'BEGIN TRANSACTION; ... COMMIT TRANSACTION / ROLLBACK TRANSACTION', postgres: 'BEGIN; ... COMMIT; / ROLLBACK;', note: 'SQL Server autocommits each statement by default.' },
  { topic: 'Error handling', tsql: 'BEGIN TRY ... END TRY BEGIN CATCH ... THROW; END CATCH', postgres: 'EXCEPTION WHEN ... THEN (PL/pgSQL)', note: 'Use SET XACT_ABORT ON and check @@TRANCOUNT in CATCH.' },

  // Metadata
  { topic: 'List tables', tsql: "SELECT name FROM sys.tables;  or  INFORMATION_SCHEMA.TABLES", postgres: "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'", note: 'INFORMATION_SCHEMA is the portable choice.' },
  { topic: 'List columns', tsql: "SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'Orders'", postgres: "SELECT * FROM information_schema.columns WHERE table_name = 'orders'", note: 'sp_help Orders also works in T-SQL.' },
  { topic: 'Find a column by name', tsql: "SELECT OBJECT_NAME(object_id), name FROM sys.columns WHERE name LIKE '%Email%'", postgres: "SELECT table_name, column_name FROM information_schema.columns WHERE column_name ILIKE '%email%'", note: 'Handy in an unfamiliar ERP schema.' },
  { topic: 'Read a procedure or view', tsql: "EXEC sp_helptext 'vw_Name';  OBJECT_DEFINITION(OBJECT_ID('x'))", postgres: "SELECT pg_get_viewdef('v'::regclass)", note: '' },
  { topic: 'Foreign keys', tsql: 'SELECT * FROM sys.foreign_keys', postgres: "SELECT * FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY'", note: '' },
  { topic: 'Current database', tsql: 'SELECT DB_NAME(), @@SERVERNAME, @@VERSION', postgres: 'SELECT current_database(), version()', note: 'Check this before blaming the data.' },

  // Troubleshooting
  { topic: 'Find blocking', tsql: 'EXEC sp_who2;  SELECT blocking_session_id, session_id, wait_type FROM sys.dm_exec_requests WHERE blocking_session_id <> 0', postgres: 'SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity', note: 'Follow blockers to the head blocker, then DBCC OPENTRAN / dm_exec_sql_text.' },
  { topic: 'Kill a session', tsql: 'KILL 57', postgres: 'SELECT pg_terminate_backend(pid)', note: 'Rolls back its transaction, which can take time. Get approval.' },
  { topic: 'Measure a query', tsql: 'SET STATISTICS IO, TIME ON;  actual plan Ctrl+M', postgres: 'EXPLAIN (ANALYZE, BUFFERS) SELECT ...', note: 'Compare logical reads.' },
  { topic: 'Dirty read hint', tsql: 'FROM t WITH (NOLOCK)', postgres: 'not needed (MVCC)', note: 'Can show uncommitted or duplicated rows. Prefer READ_COMMITTED_SNAPSHOT.' },
  { topic: 'Refresh statistics', tsql: 'UPDATE STATISTICS t;  EXEC sp_updatestats', postgres: 'ANALYZE t', note: 'First thing to try when a plan suddenly looks wrong.' },
  { topic: 'Recent object changes', tsql: 'SELECT name, modify_date FROM sys.objects ORDER BY modify_date DESC', postgres: 'no direct equivalent (check migration history)', note: 'Useful for "what changed last week".' }
]
