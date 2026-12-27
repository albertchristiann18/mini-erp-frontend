/**
 * useStockPage — state machine for StockPage.
 *
 * Owns: warehouse-select, search/pagination, staging state (pending,
 * rowInputs, rowTypes, selected), stageChange/unstage/clearAll/applyBulkEdit,
 * saveChanges, selection toggles (toggleSelect/toggleSelectAll), and all
 * derived values (pendingIds, selectedPendingIds, selectedVariants, etc.).
 *
 * Components receive a view-model slice + callbacks; they never call api/ directly.
 */
import { useState, useEffect } from 'react'
import { useProductVariantStocks, useWarehouses, useAdjustStock, useInventorySummary } from '../api/inventory'
import { useAuth } from '../../contexts/AuthContext'
import { toast } from '../../lib/toast'
import { useActionDate } from '../useActionDate'
import type { ProductVariantStock, Warehouse, PaginatedResponse } from '../../types/inventory'
import type { ApiError } from '../../lib/errors'
import { type AdjustType, type PendingChange, type StockCostInput, computePreview, indexStockSummary, costedStockUpdate, stockAdjustmentError } from './stockHelpers'

export type { AdjustType, PendingChange }
export { computePreview }

export interface UseStockPageResult {
  // auth
  isStaff: boolean

  // warehouse
  selectedWarehouse: string
  setSelectedWarehouse: (id: string) => void
  warehouses: Warehouse[]

  // search / pagination
  page: number
  setPage: (p: number) => void
  searchInput: string
  setSearchInput: (v: string) => void
  commitSearch: () => void

  // query data
  data: PaginatedResponse<ProductVariantStock> | undefined
  isLoading: boolean
  isError: boolean
  error: ApiError | null
  totalPages: number
  canEdit: boolean

  // staging
  pending: Record<string, PendingChange>
  rowInputs: Record<string, string>
  rowTypes: Record<string, AdjustType>
  costs: Record<string, StockCostInput>
  stockSummaryByVariant: ReturnType<typeof indexStockSummary>
  stockSummaryQuery: ReturnType<typeof useInventorySummary>
  setCost: (id: string, cost: StockCostInput) => void
  setRowInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>
  stageChange: (v: ProductVariantStock, type: AdjustType) => void
  unstage: (variantId: string) => void
  clearAll: () => void
  applyBulkEdit: (type: AdjustType, qty: number) => void
  saveChanges: (variantIds: string[]) => Promise<void>

  // selection
  selected: Set<string>
  toggleSelect: (id: string) => void
  toggleSelectAll: () => void
  clearSelection: () => void
  allOnPageSelected: boolean

  // derived
  pendingIds: string[]
  selectedIds: string[]
  selectedPendingIds: string[]
  selectedVariants: ProductVariantStock[]

  // query actions
  refetch: () => void

  // mutation
  adjustIsPending: boolean
  /** Present while something is staged. */
  dateField: ReturnType<typeof useActionDate>['field'] | undefined

  // bulk edit modal
  showBulkEditModal: boolean
  setShowBulkEditModal: (v: boolean) => void
}

