/**
 * Finance domain query-key factories.
 *
 * Single source of truth for all finance query keys and invalidation targets.
 * Pass these factories to hand-written hooks and use them for invalidation.
 */
import { createQueryKeys } from './queryKeys'

export const expenseKeys = createQueryKeys('expenses')
export const expenseCategoryKeys = createQueryKeys('expense-categories')
export const accountsPayableKeys = createQueryKeys('accounts-payable')
export const accountsReceivableKeys = createQueryKeys('accounts-receivable')
export const financeScopeKeys = createQueryKeys('finance-scopes')
export const financeCutoffKeys = createQueryKeys('finance-cutoff')
export const recapKeys = createQueryKeys('recap')
export const pnlReportKeys = createQueryKeys('pnl-reports')
export const cogsRegisterKeys = createQueryKeys('cogs-register')
export const pnlChannelKeys = createQueryKeys('pnl-channels')
export const financeCashAccountKeys = createQueryKeys('finance-cash-accounts')
export const financeSubcategoryKeys = createQueryKeys('finance-subcategories')
export const financeOpeningKeys = createQueryKeys('finance-openings')
export const financePeriodCloseKeys = createQueryKeys('finance-period-close')
export const shopeeUploadChannelKeys = createQueryKeys('shopee-upload-channels')
export const heldShopeeOrderKeys = createQueryKeys('held-shopee-orders')
export const shopeeIncomeHoldKeys = createQueryKeys('shopee-income-holds')

// Report endpoints — volatile (always fresh)
export const dashboardKpiKeys = createQueryKeys('dashboard-kpis')
export const incomeStatementKeys = createQueryKeys('income-statement')
export const balanceSheetKeys = createQueryKeys('balance-sheet')
export const cashFlowKeys = createQueryKeys('cash-flow')
