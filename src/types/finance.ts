export type APStatus = 'UNPAID' | 'PARTIAL' | 'PAID'
export type ARStatus = 'PENDING' | 'PARTIAL' | 'SETTLED'
export type PaymentMethod = 'CASH' | 'TRANSFER' | 'EWALLET' | 'CREDIT'

export interface PaymentRecord {
  id: string
  accounts_payable: string
  amount: number
  payment_date: string
  payment_method: PaymentMethod
  note: string
  cdate: string
}

export interface AccountsPayable {
  id: string
  company: string
  purchase_order: string
  po_number: string
  supplier_name: string | null
  buying_entity_id: string | null; buying_entity_name: string | null
  total_amount: number
  paid_amount: number
  remaining_amount: number
  status: APStatus
  due_date: string | null
  payments: PaymentRecord[]
  cdate: string
  udate: string
}

export interface AccountsReceivable {
  id: string
  company: string
  sales_order: string
  order_number: string
  expected_amount: number
  settled_amount: number
  status: ARStatus
  due_date: string | null
  cdate: string
  udate: string
}

export interface ExpenseCategory {
  id: string
  company: string
  name: string
  description: string
  is_active: boolean
  cdate: string
  udate: string
}

export interface Expense {
  id: string
  company: string
  expense_number: string
  category: string
  category_name: string
  description: string
  amount: number
  expense_date: string
  payment_method: PaymentMethod
  is_recurring: boolean
  note: string
  cdate: string
  udate: string
}

export interface DashboardKPIs {
  total_revenue: `${number}`
  total_expenses: `${number}`
  gross_profit: `${number}`
  net_profit: `${number}`
  outstanding_payables: `${number}`
  outstanding_receivables: `${number}`
  total_orders: number
  monthly_revenue: Array<{ month: string; revenue: `${number}`; expenses: `${number}` }>
}

export interface ExpenseSummary {
  category__name: string
  total_amount: number
  count: number
}

export type FinanceScope = 'company' | `brand:${string}` | `entity:${string}`

interface FinanceScopeOption {
  id: string
  name: string
  is_active: boolean
}

export interface FinanceScopeOptions {
  brands: FinanceScopeOption[]
  entities: (FinanceScopeOption & { brand_id: string })[]
}

export interface FinanceCutoff {
  cutoff_day: number
  cutoff_time: string
}

export interface FinanceOpenings {
  entity: string
  has_openings: boolean
  period: string | null
  accounts: { account: string; amount: `${number}` }[]
  lines: {
    sales_receivable: `${number}` | null
    upcoming_inventory: `${number}` | null
    equipment: `${number}` | null
    loans_given: `${number}` | null
    other_receivable: `${number}` | null
    other_payable: `${number}` | null
    retained_earnings: `${number}` | null
    loans: { who: string; amount: `${number}` }[] | null
    capital: { who: string; amount: `${number}` }[] | null
  }
}

export type FinanceOpeningsWrite = { entity: string; period: string } & (
  | { fresh_start: true }
  | { file: File; cash_account?: string }
)

export interface RecapFilters {
  scope: FinanceScope
  period: string
  entity?: string
  page?: number
  date_from?: string
  date_to?: string
  account?: string
  category?: string
  subcategory?: string
  direction?: string
}

export interface RecapPeriodStatus {
  entity: string
  status: 'OPEN' | 'CLOSED' | 'STALE'
  closed_at: string | null
}

export interface FinancePeriodCloseCheck {
  blockers: { code: string; id: string }[]
  warnings: { code: string; [key: string]: unknown }[]
  accounts: { id: string; closing: string; prefill: string | null; prefill_source: string | null }[]
  empty: boolean
}

export type FinancePeriodAction = 'CLOSED' | 'REOPENED' | 'MARKED_OUTDATED'

export interface FinancePeriodHistory {
  history: {
    id: string
    action: FinancePeriodAction
    user_name: string | null
    created_at: string
    reason: string | null
    caused_by_period: string | null
    outdated_periods: string[]
  }[]
  later_closed_periods: string[]
}

export interface FinancePeriodReopenWrite {
  entity: string
  period: string
  reason: string
}

export interface FinancePeriodCloseWrite {
  entity: string
  period: string
  statement_balances: { account: string; amount: string }[]
  confirm_empty: boolean
}

export interface PnlReportHeader {
  scope: FinanceScope
  period: { start: string; end: string }
  statuses: RecapPeriodStatus[]
}

export interface PnlPerformanceMonth {
  month: string; gross: `${number}` | null; net: `${number}`; cogs: `${number}`
  exp_interest: `${number}`; pl: `${number}`; pl_pct: `${number}`; growth: `${number}`; retroloaded: boolean
  entities?: (Omit<PnlPerformanceMonth, 'entities'> & { entity: string })[]
}

export interface PnlPerformanceRatio {
  month: string; cogs_sales: `${number}`; cogs_endorse: `${number}`; marketing: `${number}`
  salary: `${number}`; operational: `${number}`; interest: `${number}`; other_expense: `${number}`
  entities?: (Omit<PnlPerformanceRatio, 'entities'> & { entity: string })[]
}

export interface PnlPerformance {
  scope: FinanceScope; from: string; to: string
  months: PnlPerformanceMonth[]; ratios: PnlPerformanceRatio[]
}

export interface FinancialPosition extends PnlReportHeader {
  stock_available_from: string | null
  assets: FinancialPositionLine[]
  liabilities_equity: FinancialPositionLine[]
  re_statement: FinancialPositionStatement & { entities?: FinancialPositionStatementEntity[]; brands?: (FinancialPositionStatement & { brand: string; entities: FinancialPositionStatementEntity[] })[] }
  ledger_blocks: { block: string; in: FinancialPositionLedgerRow[]; out: FinancialPositionLedgerRow[] }[]
}