export function useStockPage(): UseStockPageResult {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('')
  const [showBulkEditModal, setShowBulkEditModal] = useState(false)

  const [pending, setPending] = useState<Record<string, PendingChange>>({})
  const [rowInputs, setRowInputs] = useState<Record<string, string>>({})
  const [rowTypes, setRowTypes] = useState<Record<string, AdjustType>>({})
  const [costs, setCosts] = useState<Record<string, StockCostInput>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const commitSearch = () => {
    setSearch(searchInput)
    setPage(1)
    setSelected(new Set())
  }

  const { data: warehousesData } = useWarehouses()
  const warehouses = warehousesData?.results ?? []

  useEffect(() => {
    if (warehouses.length === 1 && !selectedWarehouse) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedWarehouse(warehouses[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouses])

  const params: Record<string, string | number> = { page, page_size: 20 }
  if (search) params.search = search
  if (selectedWarehouse) params.warehouse = selectedWarehouse

  const { data, isLoading, isError, error, refetch } = useProductVariantStocks(params)
  const adjustMutation = useAdjustStock()
  const stockSummaryQuery = useInventorySummary()
  const stockSummaryByVariant = indexStockSummary(stockSummaryQuery.data)
  const setCost = (id: string, cost: StockCostInput) => setCosts(prev => ({ ...prev, [id]: cost }))

  const totalPages = data ? Math.ceil(data.count / 20) : 1
  const canEdit = !!selectedWarehouse
  const hasStaged = Object.keys(pending).length + Object.keys(rowTypes).length > 0
  const date = useActionDate('stock-date', hasStaged)

  // ── staging ──────────────────────────────────────────────────────────────────

  // A mirror holds no stock, and the server refuses a whole save that includes one.
  const isMirror = (id: string) => !!data?.results.find(v => v.id === id)?.mirror_of
  const selectableIds = data?.results.filter(v => !v.mirror_of).map(v => v.id) ?? []

  const stageChange = (v: ProductVariantStock, type: AdjustType) => {
    if (v.mirror_of) return
    setRowTypes(prev => ({ ...prev, [v.id]: type }))
  }

  const unstage = (variantId: string) => {
    setPending(prev => { const n = { ...prev }; delete n[variantId]; return n })
    setRowInputs(prev => { const n = { ...prev }; delete n[variantId]; return n })
    setRowTypes(prev => { const n = { ...prev }; delete n[variantId]; return n })
    setCosts(prev => { const n = { ...prev }; delete n[variantId]; return n })
  }

  const clearAll = () => { setPending({}); setRowInputs({}); setRowTypes({}); setCosts({}); setSelected(new Set()) }

  // Apply bulk edit from modal — stages changes for all selected variants
  const applyBulkEdit = (type: AdjustType, qty: number) => {
    if (!data) return
    const variants = data.results.filter(v => !v.mirror_of && selected.has(v.id))
    setPending(prev => {
      const next = { ...prev }
      variants.forEach(v => {
        next[v.id] = { variantId: v.id, variantName: v.name, productName: v.product_name, currentQty: v.physical_qty, type, qty }
      })
      return next
    })
    toast.success(`Staged for ${variants.length} variant${variants.length !== 1 ? 's' : ''}`)
  }

  // ── save ──────────────────────────────────────────────────────────────────────

  const saveChanges = async (variantIds: string[]) => {
    if (!selectedWarehouse) return
    const toSave = variantIds.filter(id => !isMirror(id) && (rowTypes[id] !== undefined || pending[id]))
    if (toSave.length === 0) { toast.error('No staged changes to save'); return }

    const updates = toSave.map(id => {
      const variant = stockSummaryByVariant.get(id)
      const current = data?.results.find(row => row.id === id)?.physical_qty
        ?? variant?.warehouse_stocks?.[selectedWarehouse] ?? pending[id]?.currentQty
      if (current === undefined) return undefined
      const inline = rowTypes[id] !== undefined
      const type = inline ? rowTypes[id] : pending[id].type
      const qty = inline ? Number(rowInputs[id]?.trim() || NaN) : pending[id].qty
      return costedStockUpdate({ variant_id: id, warehouse_id: selectedWarehouse, type, qty },
        current, costs[id] ?? {}, variant?.latest_layer_unit_cost)
    })
    if (!updates.every(update => update !== undefined)) {
      toast.error('Enter a whole quantity and complete the unit cost or reduction reason for each change.')
      return
    }
    const when = date.read()
    if (!when) return
    try {
      await adjustMutation.mutateAsync(updates.map(update => ({ ...update, ...when })))
      toast.success(`Saved ${updates.length} change${updates.length > 1 ? 's' : ''}`)
      toSave.forEach(unstage)
      setSelected(prev => { const next = new Set(prev); toSave.forEach(id => next.delete(id)); return next })
    } catch (error) {
      if (!date.fail(error)) toast.error(stockAdjustmentError(error))
    }
  }

  // ── selection ─────────────────────────────────────────────────────────────────

  const toggleSelect = (id: string) => {
    if (isMirror(id)) return
    setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  const clearSelection = () => setSelected(new Set())

  const toggleSelectAll = () => {
    const allSel = selectableIds.every(id => selected.has(id))
    setSelected(prev => {
      const n = new Set(prev)
      if (allSel) selectableIds.forEach(id => n.delete(id)); else selectableIds.forEach(id => n.add(id))
      return n
    })
  }

  const allOnPageSelected = selectableIds.length > 0 && selectableIds.every(id => selected.has(id))
  const selectedIds = [...selected]
  const rowTypePendingIds = Object.keys(rowTypes).filter(id => {
    const qty = parseInt(rowInputs[id] ?? '')
    return !isNaN(qty) && qty >= 0
  })
  const pendingIds = [...new Set([...Object.keys(pending), ...rowTypePendingIds])]
  const selectedPendingIds = selectedIds.filter(id => pending[id])
  const selectedVariants = data?.results.filter(v => selected.has(v.id)) ?? []

  return {
    isStaff: !!user?.is_staff,
    selectedWarehouse,
    setSelectedWarehouse,
    warehouses,
    page,
    setPage,
    searchInput,
    setSearchInput,
    commitSearch,
    data,
    isLoading,
    isError,
    error: (error as ApiError | null) ?? null,
    totalPages,
    canEdit,
    pending,
    rowInputs,
    rowTypes,
    costs,
    stockSummaryByVariant,
    stockSummaryQuery,
    setCost,
    setRowInputs,
    stageChange,
    unstage,
    clearAll,
    applyBulkEdit,
    saveChanges,
    selected,
    toggleSelect,
    toggleSelectAll,
    clearSelection,
    allOnPageSelected,
    pendingIds,
    selectedIds,
    selectedPendingIds,
    selectedVariants,
    refetch,
    adjustIsPending: adjustMutation.isPending,
    // Shown whenever anything is staged, so a chosen date is never held out of sight.
    dateField: hasStaged ? date.field : undefined,
    showBulkEditModal,
    setShowBulkEditModal,
  }
}
