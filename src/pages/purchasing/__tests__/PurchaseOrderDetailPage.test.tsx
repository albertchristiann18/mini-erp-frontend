import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi, it, expect, beforeEach, describe } from 'vitest'
import type { ComponentProps } from 'react'
import PurchaseOrderDetailPage from '../PurchaseOrderDetailPage'
import type { VariantSearchSelect } from '../../../components/ui/VariantSearchSelect'
import { apiBaseUrl, registerBrowserBlobServer } from '../../../test/apiHookTestUtils'
import { idleMutation, queryLoading, queryPending, querySuccess } from '../../../test/queryHookFixtures'
import { server } from '../../../test/mswServer'
import type { PurchaseOrder } from '../../../types/purchasing'

vi.mock('../../../hooks/api/useRecap', () => ({
  useFinanceScopeOptions: vi.fn(() => querySuccess({
    brands: [{ id: 'brand-1', name: 'Example Brand' }],
    entities: [
      { id: 'buyer-1', name: 'Example Buying Entity', brand_id: 'brand-1', is_active: true },
      { id: 'buyer-off', name: 'Closed Buying Entity', brand_id: 'brand-1', is_active: false },
    ],
  })),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useParams: vi.fn(() => ({ id: 'po-1' })),
  }
})

vi.mock('../../../hooks/api/usePurchasing', () => ({
  usePurchaseOrder: vi.fn(),
  useUpdatePurchaseOrder: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useCreatePurchaseOrder: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useReplenishment: vi.fn(() => ({ data: { results: [] } })),
  usePurchaseOrderSummary: vi.fn(() => ({ data: undefined })),
}))

const mockVariantSearchData: unknown = { results: [], count: 0, next: null, previous: null }

vi.mock('../../../hooks/api/inventory', () => ({
  useWarehouses: vi.fn(() => ({ data: { results: [] } })),
  useActiveSuppliers: vi.fn(() => ({ data: [] })),
  useVariantSearch: vi.fn(() => ({ data: mockVariantSearchData, isLoading: false })),
  useUploadAnyVariantPhoto: vi.fn(() => ({
    mutateAsync: vi.fn().mockResolvedValue({ photo_url: 'https://example.com/new-photo.jpg' }),
    isPending: false,
  })),
}))

let mockIsStaff = false
let mockVariantPriceHistory: [unitPrice: string | null, currency: string | null, discountedPrice: string | null]

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({ user: { is_staff: mockIsStaff } })),
}))

vi.mock('../../../components/ui/VariantSearchSelect', () => ({
  VariantSearchSelect: ({ onSelect, selectedLabel }: Pick<ComponentProps<typeof VariantSearchSelect>, 'onSelect' | 'selectedLabel'>) => (
    <div data-testid="variant-search-select" onClick={() =>
      onSelect('v1', 'Red Variant (RED-001)', 'prod-1', 'Product A', null, null, ...mockVariantPriceHistory)}
    >
      {selectedLabel}
    </div>
  ),
}))

vi.mock('../PurchaseOrderExportModal', () => ({
  PurchaseOrderExportModal: () => null,
}))

vi.mock('../StatusAdvanceModal', () => ({
  StatusAdvanceModal: () => null,
}))

vi.mock('../SupplierFormModal', () => ({
  SupplierFormModal: () => null,
}))

vi.mock('../../../api/inventory', () => ({
  uploadVariantPhoto: vi.fn().mockResolvedValue({ data: { photo_url: 'https://example.com/new-photo.jpg' } }),
}))

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

vi.mock('../SourcingImportWizard', () => ({
  SourcingImportWizard: () => null,
}))

import { usePurchaseOrder, useUpdatePurchaseOrder, useCreatePurchaseOrder } from '../../../hooks/api/usePurchasing'
import { useWarehouses } from '../../../hooks/api/inventory'
import { useParams } from 'react-router-dom'
import { toast } from '../../../lib/toast'

const basePo = {
  id: 'po-1',
  company: 'c1',
  warehouse: 'w1',
  warehouse_name: 'Warehouse 1',
  company_name: 'Company 1',
  purchase_order_number: 'PO-001',
  status: 'DRAFT' as const,
  supplier_name: 'Supplier A',
  supplier_id: null,
  forwarder_name: null,
  shop_services: null,
  commission_fee_pct: null,
  commission_fee: null,
  commission_fee_rmb: null,
  delivery_fee: null,
  delivery_fee_idr: null,
  currency: 'CNY',
  exchange_rate: '1500',
  cbm: null,
  weight: null,
  shipping_fee_per_cbm: null,
  shipping_fee: null,
  total_ordered_qty: 10,
  total_received_qty: 0,
  total_item_amount: null,
  total_order_amount: null,
  total_amount: 0,
  procure_amount: null,
  refund_amount: null,
  cost_ratio_cogs: 0,
  shipping_per_qty: 0,
  invoice_number: null,
  invoice_date: null,
  delivery_order_number: null,
  delivery_date: null,
  forecast_delivery_date: null,
  forecast_cbm: null,
  forecast_shipping_fee: null,
  forecast_shipping_fee_per_cbm: null,
  purchase_order_invoice_file: null,
  delivery_order_file: null,
  delivery_order_invoice_file: null,
  packing_list_file: null,
  note: null,
  editable_fields: { header: [], order_detail: [] },
  next_status: null,
  status_history: [],
  cdate: '2024-01-01',
  udate: '2024-01-01',
  order_details: [],
}

function hookResult(data: unknown) {
  return { data, isLoading: false, isError: false, error: null, refetch: vi.fn() } as never
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <PurchaseOrderDetailPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function openAddItemsDialog() {
  await userEvent.click(await screen.findByRole('button', { name: /^edit$/i }))
  await userEvent.click(await screen.findByRole('button', { name: /^add item$/i }))
  return within(await screen.findByRole('dialog', { name: /add items/i }))
}

function numberField(label: HTMLElement) {
  return within(label.parentElement!).getByRole('spinbutton')
}

beforeEach(() => {
  vi.clearAllMocks()
  mockIsStaff = false
  mockVariantPriceHistory = [null, null, null]
})

it('saves the selected legal buying entity on a draft purchase order', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, buying_entity_id: null, editable_fields: { header: ['buying_entity_id'], order_detail: [] },
  }))
  const update = vi.fn<ReturnType<typeof useUpdatePurchaseOrder>['mutateAsync']>().mockResolvedValue({})
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: update }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  await user.click(screen.getByRole('combobox', { name: 'Buying Entity' }))
  expect(screen.queryByRole('option', { name: 'Example Brand' })).toBeNull()
  await user.click(screen.getByRole('option', { name: 'Example Buying Entity' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(update).toHaveBeenCalledWith({ id: 'po-1', data: { has_discount: false, buying_entity_id: 'buyer-1' } })
})

it.each([
  [null, ['No buying entity', 'Example Buying Entity']],
  ['buyer-off', ['No buying entity', 'Example Buying Entity', 'Closed Buying Entity (switched off)']],
])('offers a switched-off buyer only when it is the current one (%s)', async (buyer, options) => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, buying_entity_id: buyer, editable_fields: { header: ['buying_entity_id'], order_detail: [] },
  }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  await user.click(screen.getByRole('combobox', { name: 'Buying Entity' }))

  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(options)
})

