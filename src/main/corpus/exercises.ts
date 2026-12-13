import type { Exercise } from '../../shared/ipc'

// Graded practice exercises. "Today" is always the literal date 2026-12-01.
// Sorting is only ever done on numeric / date / ASCII keys with explicit tie-breakers so results are engine independent.

const ex = (e: Omit<Exercise, 'kind'>): Exercise => ({ kind: 'exercise', ...e })
const same = (sql: string): { pglite: string; mssql: string } => ({ pglite: sql, mssql: sql })

export const EXERCISES: Exercise[] = [
  // ============================ BASIC (12) ============================
  ex({
    id: 'ex-select-01',
    level: 'basic',
    topic: 'select',
    title: 'Price list, highest first',
    promptMd: `Produce a price list of all products.

Return **ProductID, Name, UnitPrice**, sorted by UnitPrice highest first, then ProductID ascending.`,
    hint: 'ORDER BY accepts several keys, each with its own ASC or DESC.',
    solution: same(`SELECT ProductID, Name, UnitPrice FROM Products ORDER BY UnitPrice DESC, ProductID ASC`),
    orderMatters: true,
    explainMd: `Select only the three requested columns and give ORDER BY two keys: UnitPrice DESC, then ProductID ASC as the tie-breaker. Without a tie-breaker two products with the same price may come back in either order, which is a classic source of "it works on my machine" results. Ascending is the default, so writing ASC is optional but makes the intent clear. This is identical in T-SQL and PostgreSQL.`
  }),
  ex({
    id: 'ex-select-02',
    level: 'basic',
    topic: 'select',
    title: 'Which countries do we sell to?',
    promptMd: `List each country that appears in the Customers table exactly once.

Return a single column: **Country**. Order does not matter.`,
    hint: 'You want unique values of one column.',
    solution: same(`SELECT DISTINCT Country FROM Customers`),
    orderMatters: false,
    explainMd: `DISTINCT removes duplicate rows from the final result, so selecting only Country gives one row per country. GROUP BY Country gives the same answer. The common mistake is adding more columns (such as Name) to the select list, which makes every row distinct again. Works identically in T-SQL and PostgreSQL. Tip: when a result looks wrong, run the pieces separately first (the WHERE alone, then the select list) to see which part misbehaves.`
  }),
  ex({
    id: 'ex-filter-01',
    level: 'basic',
    topic: 'filter',
    title: 'Large Swedish and Norwegian accounts',
    promptMd: `Find customers in **Sweden or Norway** whose CreditLimit is **at least 50000**.

Return **CustomerID, Name, CreditLimit**. Order does not matter.`,
    hint: 'Use IN for the two countries and keep the comparison inclusive.',
    solution: same(`SELECT CustomerID, Name, CreditLimit FROM Customers WHERE Country IN ('Sweden', 'Norway') AND CreditLimit >= 50000`),
    orderMatters: false,
    explainMd: `Combine the conditions with AND and use IN for the list of countries. If you write Country = 'Sweden' OR Country = 'Norway' AND CreditLimit >= 50000, AND binds tighter than OR and the credit filter only applies to Norway, so use IN or add parentheses. "At least" means >=, not >. Same syntax in T-SQL and PostgreSQL. Tip: when a result looks wrong, run the pieces separately first (the WHERE alone, then the select list) to see which part misbehaves.`
  }),
  ex({
    id: 'ex-filter-02',
    level: 'basic',
    topic: 'dates',
    title: 'Third-quarter completed orders',
    promptMd: `List orders placed in **Q3 2026 (1 July to 30 September inclusive)** whose Status is **Shipped or Invoiced**.

Return **OrderID, OrderDate, Status**. Order does not matter.`,
    hint: 'Use a half-open date range: on or after the start, strictly before the day after the end.',
    solution: same(`SELECT OrderID, OrderDate, Status FROM Orders WHERE OrderDate >= '2026-07-01' AND OrderDate < '2026-10-01' AND Status IN ('Shipped', 'Invoiced')`),
    orderMatters: false,
    explainMd: `Use OrderDate >= '2026-07-01' AND OrderDate < '2026-10-01'. The half-open range is safe whether the column is DATE or DATETIME; BETWEEN '2026-07-01' AND '2026-09-30' would silently drop September 30 rows that carry a time part on a DATETIME column. ISO yyyy-mm-dd literals are language-independent in both engines. Tip: always state the reference date and whether boundaries are inclusive; most date bugs are off-by-one errors at the edges.`
  }),
  ex({
    id: 'ex-filter-03',
    level: 'basic',
    topic: 'filter',
    title: 'Active mid-priced products',
    promptMd: `List products with a UnitPrice **between 10 and 100 (inclusive)** that are **not discontinued** (Discontinued = 0).

Return **ProductID, SKU, UnitPrice**. Order does not matter.`,
    hint: 'BETWEEN includes both ends.',
    solution: same(`SELECT ProductID, SKU, UnitPrice FROM Products WHERE UnitPrice BETWEEN 10 AND 100 AND Discontinued = 0`),
    orderMatters: false,
    explainMd: `BETWEEN is inclusive on both ends, which is what the prompt asks for. Discontinued is a 0/1 integer, not a boolean, so compare it with = 0 (T-SQL has no boolean type, and PostgreSQL would reject WHERE NOT Discontinued on an INT). In support work always check whether a flag is stored as BIT, INT or text before filtering. Tip: when a result looks wrong, run the pieces separately first (the WHERE alone, then the select list) to see which part misbehaves.`
  }),
  ex({
    id: 'ex-null-01',
    level: 'basic',
    topic: 'null',
    title: 'Customers without an email address',
    promptMd: `Support wants to chase missing contact details. List customers whose Email is NULL.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'NULL is never equal to anything, not even to NULL.',
    solution: same(`SELECT CustomerID, Name FROM Customers WHERE Email IS NULL`),
    orderMatters: false,
    explainMd: `Use IS NULL. Writing Email = NULL never matches, because any comparison with NULL yields UNKNOWN, and WHERE only keeps rows that evaluate to TRUE. The mirror image is IS NOT NULL. Note that an empty string is not NULL; in real ERP data it is worth checking for both. Same in both engines. Tip: NULL handling is the most common source of silently missing rows, so always ask what should happen to rows where the value is unknown.`
  }),
  ex({
    id: 'ex-null-02',
    level: 'basic',
    topic: 'null',
    title: 'Orders never synced',
    promptMd: `List orders where **SyncedAt is NULL** (the integration has never stamped a sync time).

Return **OrderID, SyncStatus**. Order does not matter.`,
    hint: 'Test for the absence of a value with IS NULL.',
    solution: same(`SELECT OrderID, SyncStatus FROM Orders WHERE SyncedAt IS NULL`),
    orderMatters: false,
    explainMd: `A simple IS NULL filter. In ERP integrations a NULL timestamp usually means "never processed", but the status column can disagree with it, so it is worth comparing both when you investigate. Do not use <> to look for the opposite; use IS NOT NULL. Identical in T-SQL and PostgreSQL. Tip: NULL handling is the most common source of silently missing rows, so always ask what should happen to rows where the value is unknown.`
  }),
  ex({
    id: 'ex-null-03',
    level: 'basic',
    topic: 'null',
    title: 'Contact list with placeholder',
    promptMd: `Produce a contact list of **all customers**. Where Email is NULL show the text **(no email)** instead.

Return **CustomerID, Name, ContactEmail**, sorted by CustomerID ascending.`,
    hint: 'COALESCE returns the first non-NULL argument.',
    solution: same(`SELECT CustomerID, Name, COALESCE(Email, '(no email)') AS ContactEmail FROM Customers ORDER BY CustomerID`),
    orderMatters: true,
    explainMd: `COALESCE(Email, '(no email)') replaces NULL with a placeholder and is ANSI standard, so it works in both engines. T-SQL also has ISNULL(a, b), but it takes the data type of the first argument, which can truncate the replacement text; COALESCE is the safer habit. Keep every customer by not filtering on Email. Tip: NULL handling is the most common source of silently missing rows, so always ask what should happen to rows where the value is unknown.`
  }),
  ex({
    id: 'ex-case-01',
    level: 'basic',
    topic: 'case',
    title: 'Price bands',
    promptMd: `Classify every product into a price band:

- **Low** when UnitPrice < 50
- **Mid** when UnitPrice is from 50 up to but not including 200
- **High** when UnitPrice >= 200

Return **ProductID, UnitPrice, PriceBand**. Order does not matter.`,
    hint: 'A searched CASE evaluates its WHEN branches top to bottom.',
    solution: same(`SELECT ProductID, UnitPrice, CASE WHEN UnitPrice < 50 THEN 'Low' WHEN UnitPrice < 200 THEN 'Mid' ELSE 'High' END AS PriceBand FROM Products`),
    orderMatters: false,
    explainMd: `Because CASE stops at the first true branch, you only need the upper bound of each band; the second branch is implicitly "50 or more". Forgetting ELSE yields NULL for unmatched rows. T-SQL and PostgreSQL both support searched CASE expressions in the select list; remember that CASE is an expression, not a statement, so it cannot contain control-flow like PRINT.`
  }),
  ex({
    id: 'ex-case-02',
    level: 'basic',
    topic: 'case',
    title: 'Credit tiers',
    promptMd: `Label each customer's credit tier from CreditLimit:

- **Large** when CreditLimit >= 100000
- **Medium** when CreditLimit >= 25000 (and below 100000)
- **Small** otherwise

Return **CustomerID, Name, CreditTier**, sorted by CustomerID ascending.`,
    hint: 'Order the WHEN branches from the highest threshold down.',
    solution: same(`SELECT CustomerID, Name, CASE WHEN CreditLimit >= 100000 THEN 'Large' WHEN CreditLimit >= 25000 THEN 'Medium' ELSE 'Small' END AS CreditTier FROM Customers ORDER BY CustomerID`),
    orderMatters: true,
    explainMd: `The branches must be ordered from most to least restrictive: if you test >= 25000 first, every Large customer would be labelled Medium. A NULL CreditLimit would fall to ELSE, so in real data decide whether NULL should be "Small" or "Unknown". Works the same in T-SQL and PostgreSQL. Tip: test a CASE expression against boundary values (exactly 50, exactly 200) because off-by-one errors in thresholds are the usual defect.`
  }),
  ex({
    id: 'ex-select-03',
    level: 'basic',
    topic: 'select',
    title: 'Five most expensive active products',
    promptMd: `Return the **5 most expensive products that are not discontinued** (Discontinued = 0).

Return **ProductID, Name, UnitPrice**, sorted by UnitPrice descending, then ProductID ascending.`,
    hint: 'T-SQL limits rows with TOP (or OFFSET/FETCH); PostgreSQL uses LIMIT.',
    solution: {
      pglite: `SELECT ProductID, Name, UnitPrice FROM Products WHERE Discontinued = 0 ORDER BY UnitPrice DESC, ProductID ASC LIMIT 5`,
      mssql: `SELECT TOP 5 ProductID, Name, UnitPrice FROM Products WHERE Discontinued = 0 ORDER BY UnitPrice DESC, ProductID ASC`
    },
    orderMatters: true,
    explainMd: `Filter first, sort, then cut off five rows. T-SQL uses SELECT TOP 5 ... ORDER BY (or ORDER BY ... OFFSET 0 ROWS FETCH NEXT 5 ROWS ONLY); PostgreSQL uses LIMIT 5. TOP without ORDER BY returns an arbitrary five rows. The ProductID tie-breaker makes the fifth row deterministic when prices tie. TOP WITH TIES exists in T-SQL if you want every tied row.`
  }),
  ex({
    id: 'ex-strings-01',
    level: 'basic',
    topic: 'strings',
    title: 'German customer names, shouted',
    promptMd: `For customers in **Germany**, return **CustomerID, UpperName, NameLength** where UpperName is the Name in upper case and NameLength is the number of characters in Name.

Order does not matter.`,
    hint: 'T-SQL calls the length function LEN; PostgreSQL calls it LENGTH.',
    solution: {
      pglite: `SELECT CustomerID, UPPER(Name) AS UpperName, LENGTH(Name) AS NameLength FROM Customers WHERE Country = 'Germany'`,
      mssql: `SELECT CustomerID, UPPER(Name) AS UpperName, LEN(Name) AS NameLength FROM Customers WHERE Country = 'Germany'`
    },
    orderMatters: false,
    explainMd: `UPPER is the same in both engines. Length differs: T-SQL LEN (which ignores trailing spaces; use DATALENGTH for bytes) versus PostgreSQL LENGTH or CHAR_LENGTH. Also note that SQL Server comparisons are case-insensitive by default collation, while PostgreSQL string comparisons are case-sensitive, so Country = 'germany' would behave differently on each. Tip: collation and trailing spaces change string results between engines, so test with real data containing mixed case and spaces.`
  }),

  // ============================ INTERMEDIATE (20) ============================
  ex({
    id: 'ex-joins-01',
    level: 'intermediate',
    topic: 'joins',
    title: 'Open orders with customer names',
    promptMd: `List every order whose Status is **Open**, together with the customer's name.

Return **OrderID, Name, OrderDate**, where Name is the customer's name. Order does not matter.`,
    hint: 'Join Orders to Customers on CustomerID.',
    solution: same(`SELECT o.OrderID, c.Name, o.OrderDate FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID WHERE o.Status = 'Open'`),
    orderMatters: false,
    explainMd: `A plain INNER JOIN on the foreign key. Alias the tables and qualify every column; with two tables both having a Name-like column an unqualified reference raises an "ambiguous column" error in both engines. The filter on Status goes in WHERE because it belongs to the orders side; with an inner join it makes no difference whether it is in ON or WHERE.`
  }),
  ex({
    id: 'ex-joins-02',
    level: 'intermediate',
    topic: 'joins',
    title: 'Swedish order lines with SKU',
    promptMd: `For customers in **Sweden**, list every order line with the product SKU.

Return **Name, OrderID, SKU, Qty**, where Name is the customer's name. Order does not matter.`,
    hint: 'Chain four tables: Customers, Orders, OrderLines, Products.',
    solution: same(`SELECT c.Name, o.OrderID, p.SKU, ol.Qty FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN OrderLines ol ON ol.OrderID = o.OrderID JOIN Products p ON p.ProductID = ol.ProductID WHERE c.Country = 'Sweden'`),
    orderMatters: false,
    explainMd: `Follow the foreign keys from customer to order to line to product. Each ON clause links the table you just added to one already in the query. Customers with no orders, and orders with no lines, vanish because every join is inner; that is what the prompt wants. If a row count looks too high, you probably joined on the wrong key and created a many-to-many multiplication.`
  }),
  ex({
    id: 'ex-joins-03',
    level: 'intermediate',
    topic: 'joins',
    title: 'Customers who never ordered',
    promptMd: `Find customers that have **no orders at all**.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'LEFT JOIN, then keep the rows where the right side is NULL.',
    solution: same(`SELECT c.CustomerID, c.Name FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID WHERE o.OrderID IS NULL`),
    orderMatters: false,
    explainMd: `This is the anti-join pattern: LEFT JOIN keeps every customer, unmatched ones get NULLs for the order columns, and WHERE o.OrderID IS NULL keeps only those. Test a column that can never be NULL in a real match (the primary key). Putting the NULL test in the ON clause, or filtering on another o column in WHERE, defeats the pattern. NOT EXISTS is an equivalent alternative.`
  }),
  ex({
    id: 'ex-joins-04',
    level: 'intermediate',
    topic: 'joins',
    title: 'Products nobody has ordered',
    promptMd: `Find products that do not appear on any order line.

Return **ProductID, SKU**. Order does not matter.`,
    hint: 'NOT EXISTS with a correlated subquery against OrderLines.',
    solution: same(`SELECT p.ProductID, p.SKU FROM Products p WHERE NOT EXISTS (SELECT 1 FROM OrderLines ol WHERE ol.ProductID = p.ProductID)`),
    orderMatters: false,
    explainMd: `NOT EXISTS is the safest anti-join. The alternative NOT IN (SELECT ProductID FROM OrderLines) returns no rows at all if the subquery contains a single NULL, a trap that bites on nullable foreign keys. LEFT JOIN ... IS NULL also works. The SELECT 1 inside EXISTS is only a convention; the select list is ignored. Tip: after writing a join, compare row counts with and without it; an unexpected jump usually means a many-to-many multiplication or a missing join condition.`
  }),
  ex({
    id: 'ex-joins-05',
    level: 'intermediate',
    topic: 'joins',
    title: 'Order count per customer, zeros included',
    promptMd: `For **every customer**, count their orders, including customers with none (count 0).

Return **CustomerID, OrderCount**. Order does not matter.`,
    hint: 'COUNT(column) ignores NULLs; COUNT(*) does not.',
    solution: same(`SELECT c.CustomerID, COUNT(o.OrderID) AS OrderCount FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID GROUP BY c.CustomerID`),
    orderMatters: false,
    explainMd: `Use LEFT JOIN so customers without orders survive, then COUNT(o.OrderID), which counts only non-NULL order ids and so yields 0 for them. COUNT(*) would return 1 for those customers because the NULL-extended row still counts as a row. This difference is one of the most common reporting bugs. Tip: after writing a join, compare row counts with and without it; an unexpected jump usually means a many-to-many multiplication or a missing join condition.`
  }),
  ex({
    id: 'ex-joins-06',
    level: 'intermediate',
    topic: 'joins',
    title: 'Shipped orders with warehouse city and invoice',
    promptMd: `For orders with Status **Shipped**, show the city of the shipping warehouse and the invoice amount if one exists (NULL when not invoiced).

Return **OrderID, City, Amount**. Order does not matter.`,
    hint: 'Inner join the warehouse, but LEFT JOIN the invoice.',
    solution: same(`SELECT o.OrderID, w.City, i.Amount FROM Orders o JOIN Warehouses w ON w.WarehouseID = o.WarehouseID LEFT JOIN Invoices i ON i.OrderID = o.OrderID WHERE o.Status = 'Shipped'`),
    orderMatters: false,
    explainMd: `Mix join types deliberately: INNER JOIN for the warehouse (every order has one) and LEFT JOIN for the invoice (it may be missing, and those rows are exactly the interesting ones). The Status filter is on the driving table so it can safely sit in WHERE. Putting a filter on the right-hand table of a LEFT JOIN in WHERE would turn it into an inner join.`
  }),
  ex({
    id: 'ex-joins-07',
    level: 'intermediate',
    topic: 'joins',
    title: 'Stock below reorder level',
    promptMd: `List inventory rows where **QtyOnHand is below ReorderLevel**.

Return **warehouse Name, SKU, QtyOnHand, ReorderLevel** (four columns, in that order). Order does not matter.`,
    hint: 'Inventory joins to both Warehouses and Products.',
    solution: same(`SELECT w.Name, p.SKU, inv.QtyOnHand, inv.ReorderLevel FROM Inventory inv JOIN Warehouses w ON w.WarehouseID = inv.WarehouseID JOIN Products p ON p.ProductID = inv.ProductID WHERE inv.QtyOnHand < inv.ReorderLevel`),
    orderMatters: false,
    explainMd: `Inventory has a composite key (WarehouseID, ProductID) and two foreign keys, so it joins to each parent on its own column. The comparison is column against column, which is perfectly valid in WHERE. Strictly below means <, not <=: a row exactly at the reorder level is not yet short. Tip: after writing a join, compare row counts with and without it; an unexpected jump usually means a many-to-many multiplication or a missing join condition.`
  }),
  ex({
    id: 'ex-aggregation-01',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Order totals from lines',
    promptMd: `Compute the total value of each order from its lines (Qty multiplied by the line UnitPrice).

Return **OrderID, OrderTotal**. Orders without lines are not expected in the output. Order does not matter.`,
    hint: 'Aggregate Qty * UnitPrice per OrderID.',
    solution: same(`SELECT OrderID, SUM(Qty * UnitPrice) AS OrderTotal FROM OrderLines GROUP BY OrderID`),
    orderMatters: false,
    explainMd: `Multiply inside the aggregate: SUM(Qty * UnitPrice), not SUM(Qty) * SUM(UnitPrice), which gives a meaningless number. Use the line's own UnitPrice (the price agreed on the order), not the list price from Products. Every non-aggregated column in the select list must appear in GROUP BY, in both engines. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-aggregation-02',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Orders per status',
    promptMd: `Count how many orders exist in each Status.

Return **Status, OrderCount**. Order does not matter.`,
    hint: 'GROUP BY the column you display.',
    solution: same(`SELECT Status, COUNT(*) AS OrderCount FROM Orders GROUP BY Status`),
    orderMatters: false,
    explainMd: `The simplest GROUP BY: one output row per distinct Status. COUNT(*) counts rows per group. A status with zero orders will not appear, because GROUP BY only produces groups that exist; to show zeros you would need to join from a list of statuses. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-aggregation-03',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Repeat customers',
    promptMd: `Find customers that have placed **more than 2 orders**.

Return **CustomerID, OrderCount**. Order does not matter.`,
    hint: 'Filter on an aggregate with HAVING, not WHERE.',
    solution: same(`SELECT CustomerID, COUNT(*) AS OrderCount FROM Orders GROUP BY CustomerID HAVING COUNT(*) > 2`),
    orderMatters: false,
    explainMd: `WHERE filters rows before grouping, so it cannot see COUNT(*); HAVING filters groups after aggregation. Repeat the aggregate in HAVING rather than the alias, because T-SQL does not allow select-list aliases there (PostgreSQL does not either). Use WHERE first for any row-level condition, since it reduces the work done before grouping. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-aggregation-04',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Cancellation rate inputs by country',
    promptMd: `For each customer country, give the total number of orders and how many were **Cancelled**.

Return **Country, TotalOrders, CancelledOrders**. Order does not matter.`,
    hint: 'SUM over a CASE that yields 1 or 0 gives a conditional count.',
    solution: same(`SELECT c.Country, COUNT(*) AS TotalOrders, SUM(CASE WHEN o.Status = 'Cancelled' THEN 1 ELSE 0 END) AS CancelledOrders FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID GROUP BY c.Country`),
    orderMatters: false,
    explainMd: `Conditional aggregation: put a CASE inside SUM to count only matching rows in the same pass, instead of running two queries and joining them. This pattern is the basis of manual pivots. Leave ELSE 0 (not NULL) so groups with no cancellations show 0; SUM of all NULLs would return NULL. Works unchanged in both engines. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-aggregation-05',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Average invoice per country',
    promptMd: `Calculate the average invoice Amount per customer Country (invoices link to customers through their order).

Return **Country, AvgAmount** with AvgAmount rounded to 2 decimals. Order does not matter.`,
    hint: 'Three tables: Invoices, Orders, Customers. Wrap AVG in ROUND(..., 2).',
    solution: same(`SELECT c.Country, ROUND(AVG(i.Amount), 2) AS AvgAmount FROM Invoices i JOIN Orders o ON o.OrderID = i.OrderID JOIN Customers c ON c.CustomerID = o.CustomerID GROUP BY c.Country`),
    orderMatters: false,
    explainMd: `Invoices have no CustomerID of their own, so you must hop through Orders. AVG on a DECIMAL column stays decimal in both engines, so ROUND(..., 2) behaves the same. Be careful with AVG on an INT column in T-SQL: it performs integer averaging and truncates; cast to DECIMAL first. Rounding is only done once at the end. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-aggregation-06',
    level: 'intermediate',
    topic: 'aggregation',
    title: 'Stock per warehouse',
    promptMd: `For each warehouse that holds inventory, give the total quantity on hand and the number of inventory rows.

Return **WarehouseID, Name, TotalQty, ProductCount**. Order does not matter.`,
    hint: 'Group by both the id and the name.',
    solution: same(`SELECT w.WarehouseID, w.Name, SUM(inv.QtyOnHand) AS TotalQty, COUNT(*) AS ProductCount FROM Warehouses w JOIN Inventory inv ON inv.WarehouseID = w.WarehouseID GROUP BY w.WarehouseID, w.Name`),
    orderMatters: false,
    explainMd: `Group by the key and every other non-aggregated column you display. PostgreSQL would accept grouping by the primary key alone (functional dependency), but T-SQL requires every selected non-aggregate column in GROUP BY, so write both for portable code. COUNT(*) is the number of inventory rows, i.e. products stocked in that warehouse. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-subquery-01',
    level: 'intermediate',
    topic: 'subquery',
    title: 'Above-average priced products',
    promptMd: `List products priced **above the average UnitPrice of all products**.

Return **ProductID, UnitPrice**. Order does not matter.`,
    hint: 'A scalar subquery in the WHERE clause can compute the average.',
    solution: same(`SELECT ProductID, UnitPrice FROM Products WHERE UnitPrice > (SELECT AVG(UnitPrice) FROM Products)`),
    orderMatters: false,
    explainMd: `The scalar subquery runs once and returns a single value, which the outer query compares against. You cannot write WHERE UnitPrice > AVG(UnitPrice) directly because aggregates are not allowed in WHERE. Make sure the subquery returns exactly one row and one column, otherwise both engines raise an error. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-subquery-02',
    level: 'intermediate',
    topic: 'subquery',
    title: 'Customers with a cancelled order',
    promptMd: `List customers who have **at least one order with Status Cancelled**, each customer once.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'EXISTS avoids duplicates that a join would create.',
    solution: same(`SELECT c.CustomerID, c.Name FROM Customers c WHERE EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID AND o.Status = 'Cancelled')`),
    orderMatters: false,
    explainMd: `EXISTS stops at the first matching row and never multiplies the customer. If you join Customers to Orders instead, a customer with three cancelled orders appears three times unless you add DISTINCT. The correlation (o.CustomerID = c.CustomerID) is what ties the subquery to the current outer row. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-subquery-03',
    level: 'intermediate',
    topic: 'subquery',
    title: 'Dispatched but never invoiced',
    promptMd: `Find orders whose Status is **Shipped or Invoiced** but for which **no invoice row exists**.

Return **OrderID, Status**. Order does not matter.`,
    hint: 'NOT EXISTS against Invoices.',
    solution: same(`SELECT o.OrderID, o.Status FROM Orders o WHERE o.Status IN ('Shipped', 'Invoiced') AND NOT EXISTS (SELECT 1 FROM Invoices i WHERE i.OrderID = o.OrderID)`),
    orderMatters: false,
    explainMd: `A typical finance reconciliation: the status says the order has been dispatched or billed, the invoices table disagrees. NOT EXISTS is NULL-safe, unlike NOT IN. An order marked Invoiced with no invoice row would be a data-integrity issue worth escalating; one marked Shipped may just be waiting for the billing run. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-dates-01',
    level: 'intermediate',
    topic: 'dates',
    title: 'Orders per month in 2026',
    promptMd: `Count orders placed in each calendar month of **2026**.

Return **MonthNo, OrderCount** where MonthNo is the month number 1 to 12 as an integer. Only months that have orders need to appear. Order does not matter.`,
    hint: 'Extract the month; T-SQL has MONTH(), PostgreSQL has EXTRACT.',
    solution: {
      pglite: `SELECT CAST(EXTRACT(MONTH FROM OrderDate) AS INT) AS MonthNo, COUNT(*) AS OrderCount FROM Orders WHERE OrderDate >= '2026-01-01' AND OrderDate < '2027-01-01' GROUP BY CAST(EXTRACT(MONTH FROM OrderDate) AS INT)`,
      mssql: `SELECT MONTH(OrderDate) AS MonthNo, COUNT(*) AS OrderCount FROM Orders WHERE OrderDate >= '2026-01-01' AND OrderDate < '2027-01-01' GROUP BY MONTH(OrderDate)`
    },
    orderMatters: false,
    explainMd: `Group by the month expression, and repeat the expression in GROUP BY because neither engine lets you group by a select alias reliably (T-SQL does not at all). Filter the year with a half-open range so an index on OrderDate can still be used; wrapping the column in YEAR(OrderDate) = 2026 works but is not sargable. PostgreSQL EXTRACT returns a numeric type, hence the CAST to INT.`
  }),
  ex({
    id: 'ex-dates-02',
    level: 'intermediate',
    topic: 'dates',
    title: 'Days to pay',
    promptMd: `For every **paid** invoice (PaidDate is not NULL) calculate the number of days between IssuedDate and PaidDate (PaidDate minus IssuedDate; negative values are allowed).

Return **InvoiceID, DaysToPay**. Order does not matter.`,
    hint: 'T-SQL: DATEDIFF(day, start, end). PostgreSQL: subtract the dates.',
    solution: {
      pglite: `SELECT InvoiceID, PaidDate - IssuedDate AS DaysToPay FROM Invoices WHERE PaidDate IS NOT NULL`,
      mssql: `SELECT InvoiceID, DATEDIFF(day, IssuedDate, PaidDate) AS DaysToPay FROM Invoices WHERE PaidDate IS NOT NULL`
    },
    orderMatters: false,
    explainMd: `In T-SQL DATEDIFF(day, earlier, later) counts day boundaries crossed and returns an int; the argument order is the classic trap. In PostgreSQL subtracting two DATE values directly gives an integer number of days. A negative result means the invoice was recorded as paid before it was issued, which is a data-quality problem rather than a calculation error. Tip: always state the reference date and whether boundaries are inclusive; most date bugs are off-by-one errors at the edges.`
  }),
  ex({
    id: 'ex-dates-03',
    level: 'intermediate',
    topic: 'dates',
    title: 'Unpaid more than 30 days',
    promptMd: `As of **2026-12-01**, list unpaid invoices (PaidDate IS NULL) issued **more than 30 days** earlier.

Return **InvoiceID, DaysOutstanding**, where DaysOutstanding is the number of days from IssuedDate to 2026-12-01. Order does not matter.`,
    hint: 'Never use the current date; compare against the literal 2026-12-01.',
    solution: {
      pglite: `SELECT InvoiceID, CAST('2026-12-01' AS DATE) - IssuedDate AS DaysOutstanding FROM Invoices WHERE PaidDate IS NULL AND CAST('2026-12-01' AS DATE) - IssuedDate > 30`,
      mssql: `SELECT InvoiceID, DATEDIFF(day, IssuedDate, CAST('2026-12-01' AS DATE)) AS DaysOutstanding FROM Invoices WHERE PaidDate IS NULL AND DATEDIFF(day, IssuedDate, CAST('2026-12-01' AS DATE)) > 30`
    },
    orderMatters: false,
    explainMd: `Ageing is always measured against a reference date. In production you would use GETDATE() or CURRENT_DATE, but fixing the date makes the answer reproducible. "More than 30" is strictly greater than 30. Only rows with PaidDate IS NULL are open items; do not test PaidDate = NULL. Tip: always state the reference date and whether boundaries are inclusive; most date bugs are off-by-one errors at the edges.`
  }),
  ex({
    id: 'ex-strings-02',
    level: 'intermediate',
    topic: 'strings',
    title: 'Customers per email domain',
    promptMd: `Count customers per **email domain** (the text after the @ sign, converted to lower case). Ignore customers whose Email is NULL.

Return **Domain, CustomerCount**. Order does not matter.`,
    hint: 'Find the position of @, take everything after it. T-SQL: CHARINDEX and LEN; PostgreSQL: POSITION and LENGTH.',
    solution: {
      pglite: `WITH d AS (SELECT LOWER(SUBSTRING(Email, POSITION('@' IN Email) + 1, LENGTH(Email))) AS Domain FROM Customers WHERE Email IS NOT NULL) SELECT Domain, COUNT(*) AS CustomerCount FROM d GROUP BY Domain`,
      mssql: `WITH d AS (SELECT LOWER(SUBSTRING(Email, CHARINDEX('@', Email) + 1, LEN(Email))) AS Domain FROM Customers WHERE Email IS NOT NULL) SELECT Domain, COUNT(*) AS CustomerCount FROM d GROUP BY Domain`
    },
    orderMatters: false,
    explainMd: `Computing the domain in a CTE means the string expression is written once and grouped by name afterwards. T-SQL SUBSTRING requires a length argument, so pass LEN(Email) (anything at least as long as the remainder works). CHARINDEX('@', Email) returns the 1-based position, or 0 when absent. LOWER makes example.com and Example.com one group. Tip: collation and trailing spaces change string results between engines, so test with real data containing mixed case and spaces.`
  }),

  // ============================ ADVANCED (18) ============================
  ex({
    id: 'ex-cte-01',
    level: 'advanced',
    topic: 'cte',
    title: 'Orders above the average order value',
    promptMd: `Using order totals computed from OrderLines (Qty * UnitPrice per order), list orders whose total is **greater than the average order total** (averaged over orders that have lines).

Return **OrderID, OrderTotal**. Order does not matter.`,
    hint: 'Build the per-order totals once in a CTE and reference it twice.',
    solution: same(`WITH ot AS (SELECT OrderID, SUM(Qty * UnitPrice) AS OrderTotal FROM OrderLines GROUP BY OrderID) SELECT OrderID, OrderTotal FROM ot WHERE OrderTotal > (SELECT AVG(OrderTotal) FROM ot)`),
    orderMatters: false,
    explainMd: `You cannot nest aggregates (AVG(SUM(...))) so compute the totals first. A CTE names that intermediate result and lets you reference it both in the FROM clause and inside the scalar subquery. In T-SQL the statement before a WITH must end with a semicolon if it is not the first statement in the batch. The CTE is not materialised in either engine; it is re-evaluated where used.`
  }),
  ex({
    id: 'ex-cte-02',
    level: 'advanced',
    topic: 'cte',
    title: 'Strong months',
    promptMd: `Calculate revenue per month for **2026** from OrderLines on orders whose Status is **not Cancelled**. Then list the months whose revenue is **greater than the average monthly revenue** (average across the months present).

Return **MonthNo, Revenue** (MonthNo as an integer 1 to 12). Order does not matter.`,
    hint: 'One CTE for the monthly sums, then compare to a subquery average of that CTE.',
    solution: {
      pglite: `WITH m AS (SELECT CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT) AS MonthNo, SUM(ol.Qty * ol.UnitPrice) AS Revenue FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT)) SELECT MonthNo, Revenue FROM m WHERE Revenue > (SELECT AVG(Revenue) FROM m)`,
      mssql: `WITH m AS (SELECT MONTH(o.OrderDate) AS MonthNo, SUM(ol.Qty * ol.UnitPrice) AS Revenue FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY MONTH(o.OrderDate)) SELECT MonthNo, Revenue FROM m WHERE Revenue > (SELECT AVG(Revenue) FROM m)`
    },
    orderMatters: false,
    explainMd: `Define "revenue" explicitly: lines on non-cancelled orders, priced at the line price. The CTE aggregates to one row per month, then the outer query compares each month against the average of those monthly figures (not the average order). A common mistake is averaging line values directly, which answers a different question. Orders with no lines contribute nothing because of the inner join.`
  }),
  ex({
    id: 'ex-window-01',
    level: 'advanced',
    topic: 'window',
    title: 'Price rank within category',
    promptMd: `Rank products by UnitPrice **within their Category**, most expensive first, using **RANK()** (tied prices share a rank and leave a gap).