export interface FinancialPositionLine {
  key: string; label: string; amount: `${number}` | null
  rows?: { id?: string; label: string; amount: `${number}` | null }[]
  entities?: FinancialPositionEntity[]
  brands?: { brand: string; amount: `${number}` | null; entities: FinancialPositionEntity[] }[]
}

interface FinancialPositionEntity { entity: string; amount: `${number}` | null; rows?: FinancialPositionLine['rows'] }
type FinancialPositionStatement = { opening: `${number}` | null; net_profit: `${number}` | null; adjustment_inventory: `${number}` | null; closing: `${number}` | null }
type FinancialPositionStatementEntity = FinancialPositionStatement & { entity: string }

export interface FinancialPositionLedgerRow {
  timestamp: string | null; label: string; amount: `${number}`; entity?: string
}

export type CogsSalesEvent = 'SALE' | 'CANCELLATION' | 'RETURN' | 'REFUND' | 'PRE_GO_LIVE_RELEASE'

export interface CogsSalesRow {
  id: string; event: CogsSalesEvent; occurred_at: string | null; refund: `${number}` | null
  confirmed: string | null; order_id: string | null; order_number: string | null; marketplace_order_number: string | null; channel: string; sku: string | null
  quantity: number; cogs_per_unit: `${number}`; cogs: `${number}`; gross: `${number}`
  fifo_layers: { id: string; quantity: number; cogs_per_unit: `${number}`; cogs: `${number}` }[]
  fifo_layers_complete: boolean; entity: string; status: 'OPEN' | 'CLOSED'
}

export interface CogsEndorseRow {
  id: string; date: string; sku: string; item: string; quantity: number; cogs: `${number}`
  notes: string; entity: string; status: 'OPEN' | 'CLOSED'
}

export interface CogsListing extends PnlReportHeader {
  count: number
  next: string | null
  previous: string | null
  results: (CogsSalesRow | CogsEndorseRow)[]
  summary?: { confirmed_gross: `${number}`; confirmed_cogs: `${number}`; cancellation_gross: `${number}`; cancellation_cogs: `${number}`; returned_cogs: `${number}`; pre_go_live_release_gross: `${number}`; pre_go_live_release_cogs: `${number}`; gross: `${number}`; cogs: `${number}`; refunds: `${number}` }
}

export interface PnlIncomeStatement extends PnlReportHeader {
  lines: { key: string; label: string; amount: `${number}` | null; entities: { entity: string; amount: `${number}` | null }[]; brands?: { brand: string; amount: `${number}` | null; entities: { entity: string; amount: `${number}` | null }[] }[] }[]
}

export interface PnlSalesExpenses extends PnlReportHeader {
  channels: {
    channel: string; entity: string; gross: `${number}`; refunds: `${number}`; seller_vouchers: `${number}`
    marketplace_fee: { total: `${number}`; items: { name: string; amount: `${number}` }[] }
    pph22: `${number}`; return_cost: `${number}`; net: `${number}`
  }[]
  channels_by_entity?: { entity: string; channels: PnlSalesExpenses['channels'] }[]
  channels_by_brand?: { brand: string; entities: { entity: string; channels: PnlSalesExpenses['channels'] }[] }[]
  expenses: {
    category: string; total: `${number}`
    subcategories: { id: string | null; name: string; total: `${number}`; rows: {
      id: string; entity: string; date: string; label: string; amount: `${number}`
    }[] }[]
    entities?: { entity: string; total: `${number}`; subcategories: PnlSalesExpenses['expenses'][number]['subcategories'] }[]
    brands?: { brand: string; total: `${number}`; entities: { entity: string; total: `${number}`; subcategories: PnlSalesExpenses['expenses'][number]['subcategories'] }[] }[]
  }[]
}

export interface RecapRow {
  id: string
  entity?: string
  cash_account: string
  occurred_at: string
  category: string
  report_line: string | null
  subcategory: string | null
  subcategory_name: string | null
  label: string
  direction: 'IN' | 'OUT'
  amount: `${number}`
  is_system: boolean
  transfer_pair: string | null
  balance?: `${number}`
}

export interface RecapListing {
  count: number
  next: string | null
  previous: string | null
  results: RecapRow[]
  scope: FinanceScope
  period: { start: string; end: string }
  statuses: RecapPeriodStatus[]
  totals: { in: `${number}`; out: `${number}` }
  opening: `${number}` | null
  closing: `${number}` | null
  statement_balance?: `${number}` | null
  difference?: `${number}` | null
}

export interface FinanceCashAccount {
  id: string
  name: string
  business_entity_id: string
  is_active: boolean
}

export interface FinanceSubcategory {
  id: string
  category: string
  name: string
  is_active: boolean
}

export interface RecapWrite {
  cash_account: string
  occurred_at: string
  category: string
  subcategory?: string
  label: string
  direction?: 'IN' | 'OUT'
  amount: string
  to_account?: string
  purpose?: 'PAY_BACK_STOCK' | 'LOAN'
}
export interface IntercompanyBalance { stock_owed: `${number}`; loan_owed: `${number}` }
export interface ShopeeUploadResult { created: number; updated: number; held: number; mismatches: number; warnings?: string[]; status?: 'COMPLETE' | 'PARTIAL'; skipped?: SkippedShopeeOrder[] }

export interface SkippedShopeeOrder { order_number: string; reason: string }
export interface HeldShopeeFixResult { created: number; skipped: SkippedShopeeOrder[]; warnings?: string[] }

export interface HeldShopeeOrder { channel: string; order_number: string; unresolved_skus: string[] }
export interface ShopeeIncomeHold { id: string; channel: string; order_number: string; hold_details: { type: string; amount?: string }[] }