it('saves a draft that keeps its switched-off buyer, leaving the stored buyer alone', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, buying_entity_id: 'buyer-off', editable_fields: { header: ['buying_entity_id'], order_detail: [] },
  }))
  const update = vi.fn<ReturnType<typeof useUpdatePurchaseOrder>['mutateAsync']>().mockResolvedValue({})
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: update }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.getByRole('combobox', { name: 'Buying Entity' })).toHaveTextContent('Closed Buying Entity (switched off)')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(update).toHaveBeenCalledWith({ id: 'po-1', data: { has_discount: false } })
  expect(toast.success).toHaveBeenCalledWith('Purchase order updated')
})

it.each([
  ['buyer-1', 'Example Buying Entity'],
  [null, 'No buying entity'],
])('shows the buying entity read-only on an ordered PO (%s)', async (buyer, label) => {
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({ ...basePo, status: 'ORDERED', buying_entity_id: buyer }))
  renderPage()

  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))

  expect(screen.getByText(label)).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Buying Entity' })).toBeNull()
})

it('PO detail variant row shows photo upload when no photo', async () => {
  const poWithItems = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Red Variant')).toBeInTheDocument()
  })
})

it('PO detail variant row shows existing photo', async () => {
  const poWithItems = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Blue Variant',
        product_id: 'prod-1',
        product_name: 'Product B',
        product_supplier_link: null,
        product_photo_url: 'https://example.com/photo.jpg',
        ordered_qty: 3,
        received_qty: null,
        unit_price_foreign: '15.00',
        unit_price_base: 22500,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '45.00',
        total_price_base: 67500,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 10,
        incoming_qty: 5,
        variant_values: {},
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    const img = document.querySelector('img[src="https://example.com/photo.jpg"]')
    expect(img).toBeInTheDocument()
  })
})

it('test_groupby_toggle_visible_when_variant_values_exist', async () => {
  const poWithVariantValues = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: { color: 'Red' },
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithVariantValues))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    const productElements = screen.getAllByText('Product')
    expect(productElements.length).toBeGreaterThanOrEqual(1)
  })

  const groupByTriggers = screen.getAllByText('Product')
  const groupByTrigger = groupByTriggers[0].closest('button') || groupByTriggers[0]
  await userEvent.click(groupByTrigger)

  expect(await screen.findByText('Color')).toBeInTheDocument()
})

it('no_flat_option_in_grouping_dropdown', async () => {
  const poWithVariantValues = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: { color: 'Red' },
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithVariantValues))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Product')).toBeInTheDocument()
  })

  // Open the group-by dropdown
  const groupByTrigger = screen.getByRole('combobox')
  await userEvent.click(groupByTrigger)

  // Verify "Flat" is NOT present
  expect(screen.queryByText('Flat')).not.toBeInTheDocument()

  // Verify other options are present
  const productElements = screen.getAllByText('Product')
  expect(productElements.length).toBeGreaterThanOrEqual(1)
  expect(screen.getByText('Color')).toBeInTheDocument()
})

it('single_add_item_button_no_split_button', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  // There should be exactly one "Add Item" button
  const addItemButtons = screen.getAllByRole('button', { name: /add item/i })
  expect(addItemButtons).toHaveLength(1)

  // The chevron split button should NOT exist
  expect(screen.queryByRole('button', { name: /more add options/i })).not.toBeInTheDocument()

  // "Bulk Add Variants" text should NOT be present
  expect(screen.queryByText('Bulk Add Variants')).not.toBeInTheDocument()
})

it('opens add item modal from the primary Add Item button', async () => {
  mockIsStaff = true
  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  const addItemBtn = await screen.findByRole('button', { name: /add item/i })
  await userEvent.click(addItemBtn)

  expect(await screen.findByRole('dialog', { name: /add item/i })).toBeInTheDocument()
})

it('renders the Rec. column header in the Order Items table', async () => {
  const poWithItems = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Rec.')).toBeInTheDocument()
  })
})

it('shows calculated recommended qty when avg_sales > 0', async () => {
  const poWithItems = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Best Seller',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: 10,
        avg_sales_7d: 12,
        stock_on_hand: 20,
        incoming_qty: 5,
        variant_values: {},
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  // avg=10 (default 30d window uses avg_sales), soh=20, incoming=5
  // recommendedQty = max(0, ceil(10*90 - 20 - 5)) = max(0, 875) = 875
  // 875 appears in both group header sum row and per-variant row
  await waitFor(() => {
    expect(screen.getAllByText('875')).toHaveLength(2)
  })
})

it('shows finite Rec/DOI/DOI+ when avg_sales is 0 (floored to 1/avgWindow)', async () => {
  const poWithItems = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Slow Mover',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: 0,
        avg_sales_7d: 0,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    // avg=0 is floored to 1/30 (default avgWindow, hasData=true from non-null avg_sales)
    // soh=20, incoming=0, ordered_qty=5
    // Rec. = max(0, ceil(1/30 * 90 - 20 - 0)) = 0; DOI = 600d; DOI+ = 750d
    expect(screen.getAllByText('600d').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('750d').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('\u221E')).not.toBeInTheDocument()
  })
})

it('group_by_dropdown_renders_group_by_label', async () => {
  const poWithVariantValues = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: { color: 'Red' },
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithVariantValues))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Group by:')).toBeInTheDocument()
  })
})

it('group_by_dropdown_options_say_Product_not_By_Product', async () => {
  const poWithVariantValues = {
    ...basePo,
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '10.00',
        unit_price_base: 15000,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: '50.00',
        total_price_base: 75000,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: { color: 'Red' },
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithVariantValues))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Product')).toBeInTheDocument()
  })

  expect(screen.queryByText('By Product')).not.toBeInTheDocument()

  const trigger = screen.getByRole('combobox')
  await userEvent.click(trigger)

  expect(await screen.findByText('Color')).toBeInTheDocument()
  expect(screen.queryByText('By Color')).not.toBeInTheDocument()
})