Return **ProductID, Category, UnitPrice, PriceRank**. Order does not matter.`,
    hint: 'PARTITION BY restarts the ranking for each category.',
    solution: same(`SELECT ProductID, Category, UnitPrice, RANK() OVER (PARTITION BY Category ORDER BY UnitPrice DESC) AS PriceRank FROM Products`),
    orderMatters: false,
    explainMd: `PARTITION BY Category resets the numbering per category and ORDER BY inside OVER defines the ranking order. RANK leaves gaps after ties (1,1,3), DENSE_RANK does not (1,1,2), and ROW_NUMBER breaks ties arbitrarily (1,2,3), so choose deliberately. Window functions run after WHERE and GROUP BY, so you cannot filter on them directly; wrap the query in a CTE for that. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-window-02',
    level: 'advanced',
    topic: 'window',
    title: 'Latest order per customer',
    promptMd: `For each customer that has orders, return their **most recent order** (latest OrderDate; if two orders share a date pick the higher OrderID).

Return **CustomerID, OrderID**. Order does not matter.`,
    hint: 'ROW_NUMBER partitioned by customer, newest first, then keep number 1.',
    solution: same(`WITH r AS (SELECT CustomerID, OrderID, ROW_NUMBER() OVER (PARTITION BY CustomerID ORDER BY OrderDate DESC, OrderID DESC) AS rn FROM Orders) SELECT CustomerID, OrderID FROM r WHERE rn = 1`),
    orderMatters: false,
    explainMd: `This is the top-1-per-group pattern. Number the rows within each customer from newest to oldest, then filter rn = 1 in an outer query, since window functions cannot appear in WHERE. The OrderID tie-breaker makes the result deterministic. A GROUP BY with MAX(OrderDate) would give the date but not the matching order without a further join. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-window-03',
    level: 'advanced',
    topic: 'window',
    title: 'Two priciest products per category',
    promptMd: `Return the **top 2 products by UnitPrice in each Category** (break price ties by lower ProductID first).

