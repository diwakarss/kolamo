import type { Exercise } from '../../shared/ipc'

// Realistic 2nd-line ERP support tickets. "Today" is always the literal date 2026-12-01.
// No seed ids are hard-coded; every ticket is phrased generally and sorted on numeric/date keys with tie-breakers.

const sc = (e: Omit<Exercise, 'kind' | 'topic'>): Exercise => ({ kind: 'scenario', topic: 'support', ...e })
const same = (sql: string): { pglite: string; mssql: string } => ({ pglite: sql, mssql: sql })

export const SCENARIOS: Exercise[] = [
  sc({
    id: 'sc-sync-01',
    level: 'intermediate',
    title: 'Orders stuck in integration',
    promptMd: `**Ticket:** The warehouse system says it never received a batch of orders. Integration monitoring shows orders that are not marked Synced.

List every order with **SyncStatus Failed or Pending** whose **OrderDate is before 2026-11-24** (more than 7 days before 2026-12-01), with the customer name.

Return **OrderID, Name, OrderDate, SyncStatus**, sorted by OrderDate ascending then OrderID ascending.`,
    hint: 'Join to Customers and filter on SyncStatus plus a plain date comparison.',
    solution: same(`SELECT o.OrderID, c.Name, o.OrderDate, o.SyncStatus FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID WHERE o.SyncStatus IN ('Failed', 'Pending') AND o.OrderDate < '2026-11-24' ORDER BY o.OrderDate, o.OrderID`),
    orderMatters: true,
    explainMd: `**Finding:** these orders never reached the downstream system, so nothing will be picked, shipped or invoiced for them. Failed means the integration tried and got an error; Pending older than a week means it is stuck in the queue and nobody noticed.

**To the customer:** "Your order has been received and is safely stored in our ERP, but the hand-off to our warehouse failed. We are re-sending it and will confirm the new dispatch date."

**Escalate:** the integration/middleware team with the order ids and the error text from the sync log, and flag the delay to the account manager. Do not reset the status by hand without first checking for a duplicate in the target system.`
  }),
  sc({
    id: 'sc-sync-02',
    level: 'intermediate',
    title: 'Where is the sync backlog?',
    promptMd: `**Ticket:** The service desk lead wants a quick view of how bad the sync problem is: which order statuses are affected, and by which sync state.

For all orders where **SyncStatus is not Synced**, count orders per SyncStatus and order Status.

Return **SyncStatus, Status, OrderCount**. Order does not matter.`,
    hint: 'GROUP BY two columns and filter out Synced rows first.',
    solution: same(`SELECT SyncStatus, Status, COUNT(*) AS OrderCount FROM Orders WHERE SyncStatus <> 'Synced' GROUP BY SyncStatus, Status`),
    orderMatters: false,
    explainMd: `**Finding:** the breakdown separates harmless cases (for example Cancelled orders that never synced, which can simply be ignored) from serious ones (Open, Shipped or Invoiced orders that the other system does not know about).

**To the customer / stakeholder:** "Of the orders that have not synced, X are live and need action, the rest are cancelled and need none."

**Escalate:** any live order with a Failed state goes to the integration team; Shipped or Invoiced orders with a sync failure go to finance as well because the downstream system may be missing revenue.`
  }),
  sc({
    id: 'sc-invoice-01',
    level: 'intermediate',
    title: 'Shipped but never invoiced',
    promptMd: `**Ticket:** A customer says their goods arrived weeks ago but they have not received an invoice. Finance suspects there are more like it.

List orders with Status **Shipped** that have **no invoice**, with the customer name and the value of the order from its lines (0 if it has no lines).

Return **OrderID, Name, OrderDate, OrderTotal**, sorted by OrderID ascending.`,
    hint: 'LEFT JOIN the lines and COALESCE the sum; NOT EXISTS for the missing invoice.',
    solution: same(`SELECT o.OrderID, c.Name, o.OrderDate, COALESCE(SUM(ol.Qty * ol.UnitPrice), 0) AS OrderTotal FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID LEFT JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status = 'Shipped' AND NOT EXISTS (SELECT 1 FROM Invoices i WHERE i.OrderID = o.OrderID) GROUP BY o.OrderID, c.Name, o.OrderDate ORDER BY o.OrderID`),
    orderMatters: true,
    explainMd: `**Finding:** the goods left the warehouse but the billing step never created an invoice, so revenue is unbilled and the customer cannot pay.

**To the customer:** "You are right, the delivery was not invoiced. We will issue the invoice now; payment terms will run from the new invoice date, so you are not penalised for our delay."

**Escalate:** finance or billing to raise the invoice, and the billing owner to find out why the invoicing run skipped it (status transition, sync issue, or a manual hold). The order totals show how much revenue is at risk.`
  }),
  sc({
    id: 'sc-invoice-02',
    level: 'advanced',
    title: 'Invoice does not match the order',
    promptMd: `**Ticket:** A customer disputes an invoice: "The amount is not what we ordered." Finance asks for every invoice where **Amount differs from the sum of its order lines** (Qty * UnitPrice; treat an order with no lines as 0).

Return **InvoiceID, OrderID, Name, Amount, LinesTotal, Difference** where Difference = Amount - LinesTotal and Name is the customer name. Sort by InvoiceID ascending.`,
    hint: 'Aggregate lines in a CTE, LEFT JOIN from Invoices so orders without lines are kept.',
    solution: same(`WITH lt AS (SELECT OrderID, SUM(Qty * UnitPrice) AS LinesTotal FROM OrderLines GROUP BY OrderID) SELECT i.InvoiceID, i.OrderID, c.Name, i.Amount, COALESCE(lt.LinesTotal, 0) AS LinesTotal, i.Amount - COALESCE(lt.LinesTotal, 0) AS Difference FROM Invoices i JOIN Orders o ON o.OrderID = i.OrderID JOIN Customers c ON c.CustomerID = o.CustomerID LEFT JOIN lt ON lt.OrderID = i.OrderID WHERE i.Amount <> COALESCE(lt.LinesTotal, 0) ORDER BY i.InvoiceID`),
    orderMatters: true,
    explainMd: `**Finding:** the invoice header amount no longer equals the lines. Typical causes: a line edited after invoicing, a price override, or a manual invoice amount. The sign of Difference tells you whether the customer was over- or under-charged.

**To the customer:** "We compared the invoice with the order lines and found a difference of X. We will issue a credit note or corrected invoice."

**Escalate:** finance for the credit or rebill, and the ERP team if the cause looks like a bug (lines changed on an already invoiced order should be blocked).`
  }),
  sc({
    id: 'sc-invoice-03',
    level: 'intermediate',
    title: 'Paid before it was issued',
    promptMd: `**Ticket:** The accounts-receivable report shows negative payment times. Find invoices where **PaidDate is earlier than IssuedDate**.

Return **InvoiceID, OrderID, IssuedDate, PaidDate**, sorted by InvoiceID ascending.`,
    hint: 'Compare the two date columns directly; unpaid invoices have a NULL PaidDate and drop out.',
    solution: same(`SELECT InvoiceID, OrderID, IssuedDate, PaidDate FROM Invoices WHERE PaidDate < IssuedDate ORDER BY InvoiceID`),
    orderMatters: true,
    explainMd: `**Finding:** a payment cannot precede its invoice, so one date is wrong. Either the invoice was re-issued with a new date after payment (for example a corrected invoice), or a user typed the wrong date, or a prepayment was matched to the invoice later.

**To the customer:** usually no customer message is needed; if their statement looks odd, explain it is a dating correction and the balance is unaffected.

**Escalate:** finance to confirm which date is right and correct it. If it comes from a re-issue process, raise it with the ERP team because it skews payment-time reporting.`
  }),
  sc({
    id: 'sc-customer-01',
    level: 'advanced',
    title: 'Duplicate customer accounts',
    promptMd: `**Ticket:** Two sales reps both created the same customer and now orders and credit are split across accounts. Find customers that appear more than once with the same **Name and Country**.

Return **Name, Country, DuplicateCount, CustomerIDs** where CustomerIDs is the CustomerID values in ascending order joined by a comma with no spaces (for example 3,17). Order does not matter.`,
    hint: 'GROUP BY Name, Country HAVING COUNT(*) > 1, plus STRING_AGG with an ordering.',
    solution: {
      pglite: `SELECT Name, Country, COUNT(*) AS DuplicateCount, STRING_AGG(CAST(CustomerID AS VARCHAR(10)), ',' ORDER BY CustomerID) AS CustomerIDs FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1`,
      mssql: `SELECT Name, Country, COUNT(*) AS DuplicateCount, STRING_AGG(CAST(CustomerID AS VARCHAR(10)), ',') WITHIN GROUP (ORDER BY CustomerID) AS CustomerIDs FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1`
    },
    orderMatters: false,
    explainMd: `**Finding:** the same legal customer exists under more than one id, so credit limits, open invoices and order history are fragmented, and the credit exposure of the real customer is understated.

**To the customer:** "We found two accounts for your company and will merge them. Your order history and invoices remain unchanged."

**Escalate:** master-data owner to merge (never delete) so that orders and invoices are re-pointed to the surviving id first. Check combined credit exposure before approving new orders. T-SQL: STRING_AGG needs SQL Server 2017+ and WITHIN GROUP for ordering.`
  }),
  sc({
    id: 'sc-customer-02',
    level: 'intermediate',
    title: 'Customers with no orders',
    promptMd: `**Ticket:** Sales is cleaning up the customer master and asks for accounts that have **never placed an order**.

Return **CustomerID, Name, Country, CreatedAt**, sorted by CustomerID ascending.`,
    hint: 'Anti-join: NOT EXISTS against Orders.',
    solution: same(`SELECT c.CustomerID, c.Name, c.Country, c.CreatedAt FROM Customers c WHERE NOT EXISTS (SELECT 1 FROM Orders o WHERE o.CustomerID = c.CustomerID) ORDER BY c.CustomerID`),
    orderMatters: true,
    explainMd: `**Finding:** these accounts have no sales history. They may be prospects, test accounts, or the losing half of a duplicate pair, so check for duplicates before archiving anything.

**To the requester:** "These N accounts have never ordered; M of them look like duplicates of active accounts."

**Escalate:** nothing urgent; hand the list to the master-data owner. Never delete customers in the ERP on the basis of a query alone, because credit, contacts or quotes may reference them. Mark them inactive instead.`
  }),
  sc({
    id: 'sc-customer-03',
    level: 'intermediate',
    title: 'Chasing payment without an email address',
    promptMd: `**Ticket:** The dunning email run skips customers with no email address. Which of them actually owe us money?

List customers whose **Email is NULL** and who have **unpaid invoices** (PaidDate IS NULL). Return the sum of their unpaid invoices.

Return **CustomerID, Name, UnpaidTotal**, sorted by CustomerID ascending.`,
    hint: 'Customers to Orders to Invoices; filter on Email IS NULL and PaidDate IS NULL.',
    solution: same(`SELECT c.CustomerID, c.Name, SUM(i.Amount) AS UnpaidTotal FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN Invoices i ON i.OrderID = o.OrderID WHERE c.Email IS NULL AND i.PaidDate IS NULL GROUP BY c.CustomerID, c.Name ORDER BY c.CustomerID`),
    orderMatters: true,
    explainMd: `**Finding:** these debtors are invisible to automated reminders, so their invoices age silently.

**To the customer:** you cannot email them, so credit control should phone or post a statement, and ask for a billing contact address so it is recorded for next time.

**Escalate:** credit control with the list and amounts. Raise a data-quality ticket for mandatory email on customer creation. Note that an empty string would not be caught by IS NULL; worth a second check in real data.`
  }),
  sc({
    id: 'sc-order-01',
    level: 'intermediate',
    title: 'Orders with no lines',
    promptMd: `**Ticket:** A customer service agent opened an order and there is nothing on it: no products, no value. List all **orders that have no order lines**, with the customer name.

Return **OrderID, Name, Status, OrderDate**, sorted by OrderID ascending.`,
    hint: 'LEFT JOIN OrderLines and keep the unmatched rows.',
    solution: same(`SELECT o.OrderID, c.Name, o.Status, o.OrderDate FROM Orders o JOIN Customers c ON c.CustomerID = o.CustomerID LEFT JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE ol.OrderLineID IS NULL ORDER BY o.OrderID`),
    orderMatters: true,
    explainMd: `**Finding:** an order header with no lines is an empty shell, most often an abandoned entry, a failed copy-order function or lines deleted afterwards. Check its Status: an empty order marked Shipped or Invoiced is a real problem.

**To the customer:** "The order was created but no items were added. Please confirm what you want and we will recreate it."

**Escalate:** if the status is beyond Open, send to the ERP application team with the order id and audit log, because a shipped order should never be empty. Otherwise cancel it.`
  }),
  sc({
    id: 'sc-order-02',
    level: 'advanced',
    title: 'Line price differs from list price',
    promptMd: `**Ticket:** A customer was charged a price that does not match the price list. Find order lines whose **UnitPrice differs from the product's list UnitPrice**.

Return **OrderLineID, OrderID, SKU, LinePrice, ListPrice, PriceDiff** where PriceDiff = LinePrice - ListPrice. Sort by OrderLineID ascending.`,
    hint: 'Join OrderLines to Products and compare the two UnitPrice columns.',
    solution: same(`SELECT ol.OrderLineID, ol.OrderID, p.SKU, ol.UnitPrice AS LinePrice, p.UnitPrice AS ListPrice, ol.UnitPrice - p.UnitPrice AS PriceDiff FROM OrderLines ol JOIN Products p ON p.ProductID = ol.ProductID WHERE ol.UnitPrice <> p.UnitPrice ORDER BY ol.OrderLineID`),
    orderMatters: true,
    explainMd: `**Finding:** the line price was overridden or the price list changed after the order was entered. The sign of PriceDiff says whether the customer paid more or less than list.

**To the customer:** "The price on your order differs from the current list price by X. If it was agreed with your account manager it stands; if not we will correct it."

**Escalate:** sales to confirm whether a special price was agreed. If not, finance for a credit note, and the ERP team to check if the price override is controlled by permissions.`
  }),
  sc({
    id: 'sc-product-01',
    level: 'intermediate',
    title: 'Products that never sold',
    promptMd: `**Ticket:** The product manager wants to retire dead stock lines. List products that **never appear on any order line**.

Return **ProductID, SKU, Name, Discontinued**, sorted by ProductID ascending.`,
    hint: 'NOT EXISTS against OrderLines.',
    solution: same(`SELECT p.ProductID, p.SKU, p.Name, p.Discontinued FROM Products p WHERE NOT EXISTS (SELECT 1 FROM OrderLines ol WHERE ol.ProductID = p.ProductID) ORDER BY p.ProductID`),
    orderMatters: true,
    explainMd: `**Finding:** these products have never been sold in the data we hold. That does not prove they are useless: they may be new, seasonal, or sold through another channel.

**To the requester:** "N products have no sales; K of them are already discontinued, the rest are candidates for review."

**Escalate:** nothing urgent. Before deactivating anything, check inventory rows, open quotes and bills of materials that may reference the product, since ERP products used as components never appear on sales lines.`
  }),
  sc({
    id: 'sc-stock-01',
    level: 'intermediate',
    title: 'Stock below reorder level',
    promptMd: `**Ticket:** Purchasing asks for a replenishment list. Find inventory rows where **QtyOnHand is below ReorderLevel**.

Return **WarehouseID, ProductID, QtyOnHand, ReorderLevel, Shortfall** where Shortfall = ReorderLevel - QtyOnHand. Sort by Shortfall descending, then WarehouseID ascending, then ProductID ascending.`,
    hint: 'No joins are needed; sort by the computed expression with tie-breakers.',
    solution: same(`SELECT inv.WarehouseID, inv.ProductID, inv.QtyOnHand, inv.ReorderLevel, inv.ReorderLevel - inv.QtyOnHand AS Shortfall FROM Inventory inv WHERE inv.QtyOnHand < inv.ReorderLevel ORDER BY inv.ReorderLevel - inv.QtyOnHand DESC, inv.WarehouseID, inv.ProductID`),
    orderMatters: true,
    explainMd: `**Finding:** these warehouse and product pairs will run out before the next replenishment unless a purchase order is raised. The largest shortfall is the most urgent.

**To the customer:** if a customer asked about availability: "The item is low in that warehouse; we can ship from another warehouse or give a restock date."

**Escalate:** purchasing with the list. If stock is low but the reorder level looks wrong, send to the item planner; a mis-set reorder level is a configuration problem, not a supply problem.`
  }),
  sc({
    id: 'sc-report-01',
    level: 'advanced',
    title: 'Revenue by country and month',
    promptMd: `**Ticket:** Management wants 2026 revenue by customer country and month. Use order lines (Qty * UnitPrice) on orders whose Status is **not Cancelled**, with OrderDate in 2026.

Return **Country, MonthNo, Revenue** (MonthNo is an integer 1 to 12), sorted by Country ascending then MonthNo ascending.`,
    hint: 'Join four levels down to the lines and group by country and the month of OrderDate.',
    solution: {
      pglite: `SELECT c.Country, CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT) AS MonthNo, SUM(ol.Qty * ol.UnitPrice) AS Revenue FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY c.Country, CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT) ORDER BY c.Country, CAST(EXTRACT(MONTH FROM o.OrderDate) AS INT)`,
      mssql: `SELECT c.Country, MONTH(o.OrderDate) AS MonthNo, SUM(ol.Qty * ol.UnitPrice) AS Revenue FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN OrderLines ol ON ol.OrderID = o.OrderID WHERE o.Status <> 'Cancelled' AND o.OrderDate >= '2026-01-01' AND o.OrderDate < '2027-01-01' GROUP BY c.Country, MONTH(o.OrderDate) ORDER BY c.Country, MONTH(o.OrderDate)`
    },
    orderMatters: true,
    explainMd: `**Finding:** a clean revenue table for the report. State your definition when you hand it over: this is ordered value (from lines, excluding cancelled orders), not invoiced revenue, so it will not equal the finance ledger.

**To the requester:** "Figures are order value excluding cancelled orders; invoiced revenue differs by the orders not yet billed."

**Escalate:** if finance questions the totals, compare with the invoice figures; a gap points to shipped-but-not-invoiced orders or invoice-versus-line mismatches.`
  }),
  sc({
    id: 'sc-report-02',
    level: 'intermediate',
    title: 'Top five customers by invoiced amount',
    promptMd: `**Ticket:** The account director wants the five biggest customers by **total invoiced amount** (sum of Invoices.Amount, paid or unpaid) for a review meeting.

Return **CustomerID, Name, InvoicedTotal**, sorted by InvoicedTotal descending then CustomerID ascending, limited to the top 5 rows.`,
    hint: 'T-SQL: SELECT TOP 5; PostgreSQL: LIMIT 5. Remember a CustomerID tie-breaker.',
    solution: {
      pglite: `SELECT c.CustomerID, c.Name, SUM(i.Amount) AS InvoicedTotal FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN Invoices i ON i.OrderID = o.OrderID GROUP BY c.CustomerID, c.Name ORDER BY SUM(i.Amount) DESC, c.CustomerID LIMIT 5`,
      mssql: `SELECT TOP 5 c.CustomerID, c.Name, SUM(i.Amount) AS InvoicedTotal FROM Customers c JOIN Orders o ON o.CustomerID = c.CustomerID JOIN Invoices i ON i.OrderID = o.OrderID GROUP BY c.CustomerID, c.Name ORDER BY SUM(i.Amount) DESC, c.CustomerID`
    },
    orderMatters: true,
    explainMd: `**Finding:** the ranking by invoiced value. If a duplicate customer exists, the true ranking may differ because a duplicated customer is split over two ids and each half scores lower.

**To the requester:** "Ranking is by invoiced amount and counts each customer id separately."

**Escalate:** nothing, but mention the duplicate-account caveat to the account director so the numbers are not over-trusted. Always state whether the figures include unpaid invoices.`
  }),
  sc({
    id: 'sc-credit-01',
    level: 'expert',
    title: 'Credit exposure versus credit limit',
    promptMd: `**Ticket:** Credit control wants every customer that currently has **unpaid invoices** (PaidDate IS NULL), the total they owe, and a flag showing whether this **exceeds their CreditLimit**.

Return **CustomerID, Name, CreditLimit, UnpaidTotal, OverLimit** where OverLimit is the text **Yes** when UnpaidTotal > CreditLimit, otherwise **No**. Sort by UnpaidTotal descending, then CustomerID ascending.`,
    hint: 'Sum unpaid invoices per customer in a CTE, then join to Customers and apply a CASE.',
    solution: same(`WITH u AS (SELECT o.CustomerID, SUM(i.Amount) AS UnpaidTotal FROM Orders o JOIN Invoices i ON i.OrderID = o.OrderID WHERE i.PaidDate IS NULL GROUP BY o.CustomerID) SELECT c.CustomerID, c.Name, c.CreditLimit, u.UnpaidTotal, CASE WHEN u.UnpaidTotal > c.CreditLimit THEN 'Yes' ELSE 'No' END AS OverLimit FROM Customers c JOIN u ON u.CustomerID = c.CustomerID ORDER BY u.UnpaidTotal DESC, c.CustomerID`),
    orderMatters: true,
    explainMd: `**Finding:** the customers marked Yes owe more than their approved limit, so new orders should be on hold or require approval. This is only the invoiced exposure; open orders not yet invoiced add to the real exposure.

**To the customer:** "Your account is over its credit limit by X because of unpaid invoices. Please settle them so we can release further orders."

**Escalate:** credit control to decide on order holds, and sales if a key account is affected. Check duplicate accounts: the combined exposure of two accounts for one customer may be well over the limit.`
  }),
  sc({
    id: 'sc-ageing-01',
    level: 'expert',
    title: 'Receivables ageing per customer',
    promptMd: `**Ticket:** Finance needs an ageing report as of **2026-12-01** for unpaid invoices (PaidDate IS NULL). For each customer with unpaid invoices, sum the amounts into buckets based on days since IssuedDate: **0-30**, **31-60**, **61-90** and **over 90** days, plus the total.

Return **CustomerID, Days0to30, Days31to60, Days61to90, Over90, TotalUnpaid**, sorted by CustomerID ascending. Buckets with nothing show 0.`,
    hint: 'Conditional aggregation: SUM(CASE WHEN age BETWEEN ... THEN Amount ELSE 0 END).',
    solution: {
      pglite: `WITH a AS (SELECT o.CustomerID, i.Amount, CAST('2026-12-01' AS DATE) - i.IssuedDate AS Age FROM Invoices i JOIN Orders o ON o.OrderID = i.OrderID WHERE i.PaidDate IS NULL) SELECT CustomerID, SUM(CASE WHEN Age <= 30 THEN Amount ELSE 0 END) AS Days0to30, SUM(CASE WHEN Age BETWEEN 31 AND 60 THEN Amount ELSE 0 END) AS Days31to60, SUM(CASE WHEN Age BETWEEN 61 AND 90 THEN Amount ELSE 0 END) AS Days61to90, SUM(CASE WHEN Age > 90 THEN Amount ELSE 0 END) AS Over90, SUM(Amount) AS TotalUnpaid FROM a GROUP BY CustomerID ORDER BY CustomerID`,
      mssql: `WITH a AS (SELECT o.CustomerID, i.Amount, DATEDIFF(day, i.IssuedDate, CAST('2026-12-01' AS DATE)) AS Age FROM Invoices i JOIN Orders o ON o.OrderID = i.OrderID WHERE i.PaidDate IS NULL) SELECT CustomerID, SUM(CASE WHEN Age <= 30 THEN Amount ELSE 0 END) AS Days0to30, SUM(CASE WHEN Age BETWEEN 31 AND 60 THEN Amount ELSE 0 END) AS Days31to60, SUM(CASE WHEN Age BETWEEN 61 AND 90 THEN Amount ELSE 0 END) AS Days61to90, SUM(CASE WHEN Age > 90 THEN Amount ELSE 0 END) AS Over90, SUM(Amount) AS TotalUnpaid FROM a GROUP BY CustomerID ORDER BY CustomerID`
    },
    orderMatters: true,
    explainMd: `**Finding:** a per-customer ageing matrix. Money in the 61-90 and over-90 columns is the real collection risk; money in 0-30 is normal trade credit. Note the buckets here age from the issue date; some companies age from the due date, so confirm the convention with finance.

**To the customer:** "Our records show X outstanding on invoices older than 90 days. Please send remittance advice or tell us if there is a dispute."

**Escalate:** credit control for the over-90 balances, and sales for any large key accounts. Cross-check disputed invoices against the invoice-versus-lines mismatch list first.`
  }),
]