it('renders one empty row on open', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  expect(await screen.findByRole('dialog', { name: /add items/i })).toBeInTheDocument()
  expect(screen.getByText('1')).toBeInTheDocument()
  expect(screen.getAllByTestId('variant-search-select')).toHaveLength(1)
})

it.each([
  { currency: 'CNY', expectedUnitPrice: 12.5, expectedDiscountedPrice: 10.5 },
  { currency: 'USD', expectedUnitPrice: null, expectedDiscountedPrice: null },
])('uses $currency variant prices only when they match the purchase order currency', async ({
  currency, expectedUnitPrice, expectedDiscountedPrice,
}) => {
  mockIsStaff = true
  mockVariantPriceHistory = ['12.5', currency, '10.5']
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({ ...basePo, has_discount: true }))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  const dialog = await openAddItemsDialog()
  await userEvent.click(dialog.getByTestId('variant-search-select'))

  const unitPrice = numberField(dialog.getByText(/^Unit Price/))
  const discountedPrice = numberField(dialog.getByText(/^Disc\. Price/))
  expect(unitPrice).toHaveValue(expectedUnitPrice)
  expect(discountedPrice).toHaveValue(expectedDiscountedPrice)
})

it('applies bulk price and quantity to every row', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  const dialog = await openAddItemsDialog()
  await userEvent.click(dialog.getByRole('button', { name: /add row/i }))
  const bulkPrice = numberField(dialog.getByText(/^Bulk unit price/))
  const bulkQuantity = numberField(dialog.getByText('Bulk qty'))
  await userEvent.type(bulkPrice, '15.50')
  await userEvent.type(bulkQuantity, '7')

  const itemPrices = dialog.getAllByText(/^Unit Price/).map(numberField)
  const itemQuantities = dialog.getAllByText(/^Qty/).map(numberField)
  expect(itemPrices).toHaveLength(2)
  expect(itemQuantities).toHaveLength(2)
  for (const price of itemPrices) expect(price).toHaveValue(15.5)
  for (const quantity of itemQuantities) expect(quantity).toHaveValue(7)
})

it('add row appends a new empty row', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  expect(await screen.findByRole('dialog', { name: /add items/i })).toBeInTheDocument()
  expect(screen.getAllByTestId('variant-search-select')).toHaveLength(1)

  await userEvent.click(screen.getByText(/add row/i))
  expect(screen.getAllByTestId('variant-search-select')).toHaveLength(2)
})

it('remove row removes a row', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  expect(await screen.findByRole('dialog', { name: /add items/i })).toBeInTheDocument()

  // Add a second row so remove buttons appear
  await userEvent.click(screen.getByText(/add row/i))
  await waitFor(() => {
    expect(screen.getAllByTestId('variant-search-select')).toHaveLength(2)
  })

  // Click the first remove button
  const removeBtns = screen.getAllByRole('button', { name: '' })
  await userEvent.click(removeBtns[0])

  expect(screen.getAllByTestId('variant-search-select')).toHaveLength(1)
})

it('requires a positive quantity and adds the selected variant at its entered price', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  const dialog = await openAddItemsDialog()
  await userEvent.click(dialog.getByTestId('variant-search-select'))

  const quantity = numberField(dialog.getByText(/^Qty/))
  const unitPrice = numberField(dialog.getByText(/^Unit Price/))
  await userEvent.clear(quantity)
  await userEvent.type(quantity, '0')
  await userEvent.click(dialog.getByRole('button', { name: /^add items$/i }))
  expect(dialog.getByText('Add at least one item with a variant and quantity.')).toBeVisible()

  await userEvent.clear(quantity)
  await userEvent.type(quantity, '3')
  await userEvent.type(unitPrice, '13.5')
  await userEvent.click(dialog.getByRole('button', { name: /^add 1 item$/i }))

  const itemRow = await screen.findByRole('row', { name: /red variant/i })
  expect(within(itemRow).getByRole('cell', { name: '¥ 40,50' })).toBeVisible()
})

it('confirm button disabled when no rows have variant', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  expect(await screen.findByRole('dialog', { name: /add items/i })).toBeInTheDocument()

  const confirmBtn = screen.getByRole('button', { name: /add items/i })
  expect(confirmBtn).toBeDisabled()
})

it('resets rows and bulkPrice on reopen', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  expect(await screen.findByRole('dialog', { name: /add items/i })).toBeInTheDocument()

  // Add a row and type a bulk price
  await userEvent.click(screen.getByText(/add row/i))
  const [bulkPriceInput] = screen.getAllByPlaceholderText('Apply to all rows')
  await userEvent.type(bulkPriceInput, '10')

  // Close dialog
  await userEvent.click(screen.getByRole('button', { name: /cancel/i }))
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /add items/i })).not.toBeInTheDocument()
  })

  // Reopen
  await userEvent.click(await screen.findByRole('button', { name: /add item/i }))

  await waitFor(() => {
    expect(screen.getByRole('dialog', { name: /add items/i })).toBeInTheDocument()
  })

  // Should be back to one row and empty bulk price
  expect(screen.getAllByTestId('variant-search-select')).toHaveLength(1)
  const [reopenedBulkInput] = screen.getAllByPlaceholderText('Apply to all rows')
  expect(reopenedBulkInput).toHaveValue(null)
})

it('does_not_show_compression_toast_when_no_files_compressed', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue({ data: {} }),
    isPending: false,
  } as never)

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  const saveButton = await screen.findByRole('button', { name: /save/i })
  await userEvent.click(saveButton)

  await waitFor(() => {
    expect(vi.mocked(toast).success).toHaveBeenCalledWith('Purchase order updated')
  })
  expect(vi.mocked(toast).info).not.toHaveBeenCalled()
})

it('shows_compression_toast_when_files_compressed', async () => {
  mockIsStaff = true
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(basePo))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue({
      data: { compressed_files: ['purchase_order_invoice_file'] },
    }),
    isPending: false,
  } as never)

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  const saveButton = await screen.findByRole('button', { name: /save/i })
  await userEvent.click(saveButton)

  await waitFor(() => {
    expect(vi.mocked(toast).success).toHaveBeenCalledWith('Purchase order updated')
    expect(vi.mocked(toast).info).toHaveBeenCalledWith(
      expect.stringContaining('PO Invoice File')
    )
  })
})