Return **Category, ProductID, UnitPrice**. Order does not matter.`,
    hint: 'ROW_NUMBER with a tie-breaker, then keep rn <= 2.',
    solution: same(`WITH r AS (SELECT Category, ProductID, UnitPrice, ROW_NUMBER() OVER (PARTITION BY Category ORDER BY UnitPrice DESC, ProductID ASC) AS rn FROM Products) SELECT Category, ProductID, UnitPrice FROM r WHERE rn <= 2`),
    orderMatters: false,
    explainMd: `Top-N per group needs a window function; TOP or LIMIT alone only cuts the whole result. Use ROW_NUMBER (not RANK) when you need exactly N rows per group, because RANK can return more than N when ties straddle the boundary. In T-SQL, CROSS APPLY with a TOP subquery is another popular approach. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-window-04',
    level: 'advanced',
    topic: 'window',
    title: 'Running total of invoicing',
    promptMd: `List invoices in issue order (IssuedDate ascending, then InvoiceID ascending) with a **running total of Amount** up to and including each invoice.

Return **InvoiceID, IssuedDate, Amount, RunningTotal**, sorted by IssuedDate then InvoiceID.`,
    hint: 'SUM(...) OVER (ORDER BY ... ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW).',
    solution: same(`SELECT InvoiceID, IssuedDate, Amount, SUM(Amount) OVER (ORDER BY IssuedDate, InvoiceID ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS RunningTotal FROM Invoices ORDER BY IssuedDate, InvoiceID`),
    orderMatters: true,
    explainMd: `Give the window an ORDER BY that is unique (date plus id) and an explicit ROWS frame. Without a frame the default is RANGE UNBOUNDED PRECEDING, which treats rows with the same date as peers and gives them the same running total; in SQL Server it is also much slower because it spools to disk. The window ORDER BY does not sort the final output, so add an outer ORDER BY.`
  }),
  ex({
    id: 'ex-window-05',
    level: 'advanced',
    topic: 'window',
    title: 'Days since the previous order',
    promptMd: `For each order, show the number of days since the **same customer's previous order** (previous by OrderDate, then OrderID). The first order of a customer has NULL.

Return **OrderID, CustomerID, OrderDate, DaysSincePrev**. Order does not matter.`,
    hint: 'LAG(OrderDate) partitioned by customer gives the previous date.',
    solution: {
      pglite: `SELECT OrderID, CustomerID, OrderDate, OrderDate - LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID) AS DaysSincePrev FROM Orders`,
      mssql: `SELECT OrderID, CustomerID, OrderDate, DATEDIFF(day, LAG(OrderDate) OVER (PARTITION BY CustomerID ORDER BY OrderDate, OrderID), OrderDate) AS DaysSincePrev FROM Orders`
    },
    orderMatters: false,
    explainMd: `LAG looks one row back inside the partition; with no earlier row it returns NULL, and any date arithmetic on NULL stays NULL. T-SQL needs DATEDIFF(day, previous, current); PostgreSQL can subtract dates directly. Always include a tie-breaker in the window ORDER BY, otherwise two orders on the same day can swap and change the answer. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-window-06',
    level: 'advanced',
    topic: 'window',
    title: 'Duplicate customers to remove',
    promptMd: `Some customers were entered twice (same **Name and Country**, different CustomerID). For each such group keep the row with the **lowest CustomerID** and return the **other** rows, i.e. the ones that would be deleted.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'ROW_NUMBER per (Name, Country) ordered by CustomerID; keep rn > 1.',
    solution: same(`WITH r AS (SELECT CustomerID, Name, ROW_NUMBER() OVER (PARTITION BY Name, Country ORDER BY CustomerID) AS rn FROM Customers) SELECT CustomerID, Name FROM r WHERE rn > 1`),
    orderMatters: false,
    explainMd: `The standard de-duplication pattern: number rows within each duplicate group, keep number 1, act on the rest. In T-SQL you could DELETE directly from the CTE, but in real ERP data check foreign keys first: orders, invoices or contact records may point at the duplicate, so merge those to the survivor before deleting anything. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-subquery-04',
    level: 'advanced',
    topic: 'subquery',
    title: 'Pricier than their category average',
    promptMd: `List products whose UnitPrice is **greater than the average UnitPrice of their own Category**.

Return **ProductID, Category, UnitPrice**. Order does not matter.`,
    hint: 'A correlated subquery re-computes the average for each outer row.',
    solution: same(`SELECT p.ProductID, p.Category, p.UnitPrice FROM Products p WHERE p.UnitPrice > (SELECT AVG(p2.UnitPrice) FROM Products p2 WHERE p2.Category = p.Category)`),
    orderMatters: false,
    explainMd: `The inner query refers to the outer alias p, so it is evaluated per category. Use a different alias (p2) for the inner table or the correlation silently compares a row with itself. Equivalent set-based alternatives are a join to a grouped derived table, or AVG(UnitPrice) OVER (PARTITION BY Category) in a CTE. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-subquery-05',
    level: 'advanced',
    topic: 'subquery',
    title: 'Gone quiet before June',
    promptMd: `List customers whose **most recent order date is before 2026-06-01**. Customers with no orders at all are not included.

Return **CustomerID, LastOrderDate**. Order does not matter.`,
    hint: 'A correlated MAX(OrderDate) subquery; NULL compares false.',
    solution: same(`SELECT c.CustomerID, (SELECT MAX(o.OrderDate) FROM Orders o WHERE o.CustomerID = c.CustomerID) AS LastOrderDate FROM Customers c WHERE (SELECT MAX(o.OrderDate) FROM Orders o WHERE o.CustomerID = c.CustomerID) < '2026-06-01'`),
    orderMatters: false,
    explainMd: `A scalar correlated subquery returns each customer's latest order date. For customers without orders MAX is NULL, and NULL < date evaluates to UNKNOWN so they drop out, which is what the prompt wants. You can express the same thing more readably with GROUP BY CustomerID HAVING MAX(OrderDate) < '2026-06-01' on the Orders table alone. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-joins-08',
    level: 'advanced',
    topic: 'joins',
    title: 'Invoices that disagree with their order',
    promptMd: `Find invoices whose **Amount differs from the sum of the order's lines** (Qty * UnitPrice). Only consider invoices whose order has at least one line.

Return **InvoiceID, OrderID, Amount, LinesTotal**. Order does not matter.`,
    hint: 'Aggregate lines per order in a CTE, then join to Invoices and compare.',
    solution: same(`WITH lt AS (SELECT OrderID, SUM(Qty * UnitPrice) AS LinesTotal FROM OrderLines GROUP BY OrderID) SELECT i.InvoiceID, i.OrderID, i.Amount, lt.LinesTotal FROM Invoices i JOIN lt ON lt.OrderID = i.OrderID WHERE i.Amount <> lt.LinesTotal`),
    orderMatters: false,
    explainMd: `Aggregate before joining. If you join Invoices straight to OrderLines and then SUM, each invoice amount is repeated once per line, so totals explode. Both columns are DECIMAL(12,2), so equality is exact and no tolerance is needed. This is a typical month-end reconciliation: differences usually come from a price change or a line edited after invoicing. Tip: after writing a join, compare row counts with and without it; an unexpected jump usually means a many-to-many multiplication or a missing join condition.`
  }),
  ex({
    id: 'ex-joins-09',
    level: 'advanced',
    topic: 'joins',
    title: 'Order line price differs from list price',
    promptMd: `Find order lines whose UnitPrice **differs from the product's current list UnitPrice** in Products.

Return **OrderLineID, LinePrice, ListPrice** (the line's price and the product's price). Order does not matter.`,
    hint: 'Join OrderLines to Products and compare the two UnitPrice columns.',
    solution: same(`SELECT ol.OrderLineID, ol.UnitPrice AS LinePrice, p.UnitPrice AS ListPrice FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice`),
    orderMatters: false,
    explainMd: `Both tables have a column called UnitPrice, so alias them in the output to tell them apart. A difference can be legitimate (negotiated discount, price change since the order) or an error (manual override). The support question is who changed it and when, which the ERP audit trail, not this table, will tell you. Tip: after writing a join, compare row counts with and without it; an unexpected jump usually means a many-to-many multiplication or a missing join condition.`
  }),
  ex({
    id: 'ex-window-07',
    level: 'advanced',
    topic: 'window',
    title: 'Spend quartiles',
    promptMd: `Compute each customer's total spend (Qty * UnitPrice over lines of orders that are **not Cancelled**), then split customers with spend into **4 equal groups** with NTILE(4), highest spenders in group 1. Break ties on spend by lower CustomerID first.

Return **CustomerID, TotalSpend, Quartile**. Order does not matter.`,
    hint: 'NTILE(4) OVER (ORDER BY TotalSpend DESC, CustomerID).',
    solution: same(`WITH s AS (SELECT o.CustomerID, SUM(ol.Qty * ol.UnitPrice) AS TotalSpend FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' GROUP BY o.CustomerID) SELECT CustomerID, TotalSpend, NTILE(4) OVER (ORDER BY TotalSpend DESC, CustomerID) AS Quartile FROM s`),
    orderMatters: false,
    explainMd: `Aggregate first, then apply NTILE over the aggregated rows. When the number of rows does not divide evenly the earlier groups get the extra row, in both engines, so the result is well defined once ties are broken by CustomerID. Customers with no qualifying orders have no row to rank, so they are excluded. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-cte-03',
    level: 'advanced',
    topic: 'cte',
    title: 'All twelve months, zeros included',
    promptMd: `Return a row for **every month 1 to 12** with the number of orders placed in that month of **2026**, showing **0** for months with no orders.

Return **MonthNo, OrderCount**. Order does not matter.`,
    hint: 'Generate the numbers 1 to 12 with a recursive CTE and LEFT JOIN the orders. T-SQL omits the word RECURSIVE.',
    solution: {
      pglite: `WITH RECURSIVE nums(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM nums WHERE n < 12) SELECT nums.n AS MonthNo, COUNT(o.OrderID) AS OrderCount FROM nums LEFT JOIN Orders o ON CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT) = nums.n AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY nums.n`,
      mssql: `WITH nums(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM nums WHERE n < 12) SELECT nums.n AS MonthNo, COUNT(o.OrderID) AS OrderCount FROM nums LEFT JOIN Orders o ON MONTH(o.OrderDate) = nums.n AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY nums.n`
    },
    orderMatters: false,
    explainMd: `A calendar or number table is the standard fix for missing groups. The recursive CTE has an anchor (SELECT 1) and a recursive member that stops at 12. PostgreSQL requires WITH RECURSIVE; T-SQL uses plain WITH and has a default recursion limit of 100 (OPTION (MAXRECURSION n) changes it). Put the year filter inside the ON clause, otherwise the LEFT JOIN turns into an inner join and the empty months vanish.`
  }),
  ex({
    id: 'ex-window-08',
    level: 'advanced',
    topic: 'window',
    title: 'Share of the customer total',
    promptMd: `Compute each order's total (sum of Qty * UnitPrice, orders with lines only) and the **percentage it represents of that customer's total across all their orders**, rounded to 2 decimals.

Return **OrderID, CustomerID, OrderTotal, PctOfCustomer**. Order does not matter.`,
    hint: 'SUM(OrderTotal) OVER (PARTITION BY CustomerID) gives the customer total on every row.',
    solution: same(`WITH ot AS (SELECT o.OrderID, o.CustomerID, CAST(SUM(ol.Qty * ol.UnitPrice) AS DECIMAL(18,2)) AS OrderTotal FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID GROUP BY o.OrderID, o.CustomerID) SELECT OrderID, CustomerID, OrderTotal, ROUND(100.0 * OrderTotal / SUM(OrderTotal) OVER (PARTITION BY CustomerID), 2) AS PctOfCustomer FROM ot`),
    orderMatters: false,
    explainMd: `A window aggregate without ORDER BY returns the partition total on every row, letting you divide without a self-join. Multiply by 100.0 (decimal) rather than 100 to avoid integer arithmetic. The explicit CAST to DECIMAL(18,2) keeps both engines on the same numeric type. If a partition total could be zero, guard the division with NULLIF(..., 0). Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-subquery-06',
    level: 'advanced',
    topic: 'subquery',
    title: 'Customers who stopped ordering',
    promptMd: `List customers who **have at least one order** but **none on or after 2026-09-01**.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'Combine EXISTS (has orders) and NOT EXISTS (no recent orders).',
    solution: same(`SELECT c.CustomerID, c.Name FROM Customers c WHERE EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID) AND NOT EXISTS (SELECT 1 FROM Orders o2 WHERE o2.CustomerID = c.CustomerID AND o2.OrderDate >= '2026-09-01')`),
    orderMatters: false,
    explainMd: `Using only NOT EXISTS would also return the customers who never ordered, which is a different group (they are not "lapsed", they are "never started"). Pair it with a positive EXISTS. Spotting the difference between lapsed and dormant accounts is a real support and sales question when someone asks for an inactive customer list. Tip: run the inner query on its own first to confirm it returns what you expect before embedding it in the outer query.`
  }),
  ex({
    id: 'ex-window-09',
    level: 'advanced',
    topic: 'window',
    title: 'Top two customers per country',
    promptMd: `Compute revenue per customer (lines on **non-Cancelled** orders, Qty * UnitPrice). For each **Country** return the customers ranked **1 or 2** by revenue using **DENSE_RANK** (highest revenue is rank 1; tied revenues share a rank).

Return **Country, CustomerID, Revenue, RankNo**. Order does not matter.`,
    hint: 'Aggregate in one CTE, rank in a second, filter in the final select.',
    solution: same(`WITH rev AS (SELECT c.Country, c.CustomerID, SUM(ol.Qty * ol.UnitPrice) AS Revenue FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' GROUP BY c.Country, c.CustomerID), rk AS (SELECT Country, CustomerID, Revenue, DENSE_RANK() OVER (PARTITION BY Country ORDER BY Revenue DESC) AS RankNo FROM rev) SELECT Country, CustomerID, Revenue, RankNo FROM rk WHERE RankNo <= 2`),
    orderMatters: false,
    explainMd: `Chaining CTEs separates each step: aggregate, rank, filter. Window functions cannot be used in WHERE, so the ranking CTE exists purely to let the outer query filter. DENSE_RANK keeps every tied customer at ranks 1 and 2, so a country can return more than two rows. Name the alias RankNo or similar; RANK is a function name. Tip: window functions are evaluated after WHERE, GROUP BY and HAVING, so wrap the query in a CTE to filter on their output.`
  }),
  ex({
    id: 'ex-dates-04',
    level: 'advanced',
    topic: 'dates',
    title: 'Overdue on 30-day terms',
    promptMd: `Invoices are due **30 days after IssuedDate**. As of **2026-12-01**, list unpaid invoices (PaidDate IS NULL) whose due date is **before 2026-12-01**.

Return **InvoiceID, DueDate, DaysOverdue**, where DaysOverdue is the number of days from DueDate to 2026-12-01. Order does not matter.`,
    hint: 'T-SQL: DATEADD(day, 30, IssuedDate). PostgreSQL: IssuedDate + 30.',
    solution: {
      pglite: `SELECT InvoiceID, IssuedDate + 30 AS DueDate, CAST('2026-12-01' AS DATE) - (IssuedDate + 30) AS DaysOverdue FROM Invoices WHERE PaidDate IS NULL AND IssuedDate + 30 < CAST('2026-12-01' AS DATE)`,
      mssql: `SELECT InvoiceID, DATEADD(day, 30, IssuedDate) AS DueDate, DATEDIFF(day, DATEADD(day, 30, IssuedDate), CAST('2026-12-01' AS DATE)) AS DaysOverdue FROM Invoices WHERE PaidDate IS NULL AND DATEADD(day, 30, IssuedDate) < CAST('2026-12-01' AS DATE)`
    },
    orderMatters: false,
    explainMd: `Date arithmetic differs most between engines: T-SQL uses DATEADD and DATEDIFF with a datepart, PostgreSQL lets you add an integer to a DATE and subtract two dates. Build the due date once and reuse the logic in the filter. An invoice due exactly on 2026-12-01 is not yet overdue, hence the strict less-than. Tip: always state the reference date and whether boundaries are inclusive; most date bugs are off-by-one errors at the edges.`
  }),

  // ============================ EXPERT (10) ============================
  ex({
    id: 'ex-cte-04',
    level: 'expert',
    topic: 'cte',
    title: 'Invoice versus order reconciliation',
    promptMd: `Reconcile billing against order lines. For every order that has **at least one invoice**:

- LinesTotal = sum of Qty * UnitPrice over its lines (0 if it has no lines)
- InvoicedTotal = sum of Amount over all its invoices
- Difference = InvoicedTotal - LinesTotal

Return only orders where **Difference is not zero**: **OrderID, LinesTotal, InvoicedTotal, Difference**. Order does not matter.`,
    hint: 'Two CTEs (lines, invoices); LEFT JOIN from invoices to lines and COALESCE the missing total to 0.',
    solution: same(`WITH lt AS (SELECT OrderID, SUM(Qty * UnitPrice) AS LinesTotal FROM OrderLines GROUP BY OrderID), it AS (SELECT OrderID, SUM(Amount) AS InvoicedTotal FROM Invoices GROUP BY OrderID) SELECT it.OrderID, COALESCE(lt.LinesTotal, 0) AS LinesTotal, it.InvoicedTotal, it.InvoicedTotal - COALESCE(lt.LinesTotal, 0) AS Difference FROM it LEFT JOIN lt ON lt.OrderID = it.OrderID WHERE it.InvoicedTotal <> COALESCE(lt.LinesTotal, 0)`),
    orderMatters: false,
    explainMd: `Aggregate each side to one row per order before joining, otherwise the one-to-many join duplicates amounts. Start from the invoiced side with a LEFT JOIN so an invoiced order with no lines still shows up (as a difference equal to the full invoice). COALESCE turns the missing lines total into 0 so arithmetic and comparison do not collapse to NULL. Identical in T-SQL and PostgreSQL.`
  }),
  ex({
    id: 'ex-aggregation-07',
    level: 'expert',
    topic: 'aggregation',
    title: 'Revenue share by country',
    promptMd: `Compute revenue per customer **Country** from lines on **non-Cancelled** orders (Qty * UnitPrice), and each country's **percentage of total revenue**, rounded to 2 decimals.

Return **Country, Revenue, PctOfTotal**. Order does not matter.`,
    hint: 'SUM(Revenue) OVER () on the aggregated rows gives the grand total.',
    solution: same(`WITH rev AS (SELECT c.Country, CAST(SUM(ol.Qty * ol.UnitPrice) AS DECIMAL(18,2)) AS Revenue FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' GROUP BY c.Country) SELECT Country, Revenue, ROUND(100.0 * Revenue / SUM(Revenue) OVER (), 2) AS PctOfTotal FROM rev`),
    orderMatters: false,
    explainMd: `A window aggregate with an empty OVER () spans the entire result set, so every row can see the grand total. The window runs after GROUP BY, so it sums the already aggregated country revenue. Percentages rounded individually may not add to exactly 100; that is expected. Use 100.0, not 100, to avoid integer division. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-window-10',
    level: 'expert',
    topic: 'window',
    title: 'Month-over-month revenue change',
    promptMd: `Compute monthly revenue for **2026** (lines on **non-Cancelled** orders, Qty * UnitPrice; only months that have revenue). Compare each month with the **previous month present in the result**.

Return **MonthNo, Revenue, PrevRevenue, ChangePct** where ChangePct = ROUND(100 * (Revenue - PrevRevenue) / PrevRevenue, 2). The first month has NULL PrevRevenue and NULL ChangePct. Sort by MonthNo ascending.`,
    hint: 'LAG(Revenue) OVER (ORDER BY MonthNo) in a second CTE; use NULLIF to protect the division.',
    solution: {
      pglite: `WITH m AS (SELECT CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT) AS MonthNo, CAST(SUM(ol.Qty * ol.UnitPrice) AS DECIMAL(18,2)) AS Revenue FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT)), x AS (SELECT MonthNo, Revenue, LAG(Revenue) OVER (ORDER BY MonthNo) AS PrevRevenue FROM m) SELECT MonthNo, Revenue, PrevRevenue, ROUND(100.0 * (Revenue - PrevRevenue) / NULLIF(PrevRevenue, 0), 2) AS ChangePct FROM x ORDER BY MonthNo`,
      mssql: `WITH m AS (SELECT MONTH(o.OrderDate) AS MonthNo, CAST(SUM(ol.Qty * ol.UnitPrice) AS DECIMAL(18,2)) AS Revenue FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY MONTH(o.OrderDate)), x AS (SELECT MonthNo, Revenue, LAG(Revenue) OVER (ORDER BY MonthNo) AS PrevRevenue FROM m) SELECT MonthNo, Revenue, PrevRevenue, ROUND(100.0 * (Revenue - PrevRevenue) / NULLIF(PrevRevenue, 0), 2) AS ChangePct FROM x ORDER BY MonthNo`
    },
    orderMatters: true,
    explainMd: `Three steps: aggregate to months, add LAG to see last month's figure on the same row, then calculate the change. The LAG lives in its own CTE because you cannot nest a window inside another expression's alias. NULLIF(PrevRevenue, 0) turns a zero divisor into NULL instead of a divide-by-zero error (T-SQL raises error 8134). LAG exists in SQL Server 2012 and later.`
  }),
  ex({
    id: 'ex-subquery-07',
    level: 'expert',
    topic: 'subquery',
    title: 'Customers whose every live order is invoiced',
    promptMd: `Find customers that have **at least one non-Cancelled order** and for whom **every non-Cancelled order has at least one invoice**.

