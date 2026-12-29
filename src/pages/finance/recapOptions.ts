const recapCategories = {
  SALES: 'Sales',
  OTHERS: 'Others',
  EQUITY: 'Equity',
  LOAN: 'Loan',
  ORDER: 'Order',
  SHIPPING: 'Shipping',
  OPERATIONAL: 'Operational',
  MARKETING: 'Marketing',
  SALARY: 'Salary',
  LOAN_INTEREST: 'Loan interest',
  EQUIPMENT: 'Equipment',
  TRANSFER: 'Transfer',
} as const

export const categoryOptions = Object.entries(recapCategories).map(([id, name]) => ({ id, name }))

export const purposeOptions = [{ id: 'PAY_BACK_STOCK', name: 'Pay back stock' }, { id: 'LOAN', name: 'Loan' }]

export const directionOptions = [{ id: 'IN', name: 'In' }, { id: 'OUT', name: 'Out' }]

export const manualDirections: Record<string, readonly ('IN' | 'OUT')[]> = {
  OTHERS: ['IN', 'OUT'],
  EQUITY: ['IN'],
  LOAN: ['IN', 'OUT'],
  OPERATIONAL: ['OUT'],
  MARKETING: ['OUT'],
  SALARY: ['OUT'],
  LOAN_INTEREST: ['OUT'],
  EQUIPMENT: ['OUT'],
  TRANSFER: ['OUT'],
}

export const conflictMessages: Record<string, string> = {
  period_closed: 'This month is closed for an entity in this transaction. Refresh the register before retrying.',
  openings_required: 'Opening balances are missing for an entity in this transaction. Set them up before retrying.',
}