it('test_dimension_warning_banner_shows_when_missing_dimensions', async () => {
  const baseDetail = {
    id: 'detail-1',
    variant_id: 'var-1',
    product_variant_name: 'Red Variant',
    product_id: 'prod-1',
    product_name: 'Product A',
    product_supplier_link: null,
    product_photo_url: null,
    ordered_qty: 10,
    received_qty: 10,
    unit_price_foreign: '50000.00',
    unit_price_base: 50000,
    discounted_unit_price_foreign: null,
    discounted_unit_price_base: null,
    total_price_foreign: '500000.00',
    total_price_base: 500000,
    discounted_total_price_foreign: null,
    discounted_total_price_base: null,
    remarks: '',
    avg_sales: null,
    avg_sales_7d: null,
    stock_on_hand: 0,
    incoming_qty: 0,
    variant_values: {},
    last_unit_price_foreign: null,
    last_currency: null,
  }

  const dimWarningDetail = {
    ...baseDetail,
    product_has_dimensions: false,
    shipping_per_unit_idr: null,
    delivery_per_unit_idr: null,
    commission_per_unit_idr: null,
    cogs_per_unit_idr: null,
  }

  const poWithDimWarning = {
    ...basePo,
    status: 'SHIPPED',
    shipping_fee_per_cbm: 100000,
    order_details: [dimWarningDetail],
  }

  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithDimWarning))
  renderPage()

  await waitFor(() => expect(screen.getByText(/have no product dimensions/)).toBeInTheDocument())
})

it('shows_cogs_per_unit_inline_in_delivered_po', async () => {
  const baseDetail = {
    id: 'detail-1',
    variant_id: 'var-1',
    product_variant_name: 'Red Variant',
    product_id: 'prod-1',
    product_name: 'Product A',
    product_supplier_link: null,
    product_photo_url: null,
    ordered_qty: 10,
    received_qty: 10,
    unit_price_foreign: '50000.00',
    unit_price_base: 50000,
    discounted_unit_price_foreign: null,
    discounted_unit_price_base: null,
    total_price_foreign: '500000.00',
    total_price_base: 500000,
    discounted_total_price_foreign: null,
    discounted_total_price_base: null,
    remarks: '',
    avg_sales: null,
    avg_sales_7d: null,
    stock_on_hand: 0,
    incoming_qty: 0,
    variant_values: {},
    last_unit_price_foreign: null,
    last_currency: null,
  }

  const freightDetail = {
    ...baseDetail,
    product_has_dimensions: true,
    shipping_per_unit_idr: 10000,
    delivery_per_unit_idr: 10000,
    commission_per_unit_idr: 2000,
    cogs_per_unit_idr: 72000,
  }

  const deliveredPo = {
    ...basePo,
    status: 'DELIVERED',
    order_details: [freightDetail],
  }

  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(deliveredPo))
  renderPage()

  // COGS/u now shown inline in the item row instead of a sub-row
  await waitFor(() => {
    expect(screen.getAllByText(/72\.000/).length).toBeGreaterThanOrEqual(1)
  })
})