Return **CustomerID, Name**. Order does not matter.`,
    hint: 'Double negation: there must not exist a live order that has no invoice.',
    solution: same(`SELECT c.CustomerID, c.Name FROM Customers c WHERE EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID AND o.Status <> 'Cancelled') AND NOT EXISTS (SELECT 1 FROM Orders o2 WHERE o2.CustomerID = c.CustomerID AND o2.Status <> 'Cancelled' AND NOT EXISTS (SELECT 1 FROM Invoices i WHERE i.OrderID = o2.OrderID))`),
    orderMatters: false,
    explainMd: `SQL has no FOR ALL, so "every" becomes "there does not exist one that fails" (relational division by double NOT EXISTS). The first EXISTS removes customers with no live orders, who would otherwise pass vacuously. Count-based alternative: compare COUNT of live orders with COUNT of live orders that have an invoice per customer. Both engines handle the nested correlated subqueries fine.`
  }),
  ex({
    id: 'ex-subquery-08',
    level: 'expert',
    topic: 'subquery',
    title: 'Customers who bought from every category',
    promptMd: `Find customers whose order lines (on any order) cover **every product Category** that exists in Products.

Return **CustomerID**. Order does not matter. The result may be small or empty.`,
    hint: 'Compare the number of distinct categories a customer bought with the number of distinct categories overall.',
    solution: same(`SELECT o.CustomerID FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID JOIN Products p ON p.ProductID = ol.ProductID GROUP BY o.CustomerID HAVING COUNT(DISTINCT p.Category) = (SELECT COUNT(DISTINCT Category) FROM Products)`),
    orderMatters: false,
    explainMd: `Relational division by counting: group per customer, count distinct categories bought, and require that to equal the total number of categories. It only works because the join cannot invent categories that are not in Products. Compared with the double NOT EXISTS form it is shorter, but breaks if Category can be NULL (NULLs are ignored by COUNT DISTINCT on both sides, which usually still works but deserves a check).`
  }),
  ex({
    id: 'ex-window-11',
    level: 'expert',
    topic: 'window',
    title: 'Median invoice amount',
    promptMd: `Calculate the **median invoice Amount** across all invoices, rounded to 2 decimals. For an even number of invoices use the average of the two middle values.

