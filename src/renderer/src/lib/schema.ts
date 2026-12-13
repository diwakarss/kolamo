// Static description of the practice schema (docs/CONTRACTS.md). Drives the schema
// browser and editor autocomplete; identical on both engines.
export interface ColumnInfo {
  name: string
  type: string
  note?: string
}
export interface TableInfo {
  name: string
  columns: ColumnInfo[]
}

export const PRACTICE_TABLES: TableInfo[] = [
  {
    name: 'Warehouses',
    columns: [
      { name: 'WarehouseID', type: 'INT', note: 'PK' },
      { name: 'Name', type: 'VARCHAR' },
      { name: 'City', type: 'VARCHAR' },
      { name: 'Country', type: 'VARCHAR' }
    ]
  },
  {
    name: 'Customers',
    columns: [
      { name: 'CustomerID', type: 'INT', note: 'PK' },
      { name: 'Name', type: 'VARCHAR' },
      { name: 'Country', type: 'VARCHAR' },
      { name: 'Segment', type: 'VARCHAR', note: 'Wholesale / Retail / Manufacturing' },
      { name: 'CreditLimit', type: 'DECIMAL(12,2)' },
      { name: 'Email', type: 'VARCHAR', note: 'nullable' },
      { name: 'CreatedAt', type: 'DATE' }
    ]
  },
  {
    name: 'Products',
    columns: [
      { name: 'ProductID', type: 'INT', note: 'PK' },
      { name: 'SKU', type: 'VARCHAR', note: 'unique' },
      { name: 'Name', type: 'VARCHAR' },
      { name: 'Category', type: 'VARCHAR' },
      { name: 'UnitPrice', type: 'DECIMAL(12,2)' },
      { name: 'Discontinued', type: 'INT', note: '0/1' }
    ]
  },
  {
    name: 'Inventory',
    columns: [
      { name: 'WarehouseID', type: 'INT', note: 'PK, FK' },
      { name: 'ProductID', type: 'INT', note: 'PK, FK' },
      { name: 'QtyOnHand', type: 'INT' },
      { name: 'ReorderLevel', type: 'INT' }
    ]
  },
  {
    name: 'Orders',
    columns: [
      { name: 'OrderID', type: 'INT', note: 'PK' },
      { name: 'CustomerID', type: 'INT', note: 'FK' },
      { name: 'WarehouseID', type: 'INT', note: 'FK' },
      { name: 'OrderDate', type: 'DATE' },
      { name: 'Status', type: 'VARCHAR', note: 'Open / Shipped / Invoiced / Cancelled' },
      { name: 'SyncStatus', type: 'VARCHAR', note: 'Synced / Pending / Failed' },
      { name: 'SyncedAt', type: 'DATE', note: 'nullable' }
    ]
  },
  {
    name: 'OrderLines',
    columns: [
      { name: 'OrderLineID', type: 'INT', note: 'PK' },
      { name: 'OrderID', type: 'INT', note: 'FK' },
      { name: 'ProductID', type: 'INT', note: 'FK' },
      { name: 'Qty', type: 'INT' },
      { name: 'UnitPrice', type: 'DECIMAL(12,2)' }
    ]
  },
  {
    name: 'Invoices',
    columns: [
      { name: 'InvoiceID', type: 'INT', note: 'PK' },
      { name: 'OrderID', type: 'INT', note: 'FK' },
      { name: 'Amount', type: 'DECIMAL(12,2)' },
      { name: 'IssuedDate', type: 'DATE' },
      { name: 'PaidDate', type: 'DATE', note: 'nullable' }
    ]
  }
]

/** Shape expected by @codemirror/lang-sql `schema` option. */
export const COMPLETION_SCHEMA: Record<string, string[]> = Object.fromEntries(
  PRACTICE_TABLES.map((t) => [t.name, t.columns.map((c) => c.name)])
)