it('test_currency_change_autofills_zero_price_items', async () => {
  mockIsStaff = true
  const poWithItems = {
    ...basePo,
    status: 'DRAFT',
    currency: 'USD',
    editable_fields: { header: ['currency', 'exchange_rate'], order_detail: ['unit_price_foreign', 'ordered_qty', 'discounted_unit_price_foreign'] },
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: null,
        unit_price_base: null,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: null,
        total_price_base: null,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
        last_currency: 'CNY',
        last_unit_price_foreign: '25.0000',
      },
      {
        id: 'detail-2',
        variant_id: 'var-2',
        product_variant_name: 'Blue Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 3,
        received_qty: null,
        unit_price_foreign: '50.00',
        unit_price_base: null,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: null,
        total_price_base: null,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 15,
        incoming_qty: 0,
        variant_values: {},
        last_currency: 'CNY',
        last_unit_price_foreign: '30.0000',
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  await waitFor(() => {
    expect(screen.getByTestId('currency-select-trigger')).toBeInTheDocument()
  })

  const currencyTrigger = screen.getByTestId('currency-select-trigger')
  await userEvent.click(currencyTrigger)

  const cnyOption = await screen.findByText('CNY (¥ Yuan)')
  await userEvent.click(cnyOption)

  await waitFor(() => {
    expect(vi.mocked(toast.info)).toHaveBeenCalledWith('Unit prices auto-filled from last purchase price')
  })
})

it('test_discount_price_autofilled_on_currency_change', async () => {
  mockIsStaff = true
  const poWithItems = {
    ...basePo,
    status: 'DRAFT',
    has_discount: true,
    currency: 'USD',
    editable_fields: { header: ['currency', 'exchange_rate'], order_detail: ['unit_price_foreign', 'ordered_qty', 'discounted_unit_price_foreign'] },
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '0',
        unit_price_base: null,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: null,
        total_price_base: null,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
        last_currency: 'CNY',
        last_unit_price_foreign: '17.50',
        last_discounted_unit_price_foreign: '15.00',
        shipping_per_unit_idr: null,
        delivery_per_unit_idr: null,
        commission_per_unit_idr: null,
        cogs_per_unit_idr: null,
        product_has_dimensions: null,
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  await waitFor(() => {
    expect(screen.getByTestId('currency-select-trigger')).toBeInTheDocument()
  })

  const currencyTrigger = screen.getByTestId('currency-select-trigger')
  await userEvent.click(currencyTrigger)

  const cnyOption = await screen.findByText('CNY (¥ Yuan)')
  await userEvent.click(cnyOption)

  await waitFor(() => {
    expect(vi.mocked(toast.info)).toHaveBeenCalledWith('Unit prices auto-filled from last purchase price')
  })
})

it('test_currency_change_warning_when_existing_prices', async () => {
  mockIsStaff = true
  const poWithItems = {
    ...basePo,
    status: 'DRAFT',
    has_discount: false,
    currency: 'USD',
    editable_fields: { header: ['currency', 'exchange_rate'], order_detail: ['unit_price_foreign'] },
    order_details: [
      {
        id: 'detail-1',
        variant_id: 'var-1',
        product_variant_name: 'Red Variant',
        product_id: 'prod-1',
        product_name: 'Product A',
        product_supplier_link: null,
        product_photo_url: null,
        ordered_qty: 5,
        received_qty: null,
        unit_price_foreign: '17.50',
        unit_price_base: null,
        discounted_unit_price_foreign: null,
        discounted_unit_price_base: null,
        total_price_foreign: null,
        total_price_base: null,
        discounted_total_price_foreign: null,
        discounted_total_price_base: null,
        remarks: '',
        avg_sales: null,
        avg_sales_7d: null,
        stock_on_hand: 20,
        incoming_qty: 0,
        variant_values: {},
        last_currency: null,
        last_unit_price_foreign: null,
        shipping_per_unit_idr: null,
        delivery_per_unit_idr: null,
        commission_per_unit_idr: null,
        cogs_per_unit_idr: null,
        product_has_dimensions: null,
      },
    ],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(poWithItems))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  await waitFor(() => {
    expect(screen.getByTestId('currency-select-trigger')).toBeInTheDocument()
  })

  const currencyTrigger = screen.getByTestId('currency-select-trigger')
  await userEvent.click(currencyTrigger)

  const cnyOption = await screen.findByText('CNY (¥ Yuan)')
  await userEvent.click(cnyOption)

  await waitFor(() => {
    expect(vi.mocked(toast.warning)).toHaveBeenCalledWith('Currency changed — existing prices may be in the old currency')
  })
})



it('collapse_all_button_hides_item_rows_and_expand_all_restores_them', async () => {
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  const detail = {
    id: 'detail-c1',
    variant_id: 'var-c1',
    product_variant_name: 'Blue Variant',
    sku_variant_code: 'BLU-001',
    product_id: 'prod-c1',
    product_name: 'Collapsible Product',
    product_supplier_link: null,
    product_photo_url: null,
    ordered_qty: 5,
    received_qty: null,
    unit_price_foreign: '10.00',
    unit_price_base: 15000,
    discounted_unit_price_foreign: null,
    discounted_unit_price_base: null,
    total_price_foreign: '50.00',
    total_price_base: 75000,
    discounted_total_price_foreign: null,
    discounted_total_price_base: null,
    remarks: '',
    avg_sales: null,
    avg_sales_7d: null,
    stock_on_hand: 0,
    incoming_qty: 0,
    variant_values: {},
    last_unit_price_foreign: null,
    last_currency: null,
    cogs_per_unit_idr: null,
    shipping_per_unit_idr: null,
    delivery_per_unit_idr: null,
    commission_per_unit_idr: null,
  }
  const po = { ...basePo, status: 'DELIVERED', order_details: [detail] }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  renderPage()

  await waitFor(() => {
    expect(screen.getByText('Blue Variant')).toBeInTheDocument()
  })

  const collapseBtn = await screen.findByRole('button', { name: /collapse all/i })
  await userEvent.click(collapseBtn)

  await waitFor(() => {
    expect(screen.queryByText('Blue Variant')).not.toBeInTheDocument()
  })

  const expandBtn = screen.getByRole('button', { name: /expand all/i })
  await userEvent.click(expandBtn)

  await waitFor(() => {
    expect(screen.getByText('Blue Variant')).toBeInTheDocument()
  })
})

it('group_header_shows_unit_price_and_cogs_per_unit', async () => {
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  const detail = {
    id: 'detail-g1',
    variant_id: 'var-g1',
    product_variant_name: 'Red Variant',
    sku_variant_code: 'RED-001',
    product_id: 'prod-g1',
    product_name: 'Group Header Product',
    product_supplier_link: null,
    product_photo_url: null,
    ordered_qty: 10,
    received_qty: 10,
    unit_price_foreign: '10.00',
    unit_price_base: 15000,
    discounted_unit_price_foreign: null,
    discounted_unit_price_base: null,
    total_price_foreign: '100.00',
    total_price_base: 150000,
    discounted_total_price_foreign: null,
    discounted_total_price_base: null,
    remarks: '',
    avg_sales: null,
    avg_sales_7d: null,
    stock_on_hand: 0,
    incoming_qty: 0,
    variant_values: {},
    last_unit_price_foreign: null,
    last_currency: null,
    shipping_per_unit_idr: 500,
    delivery_per_unit_idr: 0,
    commission_per_unit_idr: 0,
    cogs_per_unit_idr: 15500,
  }
  const po = { ...basePo, status: 'DELIVERED', order_details: [detail] }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  renderPage()

  await waitFor(() => {
    const cogsMatches = screen.getAllByText(/15\.500/)
    expect(cogsMatches.length).toBeGreaterThanOrEqual(1)
    const priceMatches = screen.getAllByText(/10,00/)
    expect(priceMatches.length).toBeGreaterThanOrEqual(1)
  })
})

describe('private purchase-order files', () => {
  const { createObjectURL } = registerBrowserBlobServer('attachment-test-token')

  it('downloads each private purchase-order attachment using the signed-in API session', async () => {
    const path = '/purchase-order/00000000-0000-4000-8000-000000000001/file/'
    const fields = [
      ['purchase_order_invoice_file', 'PO Invoice'],
      ['delivery_order_file', 'Delivery Order'],
      ['delivery_order_invoice_file', 'DO Invoice'],
      ['packing_list_file', 'Packing List'],
    ] as const
    const po = {
      ...basePo,
      ...Object.fromEntries(fields.map(([field]) => [field, `${path}${field}/`])),
    }
    vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
    vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

    const requests: Request[] = []
    const downloads: { url: string; filename: string }[] = []
    createObjectURL.mockReturnValue('blob:po-attachment')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ url: this.href, filename: this.download })
    })
    server.use(http.get(`${apiBaseUrl}${path}:field/`, ({ request, params }) => {
      requests.push(request)
      const headers = new Headers({ 'Content-Type': 'application/pdf' })
      if (params.field === 'purchase_order_invoice_file') {
        headers.set('Content-Disposition', "attachment; filename*=utf-8''r%C3%A9sum%C3%A9.pdf")
        headers.set('Access-Control-Expose-Headers', 'Content-Disposition')
      }
      return new HttpResponse(new Uint8Array([1, 2, 3]), { headers })
    }))

    try {
      renderPage()
      expect(requests).toHaveLength(0)
      for (const [field, label] of fields) {
        await userEvent.click(screen.getByRole('button', { name: `Download ${label}` }))
        const filename = field === 'purchase_order_invoice_file' ? 'résumé.pdf' : `${label}.pdf`
        await waitFor(() => expect(downloads.at(-1)).toEqual({ url: 'blob:po-attachment', filename }))
        expect(requests.at(-1)?.url).toBe(`${apiBaseUrl}${path}${field}/`)
        expect(requests.at(-1)?.headers.get('authorization')).toBe('Bearer attachment-test-token')
        expect(createObjectURL.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'application/pdf', size: 3 })
      }
      expect(requests).toHaveLength(fields.length)
    } finally {
      click.mockRestore()
    }
  })

  it('keeps signed attachment links direct and reports an unavailable private file', async () => {
    const path = '/purchase-order/00000000-0000-4000-8000-000000000001/file/'
    const signedUrl = `https://assets.example${path}delivery_order_file/?signature=signed`
    vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
      ...basePo,
      purchase_order_invoice_file: `${path}purchase_order_invoice_file/`,
      delivery_order_file: signedUrl,
    }))
    vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

    server.use(http.get(`${apiBaseUrl}${path}purchase_order_invoice_file/`, () => new HttpResponse(null, { status: 404 })))

    renderPage()
    const link = screen.getByRole('link', { name: 'View' })
    expect(link).toHaveAttribute('href', signedUrl)
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getAllByText('Not uploaded')).toHaveLength(2)
    const download = screen.getByRole('button', { name: 'Download PO Invoice' })
    await userEvent.click(download)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to download PO Invoice'))
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(download).toBeEnabled()
  })

  it('shows a variant image returned as a relative protected URL', async () => {
    const path = '/product/00000000-0000-4000-8000-000000000001/photo-proxy/'
    const url = `${path}?source=variant&id=00000000-0000-4000-8000-000000000002`
    vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
      ...basePo,
      order_details: [{ ...commissionDetail, product_photo_url: url }],
    }))
    vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

    createObjectURL.mockReturnValue('blob:variant-photo')
    const requests: Request[] = []
    server.use(http.get(`${apiBaseUrl}${path}`, ({ request }) => {
      requests.push(request)
      return new HttpResponse(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } })
    }))

    const { unmount } = renderPage()
    try {
      await waitFor(() => {
        expect(screen.getByAltText('Commission Product')).toHaveAttribute('src', 'blob:variant-photo')
        expect(screen.getByAltText('')).toHaveAttribute('src', 'blob:variant-photo')
      })
      expect(requests[0]?.url).toBe(`${apiBaseUrl}${url}`)
      for (const request of requests) expect(request.headers.get('authorization')).toBe('Bearer attachment-test-token')
    } finally {
      unmount()
    }
  })

  it('keeps upload available and retries a group photo without collapsing the order items', async () => {
    const path = '/product/00000000-0000-4000-8000-000000000001/photo-proxy/'
    vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
      ...basePo,
      order_details: [{ ...commissionDetail, product_photo_url: `${path}?source=product` }],
    }))
    vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
    server.use(http.get(`${apiBaseUrl}${path}`, () => new HttpResponse(null, { status: 404 })))

    renderPage()
    const [groupRetry, variantRetry] = await screen.findAllByRole('button', { name: 'Retry' })
    expect(variantRetry.closest('label')).toBeNull()
    const upload = screen.getByLabelText<HTMLInputElement>('Upload photo for Commission Variant')
    expect(upload).toHaveAttribute('type', 'file')
    expect(upload.labels).toHaveLength(1)

    await userEvent.click(groupRetry)
    expect(screen.getByText('Commission Variant')).toBeVisible()
  })
})