Return a single column **MedianAmount**.`,
    hint: 'Number the amounts with ROW_NUMBER, count them, and average the middle one or two rows.',
    solution: same(`WITH r AS (SELECT Amount, ROW_NUMBER() OVER (ORDER BY Amount) AS rn, COUNT(*) OVER () AS cnt FROM Invoices) SELECT ROUND(AVG(CAST(Amount AS DECIMAL(12,2))), 2) AS MedianAmount FROM r WHERE rn IN ((cnt + 1) / 2, (cnt + 2) / 2)`),
    orderMatters: false,
    explainMd: `With integer division, (cnt+1)/2 and (cnt+2)/2 are the same row for an odd count and the two middle rows for an even count, so AVG over those rows is the median in both cases. PostgreSQL has PERCENTILE_CONT(0.5) WITHIN GROUP, but in T-SQL PERCENTILE_CONT is only a window function (it needs OVER), which is why this portable approach is useful. Ties in Amount do not matter.`
  }),
  ex({
    id: 'ex-window-12',
    level: 'expert',
    topic: 'window',
    title: 'Streaks of consecutive order days',
    promptMd: `Looking at the **distinct dates on which at least one order was placed**, find runs ("islands") of **consecutive calendar days**.

Return **StartDate, EndDate, OrderDays** (first date, last date, and the number of distinct dates in the run), sorted by StartDate ascending.`,
    hint: 'Subtract ROW_NUMBER days from each date; consecutive dates then share the same value.',
    solution: {
      pglite: `WITH d AS (SELECT DISTINCT OrderDate FROM Orders), g AS (SELECT OrderDate, OrderDate - CAST(ROW_NUMBER() OVER (ORDER BY OrderDate) AS INT) AS Grp FROM d) SELECT MIN(OrderDate) AS StartDate, MAX(OrderDate) AS EndDate, COUNT(*) AS OrderDays FROM g GROUP BY Grp ORDER BY MIN(OrderDate)`,
      mssql: `WITH d AS (SELECT DISTINCT OrderDate FROM Orders), g AS (SELECT OrderDate, DATEADD(day, -CAST(ROW_NUMBER() OVER (ORDER BY OrderDate) AS INT), OrderDate) AS Grp FROM d) SELECT MIN(OrderDate) AS StartDate, MAX(OrderDate) AS EndDate, COUNT(*) AS OrderDays FROM g GROUP BY Grp ORDER BY MIN(OrderDate)`
    },
    orderMatters: true,
    explainMd: `The classic gaps-and-islands trick: within a run of consecutive dates both the date and the row number increase by one, so date minus row_number is constant, and that constant becomes the group key. De-duplicate the dates first or two orders on one day break the sequence. The T-SQL form uses DATEADD(day, -n, date); PostgreSQL can subtract an integer from a DATE. The same idea finds gaps by looking for jumps.`
  }),
  ex({
    id: 'ex-aggregation-08',
    level: 'expert',
    topic: 'aggregation',
    title: 'Order status pivot by country',
    promptMd: `Build a pivot: for each customer **Country**, count orders by Status in separate columns.