it('COMPLETED PO with empty file field shows Upload button', async () => {
  mockIsStaff = true
  const po = {
    ...basePo,
    status: 'COMPLETED',
    editable_fields: {
      header: ['note', 'has_discount', 'purchase_order_invoice_file', 'delivery_order_file', 'delivery_order_invoice_file', 'packing_list_file'],
      order_detail: [],
    },
    purchase_order_invoice_file: null,
    delivery_order_file: 'https://example.com/do.pdf',
    delivery_order_invoice_file: 'https://example.com/doi.pdf',
    packing_list_file: 'https://example.com/pl.pdf',
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))

  await waitFor(() => {
    expect(screen.getByText('Upload')).toBeInTheDocument()
  })
})

it('COMPLETED PO with all files present shows no Upload or Replace', async () => {
  mockIsStaff = true
  const po = {
    ...basePo,
    status: 'COMPLETED',
    editable_fields: {
      header: ['note', 'has_discount', 'purchase_order_invoice_file', 'delivery_order_file', 'delivery_order_invoice_file', 'packing_list_file'],
      order_detail: [],
    },
    purchase_order_invoice_file: 'https://example.com/invoice.pdf',
    delivery_order_file: 'https://example.com/do.pdf',
    delivery_order_invoice_file: 'https://example.com/doi.pdf',
    packing_list_file: 'https://example.com/pl.pdf',
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))

  await waitFor(() => {
    expect(screen.queryByText('Upload')).not.toBeInTheDocument()
    expect(screen.queryByText('Replace')).not.toBeInTheDocument()
  })
})

it('non-COMPLETED PO with existing file still shows Replace button', async () => {
  mockIsStaff = true
  const po = {
    ...basePo,
    status: 'DELIVERED',
    editable_fields: {
      header: ['note', 'has_discount', 'purchase_order_invoice_file', 'delivery_order_file', 'delivery_order_invoice_file', 'packing_list_file'],
      order_detail: [],
    },
    purchase_order_invoice_file: 'https://example.com/invoice.pdf',
    delivery_order_file: null,
    delivery_order_invoice_file: null,
    packing_list_file: null,
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await userEvent.click(screen.getByRole('button', { name: /edit/i }))

  await waitFor(() => {
    expect(screen.getByText('Replace')).toBeInTheDocument()
  })
})

const commissionDetail = {
  id: 'detail-comm',
  variant_id: 'var-comm',
  product_variant_name: 'Commission Variant',
  product_id: 'prod-comm',
  product_name: 'Commission Product',
  product_supplier_link: null,
  product_photo_url: null,
  ordered_qty: 1,
  received_qty: null,
  unit_price_foreign: '1000.000',
  unit_price_base: 15000000,
  discounted_unit_price_foreign: null,
  discounted_unit_price_base: null,
  total_price_foreign: '1000.000',
  total_price_base: 15000000,
  discounted_total_price_foreign: null,
  discounted_total_price_base: null,
  remarks: '',
  avg_sales: null,
  avg_sales_7d: null,
  stock_on_hand: 0,
  incoming_qty: 0,
  variant_values: {},
}

it('keeps color groups independent and restores the saved quantity and price on cancel', async () => {
  mockIsStaff = true
  const red = {
    ...commissionDetail,
    product_name: 'Product A',
    product_variant_name: 'Red Variant',
    variant_values: { color: 'Red' },
    ordered_qty: 5,
    unit_price_foreign: '10',
    unit_price_base: 15000,
    total_price_foreign: '50.00',
    total_price_base: 75000,
  }
  const blue = {
    ...red,
    id: 'detail-blue',
    variant_id: 'var-blue',
    product_variant_name: 'Blue Variant',
    variant_values: { color: 'Blue' },
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo,
    editable_fields: { header: [], order_detail: ['ordered_qty', 'unit_price_foreign'] },
    order_details: [red, blue],
  }))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await userEvent.click(await screen.findByRole('button', { name: /edit/i }))
  await userEvent.click(screen.getByRole('combobox'))
  await userEvent.click(screen.getByRole('option', { name: 'Color' }))

  const redGroup = screen.getByText('Product A Red')
  expect(screen.getByText('Product A Blue')).toBeVisible()
  await userEvent.click(redGroup)
  expect(screen.queryByRole('row', { name: /red variant/i })).not.toBeInTheDocument()
  expect(screen.getByRole('row', { name: /blue variant/i })).toBeVisible()
  await userEvent.click(redGroup)

  const redRow = within(screen.getByRole('row', { name: /red variant/i }))
  const quantity = redRow.getByDisplayValue('5')
  const unitPrice = redRow.getByDisplayValue('10')
  await userEvent.clear(quantity)
  await userEvent.type(quantity, '3')
  await userEvent.clear(unitPrice)
  await userEvent.type(unitPrice, '8')
  expect(redRow.getByRole('cell', { name: '¥ 24,00' })).toBeVisible()

  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  const savedRedRow = within(screen.getByRole('row', { name: /red variant/i }))
  expect(savedRedRow.queryByRole('spinbutton')).not.toBeInTheDocument()
  expect(savedRedRow.getByRole('cell', { name: '¥ 50,00' })).toBeVisible()
})

it('live_commission_calculated_from_order_details_in_view_mode', async () => {
  const po = {
    ...basePo,
    has_discount: false,
    commission_fee_pct: 5,
    exchange_rate: '15000',
    commission_fee: 0,
    order_details: [{ ...commissionDetail, discounted_total_price_foreign: null }],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await waitFor(() => {
    expect(screen.getAllByText(/750\.000/).length).toBeGreaterThanOrEqual(1)
  })
})

it('live_commission_updates_when_commission_pct_changed_in_edit_mode', async () => {
  mockIsStaff = true
  const po = {
    ...basePo,
    has_discount: false,
    commission_fee_pct: 5,
    exchange_rate: '15000',
    commission_fee: 0,
    editable_fields: { header: ['commission_fee_pct', 'exchange_rate'], order_detail: [] },
    order_details: [{ ...commissionDetail, discounted_total_price_foreign: null }],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  const commissionLabel = await screen.findByText(/Commission %/i)
  const commissionPctInput = commissionLabel.closest('div')!.querySelector('input') as HTMLInputElement

  await userEvent.clear(commissionPctInput)
  await userEvent.type(commissionPctInput, '10')

  await waitFor(() => {
    expect(screen.getAllByText(/1\.500\.000/).length).toBeGreaterThanOrEqual(1)
  })
})

it('live_commission_updates_when_exchange_rate_changed_in_edit_mode', async () => {
  mockIsStaff = true
  const po = {
    ...basePo,
    has_discount: false,
    commission_fee_pct: 5,
    exchange_rate: '15000',
    commission_fee: 0,
    editable_fields: { header: ['commission_fee_pct', 'exchange_rate'], order_detail: [] },
    order_details: [{ ...commissionDetail, discounted_total_price_foreign: null }],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  const editButton = screen.getByRole('button', { name: /edit/i })
  await userEvent.click(editButton)

  const exchangeRateLabel = await screen.findByText(/Exchange Rate/i)
  const exchangeRateInput = exchangeRateLabel.closest('div')!.querySelector('input') as HTMLInputElement

  await userEvent.tripleClick(exchangeRateInput)
  await userEvent.type(exchangeRateInput, '20000')

  await waitFor(() => {
    expect(screen.getAllByText(/1\.000\.000/).length).toBeGreaterThanOrEqual(1)
  })
})

it('live_commission_falls_back_to_stored_when_pct_is_null', async () => {
  const po = {
    ...basePo,
    commission_fee_pct: null,
    commission_fee: 500_000,
    order_details: [],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await waitFor(() => {
    expect(screen.getAllByText(/500\.000/).length).toBeGreaterThanOrEqual(1)
  })
})

it('zero_commission_pct_shows_Rp_0_not_dash', async () => {
  const po = {
    ...basePo,
    has_discount: false,
    commission_fee_pct: 0,
    exchange_rate: '15000',
    commission_fee: 99_999,
    order_details: [{ ...commissionDetail, discounted_total_price_foreign: null }],
  }
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult(po))
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  await waitFor(() => {
    expect(screen.getByText('PO-001')).toBeInTheDocument()
  })

  await waitFor(() => {
    expect(screen.getAllByText(/Rp\s*0/).length).toBeGreaterThanOrEqual(1)
  })

  expect(screen.queryByText(/99\.999/)).not.toBeInTheDocument()
})

it('creating_mode_renders_order_items_table_and_added_items_appear', async () => {
  vi.mocked(useParams).mockReturnValue({ id: 'new' })
  // usePurchaseOrder is not called in creating mode; return idle result
  vi.mocked(usePurchaseOrder).mockReturnValue({ data: undefined, isLoading: false } as never)

  renderPage()

  // The "Order Items" section heading must be present in creating mode
  await waitFor(() => {
    expect(screen.getByText('Order Items')).toBeInTheDocument()
  })

  // The table header "Variant" column must render (proves table is mounted)
  expect(screen.getByText('Variant')).toBeInTheDocument()

  // Open AddItemModal and add one item
  const addItemBtn = screen.getByRole('button', { name: /add item/i })
  await userEvent.click(addItemBtn)

  expect(await screen.findByRole('dialog', { name: /add item/i })).toBeInTheDocument()

  // Select a variant via the mocked VariantSearchSelect (click fires onSelect)
  const variantSearchSelect = screen.getByTestId('variant-search-select')
  await userEvent.click(variantSearchSelect)

  // Confirm the modal — one item selected
  const confirmBtn = await screen.findByRole('button', { name: /add 1 item/i })
  await userEvent.click(confirmBtn)

  // Modal dismissed
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /add item/i })).not.toBeInTheDocument()
  })

  // The added item ("Product A" product name or "Red Variant") must now appear in the table
  await waitFor(() => {
    expect(screen.getByText('Product A')).toBeInTheDocument()
  })
})

it('shows error state when PO fetch fails', async () => {
  vi.mocked(usePurchaseOrder).mockReturnValue({ data: undefined, isLoading: false, isError: true, error: { status: 500, message: 'Server error' }, refetch: vi.fn() } as never)
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })

  renderPage()

  expect(await screen.findByText('Server error')).toBeInTheDocument()
})

it('shows loading while retrieving the order and an empty state when it is missing', () => {
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(queryLoading<PurchaseOrder>())
  const pending = renderPage()
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  pending.unmount()

  vi.mocked(usePurchaseOrder).mockReturnValue(queryPending<PurchaseOrder>())
  renderPage()
  expect(screen.getByText('Purchase order not found.')).toBeInTheDocument()
})