Return **Country, OpenOrders, ShippedOrders, InvoicedOrders, CancelledOrders** (in that order). Order does not matter.`,
    hint: 'One SUM(CASE WHEN Status = ... THEN 1 ELSE 0 END) per column.',
    solution: same(`SELECT c.Country, SUM(CASE WHEN o.Status = 'Open' THEN 1 ELSE 0 END) AS OpenOrders, SUM(CASE WHEN o.Status = 'Shipped' THEN 1 ELSE 0 END) AS ShippedOrders, SUM(CASE WHEN o.Status = 'Invoiced' THEN 1 ELSE 0 END) AS InvoicedOrders, SUM(CASE WHEN o.Status = 'Cancelled' THEN 1 ELSE 0 END) AS CancelledOrders FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID GROUP BY c.Country`),
    orderMatters: false,
    explainMd: `Conditional aggregation is the portable pivot: it works on every engine and version, unlike T-SQL PIVOT or PostgreSQL crosstab, which each need extra syntax or an extension. The column list is hard-coded, so a new status needs a new column. Avoid aliasing a column as Open; OPEN is a reserved word in T-SQL and would need brackets. Tip: sanity-check grouped results by summing the groups and comparing with a single ungrouped total over the same rows.`
  }),
  ex({
    id: 'ex-cte-05',
    level: 'expert',
    topic: 'cte',
    title: 'Ageing buckets for unpaid invoices',
    promptMd: `As of **2026-12-01**, bucket unpaid invoices (PaidDate IS NULL) by days since IssuedDate:

- **0-30** (30 days or fewer)
- **31-60**
- **61-90**
- **90+** (more than 90 days)

Return **Bucket, InvoiceCount, TotalAmount**, one row per bucket that has invoices. Order does not matter.`,
    hint: 'Compute age in a CTE, assign the bucket with CASE, then group by the bucket.',
    solution: {
      pglite: `WITH a AS (SELECT Amount, CAST('2026-12-01' AS DATE) - IssuedDate AS Age FROM Invoices WHERE PaidDate IS NULL), b AS (SELECT Amount, CASE WHEN Age <= 30 THEN '0-30' WHEN Age <= 60 THEN '31-60' WHEN Age <= 90 THEN '61-90' ELSE '90+' END AS Bucket FROM a) SELECT Bucket, COUNT(*) AS InvoiceCount, SUM(Amount) AS TotalAmount FROM b GROUP BY Bucket`,
      mssql: `WITH a AS (SELECT Amount, DATEDIFF(day, IssuedDate, CAST('2026-12-01' AS DATE)) AS Age FROM Invoices WHERE PaidDate IS NULL), b AS (SELECT Amount, CASE WHEN Age <= 30 THEN '0-30' WHEN Age <= 60 THEN '31-60' WHEN Age <= 90 THEN '61-90' ELSE '90+' END AS Bucket FROM a) SELECT Bucket, COUNT(*) AS InvoiceCount, SUM(Amount) AS TotalAmount FROM b GROUP BY Bucket`
    },
    orderMatters: false,
    explainMd: `A CTE for age, a CTE that labels the bucket, and a plain GROUP BY: each step is trivial to debug. You cannot GROUP BY a CASE alias in T-SQL, which is why the bucket is computed in a CTE first. Add an ORDER BY with an explicit CASE if you need the buckets in business order, because alphabetical order puts 31-60 after 0-30 but 90+ in a surprising place.`
  }),
  ex({
    id: 'ex-cte-06',
    level: 'expert',
    topic: 'cte',
    title: 'Customers covering 80% of revenue',
    promptMd: `Compute revenue per customer (lines on **non-Cancelled** orders, Qty * UnitPrice). Sort customers by revenue descending (ties by lower CustomerID) and compute the cumulative revenue. Return the customers needed to reach **80% of total revenue**: every customer whose cumulative revenue **before** adding their own revenue is **less than 80%** of the total.