it('keeps the selected purchase invoice ready when saving fails and submits it again on retry', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(querySuccess({
    ...basePo, has_discount: false, editable_fields: { header: ['purchase_order_invoice_file'], order_detail: [] },
  }))
  const update = vi.fn<ReturnType<typeof useUpdatePurchaseOrder>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 0, message: 'Network error' })
    .mockResolvedValueOnce({})
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: update }))
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const invoice = new File(['invoice'], 'invoice.pdf', { type: 'application/pdf' })

  await user.upload(screen.getByLabelText('Upload'), invoice)
  expect(screen.getByText('✓ Ready')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Network error'))
  expect(screen.getByText('✓ Ready')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('button', { name: 'Edit' })

  expect(update).toHaveBeenCalledTimes(2)
  expect(update).toHaveBeenLastCalledWith({
    id: 'po-1', data: expect.objectContaining({ purchase_order_invoice_file: invoice }),
  })
})

it('dates the increased received quantity while leaving the prior receipt untouched', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, status: 'DELIVERED', editable_fields: { header: [], order_detail: ['received_qty'] },
    order_details: [
      { ...commissionDetail, id: 'receipt-1', product_variant_name: 'New Batch', received_qty: 2 },
      { ...commissionDetail, id: 'receipt-2', product_variant_name: 'Prior Batch', received_qty: 4 },
    ],
  }))
  const update = vi.fn<ReturnType<typeof useUpdatePurchaseOrder>['mutateAsync']>().mockResolvedValue({})
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: update }))
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Edit' }))

  fireEvent.change(screen.getByRole('spinbutton', { name: 'Received qty for New Batch' }), { target: { value: '5' } })
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Received Date'), { target: { value: '2026-05-12' } })
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(update).toHaveBeenCalledWith({ id: 'po-1', data: {
    has_discount: false,
    order_details: [
      { id: 'receipt-1', received_qty: '5', received_date: '2026-05-12' },
      { id: 'receipt-2', received_qty: '4' },
    ],
  } })
})

it('asks for a batch date when a remarks-only save will book pending units', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, status: 'DELIVERED', editable_fields: { header: [], order_detail: ['remarks'] },
    order_details: [{ ...commissionDetail, id: 'receipt-1', received_qty: 5, updated_qty: 2 }],
  }))
  const update = vi.fn<ReturnType<typeof useUpdatePurchaseOrder>['mutateAsync']>().mockResolvedValue({})
  vi.mocked(useUpdatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: update }))
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Edit' }))

  fireEvent.change(screen.getByPlaceholderText('Remarks...'), { target: { value: 'Count verified' } })
  const save = screen.getByRole('button', { name: 'Save' })
  expect(save).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Received Date'), { target: { value: '2026-05-12' } })
  await user.click(save)

  expect(update).toHaveBeenCalledWith({ id: 'po-1', data: {
    has_discount: false,
    order_details: [{ id: 'receipt-1', remarks: 'Count verified', received_date: '2026-05-12' }],
  } })
})

it('shows the created line once, in view mode, after moving from /new to the new order', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  vi.mocked(useParams).mockImplementation(actual.useParams)
  vi.mocked(useWarehouses).mockReturnValue(querySuccess({ results: [{ id: 'w1', name: 'Warehouse 1' }] }) as never)
  const createdPo = {
    ...basePo, id: 'po-9',
    order_details: [{
      id: 'detail-1', variant_id: 'v1', product_variant_name: 'Red Variant (RED-001)', product_id: 'prod-1',
      product_name: 'Product A', ordered_qty: 2, received_qty: null, unit_price_foreign: '10.00', variant_values: {},
    }],
  }
  vi.mocked(usePurchaseOrder).mockImplementation(id => hookResult(id === 'po-9' ? createdPo : undefined))
  const create = vi.fn().mockResolvedValue({ id: 'po-9' })
  vi.mocked(useCreatePurchaseOrder).mockReturnValue(idleMutation({ mutateAsync: create }))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/purchasing/orders/new']}>
        <Routes><Route path="/purchasing/orders/:id" element={<PurchaseOrderDetailPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  await user.click(screen.getByTestId('warehouse-select-trigger'))
  await user.click(screen.getByRole('option', { name: 'Warehouse 1' }))
  await user.click(screen.getByRole('button', { name: /^add item$/i }))
  const dialog = within(await screen.findByRole('dialog', { name: /add items/i }))
  await user.click(dialog.getByTestId('variant-search-select'))
  await user.type(numberField(dialog.getByText(/^Qty/)), '2')
  await user.type(numberField(dialog.getByText(/^Unit Price/)), '10')
  await user.click(dialog.getByRole('button', { name: /add 1 item/i }))
  await user.click(screen.getByRole('button', { name: 'Create PO' }))

  expect(await screen.findByText('PO-001')).toBeInTheDocument()
  expect(create).toHaveBeenCalledTimes(1)
  expect(screen.getAllByText(/Red Variant/)).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

it('says that Received Date is required while it blocks Save', async () => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, status: 'DELIVERED', editable_fields: { header: [], order_detail: ['received_qty'] },
    order_details: [{ ...commissionDetail, id: 'receipt-1', product_variant_name: 'New Batch', received_qty: 0 }],
  }))
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Received qty for New Batch' }), { target: { value: '10' } })

  const date = screen.getByLabelText('Received Date')
  expect(date).toHaveAttribute('aria-invalid', 'true')
  expect(date).toHaveAccessibleDescription('Received Date is required.')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

  fireEvent.change(date, { target: { value: '2026-05-12' } })
  expect(screen.queryByText('Received Date is required.')).not.toBeInTheDocument()
})

it.each([
  ['ORDERED', ['ordered_qty'], 1],
  ['DRAFT', ['ordered_qty', 'unit_price_foreign'], 0],
] as const)('explains a locked unit price on an %s order in edit mode', async (status, fields, shown) => {
  const user = userEvent.setup()
  mockIsStaff = true
  vi.mocked(useParams).mockReturnValue({ id: 'po-1' })
  vi.mocked(usePurchaseOrder).mockReturnValue(hookResult({
    ...basePo, status, editable_fields: { header: [], order_detail: [...fields] },
    order_details: [{ ...commissionDetail, id: 'line-1' }],
  }))
  renderPage()
  const reason = 'Unit price can only be changed in Draft.'
  expect(screen.queryByText(reason)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.queryAllByText(reason)).toHaveLength(shown)
})