Return **CustomerID, Revenue, CumPct** where CumPct = ROUND(100 * cumulative revenue including this customer / total revenue, 2). Sort by Revenue descending, then CustomerID ascending.`,
    hint: 'Running SUM with a ROWS frame, plus SUM(...) OVER () for the total; filter on cumulative minus own revenue.',
    solution: same(`WITH rev AS (SELECT o.CustomerID, CAST(SUM(ol.Qty * ol.UnitPrice) AS DECIMAL(18,2)) AS Revenue FROM Orders o JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' GROUP BY o.CustomerID), cum AS (SELECT CustomerID, Revenue, SUM(Revenue) OVER (ORDER BY Revenue DESC, CustomerID ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS CumRevenue, SUM(Revenue) OVER () AS TotalRevenue FROM rev) SELECT CustomerID, Revenue, ROUND(100.0 * CumRevenue / TotalRevenue, 2) AS CumPct FROM cum WHERE (CumRevenue - Revenue) < 0.8 * TotalRevenue ORDER BY Revenue DESC, CustomerID`),
    orderMatters: true,
    explainMd: `A Pareto analysis. A running sum gives the cumulative figure and an empty OVER () gives the grand total; both are computed in one pass. Filtering on cumulative minus own revenue includes the customer that crosses the 80% line, which is the usual definition. Filtering on cumulative <= 80% would drop that customer. The explicit ROWS frame avoids RANGE tie behaviour and is faster in T-SQL.`
  }),
]
