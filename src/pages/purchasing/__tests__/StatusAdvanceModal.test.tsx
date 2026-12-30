import { render, screen, fireEvent } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { vi, it, expect, describe, afterEach, type MockInstance } from "vitest"
import { StatusAdvanceModal } from "../StatusAdvanceModal"
import { updatePurchaseOrder } from "../../../api/purchasing"
import { normalizeError } from "../../../lib/errors"
import { http } from "../../../lib/http"
import { toast } from "../../../lib/toast"
import type { PurchaseOrder, PurchaseOrderDetail, POStatus } from "../../../types/purchasing"

const mockCheckMutate = vi.fn()
const mockUpdateMutateAsync = vi.fn()
let mockCheckPending = false
let mockUpdatePending = false
afterEach(() => { mockCheckPending = false; mockUpdatePending = false })
let mockCheckResult: { can_transition: boolean; target_status: POStatus; missing_fields: { field: string; label: string; section: string; message: string }[]; short_receipts?: { detail_id: string; shortfall_amount: string }[] }

vi.mock("../../../hooks/api/usePurchasing", () => ({
  useCheckPOTransition: () => ({
    mutate: mockCheckMutate,
    data: mockCheckResult,
    isPending: mockCheckPending,
  }),
  useUpdatePurchaseOrder: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: mockUpdatePending,
  }),
}))

const mockRefetchSuppliers = vi.fn()
const loadedSuppliers = { data: [{ id: "s1", name: "Alpha" }, { id: "s2", name: "Beta" }], isLoading: false, isError: false }
let mockSupplierQuery: { data: unknown; isLoading: boolean; isError: boolean; error?: unknown } = loadedSuppliers
afterEach(() => { mockSupplierQuery = loadedSuppliers })
vi.mock("../../../hooks/api/inventory", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../hooks/api/inventory")>(),
  useActiveSuppliers: () => ({ ...mockSupplierQuery, refetch: mockRefetchSuppliers }),
}))

vi.mock("../../../lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

const mockPO: PurchaseOrder = {
  id: "01ABC",
  company: "c1",
  warehouse: "w1",
  warehouse_name: "Main WH",
  company_name: "Test Co",
  purchase_order_number: "PO-2026-001",
  status: "ORDERED",
  next_status: "SHIPPED",
  supplier_name: "Test Supplier",
  supplier_id: null,
  forwarder_name: "Test Forwarder",
  shop_services: "Taobao",
  commission_fee_pct: 5,
  commission_fee: 250000,
  commission_fee_rmb: "150.000",
  delivery_fee: "300.000",
  delivery_fee_idr: 675000000,
  currency: "CNY",
  exchange_rate: "2250.000",
  cbm: "1.500",
  weight: "5.000",
  shipping_fee_per_cbm: 3000000,
  shipping_fee: 4500000,
  total_ordered_qty: 10,
  total_received_qty: 0,
  total_item_amount: 4950000,
  total_order_amount: 5200000,
  total_amount: 5000000,
  procure_amount: 4750000,
  refund_amount: null,
  cost_ratio_cogs: 12.5,
  forecast_shipping_fee_per_cbm: null,
  shipping_per_qty: 25000,
  invoice_number: "INV-001",
  invoice_date: "2026-05-01",
  delivery_order_number: null,
  delivery_date: null,
  forecast_delivery_date: null,
  forecast_cbm: null,
  forecast_shipping_fee: null,
  purchase_order_invoice_file: "https://example.com/invoice.pdf",
  delivery_order_file: null,
  delivery_order_invoice_file: null,
  packing_list_file: null,
  note: null,
  has_discount: false,
  editable_fields: {
    header: [],
    order_detail: [],
  },
  status_history: [],
  cdate: "2026-05-01T00:00:00Z",
  udate: "2026-05-01T00:00:00Z",
}

function makeDetail(overrides: Partial<PurchaseOrderDetail> & { id: string }): PurchaseOrderDetail {
  return {
    variant_id: overrides.id,
    product_variant_name: `Variant ${overrides.id}`,
    sku_variant_code: undefined,
    product_id: "p1",
    product_name: "Product",
    product_supplier_link: null,
    product_photo_url: null,
    ordered_qty: 10,
    received_qty: 10,
    unit_price_foreign: null,
    unit_price_base: null,
    discounted_unit_price_foreign: null,
    discounted_unit_price_base: null,
    total_price_foreign: null,
    total_price_base: null,
    discounted_total_price_foreign: null,
    discounted_total_price_base: null,
    remarks: "",
    avg_sales: null,
    avg_sales_7d: null,
    stock_on_hand: 0,
    incoming_qty: 0,
    variant_values: {},
    last_unit_price_foreign: null,
    last_currency: null,
    last_discounted_unit_price_foreign: null,
    shipping_per_unit_idr: null,
    delivery_per_unit_idr: null,
    commission_per_unit_idr: null,
    cogs_per_unit_idr: null,
    product_has_dimensions: null,
    product_dim1_key: null,
    ...overrides,
  }
}

function renderModal(open = true, targetStatus: POStatus = "SHIPPED", po: PurchaseOrder = mockPO) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <StatusAdvanceModal
        open={open}
        onClose={vi.fn()}
        po={po}
        targetStatus={targetStatus}
      />
    </QueryClientProvider>,
  )
}

it("renders target status in modal title", () => {
  mockCheckResult = { can_transition: true, target_status: "SHIPPED", missing_fields: [] }
  renderModal()
  expect(screen.getByText("Advance to SHIPPED")).toBeInTheDocument()
})

it("shows green checkmark for present fields", () => {
  mockCheckResult = { can_transition: true, target_status: "SHIPPED", missing_fields: [] }
  renderModal()
  const checks = screen.getAllByTestId("check-icon")
  expect(checks.length).toBeGreaterThan(0)
  const xIcons = screen.queryAllByTestId("x-icon")
  expect(xIcons.length).toBe(0)
})

it("shows red indicator for missing fields with editable input", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "SHIPPED",
    missing_fields: [{ field: "delivery_order_number", label: "Delivery Order No.", section: "Logistics & Dates", message: "Delivery order no. is required when moving to SHIPPED." }],
  }
  renderModal()
  expect(screen.getByText("Delivery Order No.")).toBeInTheDocument()
  expect(screen.getByPlaceholderText("Delivery Order No.")).toBeInTheDocument()
})

it("Confirm button disabled when can_transition is false and no values filled", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "SHIPPED",
    missing_fields: [{ field: "delivery_order_number", label: "Delivery Order No.", section: "Logistics & Dates", message: "Delivery order no. is required." }],
  }
  renderModal()
  const confirmBtn = screen.getByRole("button", { name: /confirm/i })
  expect(confirmBtn).toBeDisabled()
})

it("Confirm button enabled when can_transition is true", () => {
  mockCheckResult = { can_transition: true, target_status: "SHIPPED", missing_fields: [] }
  renderModal()
  const confirmBtn = screen.getByRole("button", { name: /confirm/i })
  expect(confirmBtn).not.toBeDisabled()
})

it("renders editable input for missing field", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "SHIPPED",
    missing_fields: [{ field: "delivery_order_number", label: "Delivery Order No.", section: "Logistics & Dates", message: "Delivery order no. is required." }],
  }
  renderModal()
  const input = screen.getByPlaceholderText("Delivery Order No.")
  expect(input).toBeInTheDocument()
  expect(input).toHaveAttribute("type", "text")
})

it("Confirm button enabled after filling missing fields", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "SHIPPED",
    missing_fields: [{ field: "delivery_order_number", label: "Delivery Order No.", section: "Logistics & Dates", message: "Delivery order no. is required." }],
  }
  renderModal()
  const confirmBtn = screen.getByRole("button", { name: /confirm/i })
  expect(confirmBtn).toBeDisabled()
  const input = screen.getByPlaceholderText("Delivery Order No.")
  fireEvent.change(input, { target: { value: "DO-001" } })
  expect(confirmBtn).not.toBeDisabled()
})

const poWithoutCurrency: PurchaseOrder = { ...mockPO, currency: null }

it("renders currency select for ORDERED target status", () => {
  mockCheckResult = { can_transition: true, target_status: "ORDERED", missing_fields: [] }
  renderModal(true, "ORDERED")
  expect(screen.getByTestId("currency-select-trigger")).toBeInTheDocument()
})

it("shows red indicator for missing currency reported by check_transition", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "ORDERED",
    missing_fields: [{ field: "currency", label: "Currency", section: "Financial Setup", message: "Currency is required when moving to ORDERED." }],
  }
  renderModal(true, "ORDERED", poWithoutCurrency)
  expect(screen.getByText("Currency")).toBeInTheDocument()
  expect(screen.getAllByTestId("x-icon").length).toBeGreaterThan(0)
})

it("Confirm button disabled until a currency is chosen for ORDERED", () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "ORDERED",
    missing_fields: [{ field: "currency", label: "Currency", section: "Financial Setup", message: "Currency is required when moving to ORDERED." }],
  }
  renderModal(true, "ORDERED", poWithoutCurrency)
  const confirmBtn = screen.getByRole("button", { name: /confirm/i })
  expect(confirmBtn).toBeDisabled()
})

it("Confirm button enabled after selecting a currency for ORDERED", async () => {
  mockCheckResult = {
    can_transition: false,
    target_status: "ORDERED",
    missing_fields: [{ field: "currency", label: "Currency", section: "Financial Setup", message: "Currency is required when moving to ORDERED." }],
  }
  renderModal(true, "ORDERED", poWithoutCurrency)
  const confirmBtn = screen.getByRole("button", { name: /confirm/i })
  expect(confirmBtn).toBeDisabled()

  const currencyTrigger = screen.getByTestId("currency-select-trigger")
  await userEvent.click(currencyTrigger)
  const cnyOption = await screen.findByText("CNY (¥ Yuan)")
  await userEvent.click(cnyOption)

  expect(confirmBtn).not.toBeDisabled()
})

describe("COMPLETED transition — editable received qty", () => {
  it("displays a large shortfall without losing cents", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [{ detail_id: "d1", shortfall_amount: "9999999999999999.99" }] }
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1", received_qty: 8, remarks: "Missing" })],
    })
    expect(screen.getByText(/9\.999\.999\.999\.999\.999,99/)).toBeInTheDocument()
  })

  it("uses the latest preview amount when the credit amount was not edited", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [{ detail_id: "d1", shortfall_amount: "25.00" }] }
    mockUpdateMutateAsync.mockClear().mockResolvedValue({})
    const po = { ...mockPO, status: "DELIVERED" as const, order_details: [makeDetail({ id: "d1", received_qty: 8, remarks: "Missing" })] }
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const modal = () => <QueryClientProvider client={qc}><StatusAdvanceModal open onClose={vi.fn()} po={po} targetStatus="COMPLETED" /></QueryClientProvider>
    const { rerender } = render(modal())
    await userEvent.selectOptions(screen.getByLabelText("Resolution for Variant d1"), "CREDIT")
    mockCheckResult = { ...mockCheckResult, short_receipts: [{ detail_id: "d1", shortfall_amount: "15.00" }] }
    rerender(modal())
    expect(screen.getByLabelText("Credit amount for Variant d1")).toHaveValue("15.00")
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }))
    expect(mockUpdateMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ short_receipts: [{ detail_id: "d1", resolution: "CREDIT", credit_amount: "15.00" }] }) }))
  })

  it("keeps quantities editable while a completion preview is pending", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockCheckPending = true
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1", received_qty: 8 })],
    })
    expect(screen.getByDisplayValue("8")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /confirm/i })).toBeDisabled()
    mockCheckPending = false
  })

  it("blocks completion and offers retry when the preview has no short receipt data", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [] }
    mockCheckMutate.mockClear()
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1" })],
    })

    expect(screen.getByRole("button", { name: /confirm/i })).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: /retry/i }))
    expect(mockCheckMutate).toHaveBeenCalledTimes(2)
  })

  it("requires a short receipt choice and sends the edited credit amount", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [{ detail_id: "d1", shortfall_amount: "25.00" }] }
    mockUpdateMutateAsync.mockClear().mockResolvedValue({})
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1", received_qty: 8, remarks: "Missing" })],
    })

    const confirm = screen.getByRole("button", { name: /confirm/i })
    expect(confirm).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText("Resolution for Variant d1"), "CREDIT")
    const amount = screen.getByLabelText("Credit amount for Variant d1")
    expect(amount).toHaveValue("25.00")
    await userEvent.clear(amount)
    await userEvent.type(amount, "30.00")
    await userEvent.click(confirm)
    expect(mockUpdateMutateAsync).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ short_receipts: [{ detail_id: "d1", resolution: "CREDIT", credit_amount: "30.00" }] }),
    }))
  })

  it("preserves the credit choice when the server rejects short receipts", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [{ detail_id: "d1", shortfall_amount: "25.00" }] }
    mockUpdateMutateAsync.mockRejectedValueOnce({ message: "Invalid", fieldErrors: { short_receipts: "Credit rejected" } })
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1", received_qty: 8, remarks: "Missing" })],
    })
    await userEvent.selectOptions(screen.getByLabelText("Resolution for Variant d1"), "CREDIT")
    const amount = screen.getByLabelText("Credit amount for Variant d1")
    await userEvent.clear(amount)
    await userEvent.type(amount, "30.00")
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }))
    expect(toast.error).toHaveBeenCalledWith("Credit rejected")
    expect(screen.getByLabelText("Credit amount for Variant d1")).toHaveValue("30.00")
  })

  it("previews the proposed cumulative receipt after quantity changes", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockCheckMutate.mockClear()
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1", received_qty: 8 })],
    })

    fireEvent.change(screen.getByDisplayValue("8"), { target: { value: "9" } })

    expect(mockCheckMutate).toHaveBeenLastCalledWith(expect.objectContaining({
      id: mockPO.id, status: "COMPLETED", order_details: [{ id: "d1", received_qty: 9 }],
    }))
  })

  it("defaults to showing only rows where received qty differs from ordered qty, with a Show all control", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [
        makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8 }),
        makeDetail({ id: "d2", ordered_qty: 5, received_qty: 5 }),
      ],
    }
    renderModal(true, "COMPLETED", po)

    expect(screen.getByText("Variant d1")).toBeInTheDocument()
    expect(screen.queryByText("Variant d2")).not.toBeInTheDocument()

    fireEvent.click(screen.getByText("Show all 2 items"))
    expect(screen.getByText("Variant d2")).toBeInTheDocument()
  })

  it("renders every row directly, with no Show all toggle, once flagged rows exceed 20", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const flagged = Array.from({ length: 21 }, (_, i) =>
      makeDetail({ id: `f${i}`, ordered_qty: 10, received_qty: 5 }),
    )
    const matched = makeDetail({ id: "m1", ordered_qty: 3, received_qty: 3 })
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [...flagged, matched],
    }
    renderModal(true, "COMPLETED", po)

    expect(screen.getByText("Variant m1")).toBeInTheDocument()
    expect(screen.queryByText(/Show all/)).not.toBeInTheDocument()
  })

  it("recomputes the discrepancy warning live as qty is edited", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 10 })],
    }
    renderModal(true, "COMPLETED", po)

    expect(screen.queryByText(/Warning/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByText("Show all 1 items"))
    const input = screen.getByDisplayValue("10")
    fireEvent.change(input, { target: { value: "7" } })

    expect(screen.getByText(/Warning/)).toBeInTheDocument()
    expect(screen.getByText(/Variant d1: received 7 of 10/)).toBeInTheDocument()
  })

  it("shows a distinct over-receipt warning (not the under-receipt one) when an item is over-received", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [
        makeDetail({ id: "d1", ordered_qty: 10, received_qty: 10, remarks: "" }),
        makeDetail({ id: "d2", ordered_qty: 5, received_qty: 5 }),
      ],
    }
    renderModal(true, "COMPLETED", po)

    fireEvent.click(screen.getByText("Show all 2 items"))
    const input = screen.getByDisplayValue("10")
    fireEvent.change(input, { target: { value: "12" } })

    expect(screen.getByText(/greater than ordered qty/)).toBeInTheDocument()
    expect(screen.queryByText(/less than ordered qty/)).not.toBeInTheDocument()
    expect(screen.getByText(/Variant d1: received 12 of 10/)).toBeInTheDocument()
  })

  it("does not show a warning for an over-receipt row's remarks-satisfied confirm-anyway line while remarks is still unresolved", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 40, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)

    expect(screen.getByText(/greater than ordered qty/)).toBeInTheDocument()
    expect(screen.queryByText(/You can still confirm/)).not.toBeInTheDocument()

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).toBeDisabled()
  })

  it("shows the confirm-anyway reassurance for an over-receipt row once its remarks is filled", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 40, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)

    fireEvent.change(screen.getByPlaceholderText("Remarks..."), { target: { value: "Extra units from supplier" } })

    expect(screen.getByText(/You can still confirm/)).toBeInTheDocument()
    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).not.toBeDisabled()
  })

  it("shows no warning at all for a row whose received qty matches ordered qty", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 10 })],
    }
    renderModal(true, "COMPLETED", po)

    expect(screen.queryByText(/Warning/)).not.toBeInTheDocument()
  })

  it("dates previously entered stock when advancing to Delivered", async () => {
    mockCheckResult = { can_transition: true, target_status: "DELIVERED", missing_fields: [] }
    mockUpdateMutateAsync.mockClear().mockResolvedValue({})
    renderModal(true, "DELIVERED", {
      ...mockPO, status: "SHIPPED", order_details: [
        makeDetail({ id: "undated", received_qty: 5, updated_qty: 2 }),
        makeDetail({ id: "dated", received_qty: 3, updated_qty: 0, received_date: "2026-05-10" }),
        makeDetail({ id: "counted", received_qty: 4, updated_qty: 4 }),
      ],
    })

    const confirm = screen.getByRole("button", { name: /confirm/i })
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Received Date"), { target: { value: "2026-05-15" } })
    await userEvent.click(confirm)

    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
      id: mockPO.id,
      data: expect.objectContaining({
        status: "DELIVERED",
        order_details: [
          { id: "undated", received_qty: 5, received_date: "2026-05-15" },
          { id: "dated", received_qty: 3, received_date: "2026-05-10" },
        ],
      }),
    })
  })

  it("sends the new receipt batch date and the zero actual freight bill on completion", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockResolvedValue({})
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8 })],
    }
    renderModal(true, "COMPLETED", po)

    const input = screen.getByDisplayValue("8")
    fireEvent.change(input, { target: { value: "10" } })

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Received Date"), { target: { value: "2026-05-15" } })
    fireEvent.change(screen.getByLabelText("Actual Freight (IDR)"), { target: { value: "-1" } })
    expect(await screen.findByText(/Enter zero or a positive amount/)).toBeInTheDocument()
    expect(confirmBtn).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Actual Freight (IDR)"), { target: { value: "0" } })
    await userEvent.click(confirmBtn)

    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
      id: po.id,
      data: expect.objectContaining({
        status: "COMPLETED",
        order_details: [{ id: "d1", received_qty: 10, received_date: "2026-05-15" }],
        actual_shipping_fee: "0",
      }),
    })
  })

  it("omits blank actual freight and receipt dates when no stock arrives", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockClear().mockResolvedValue({})
    renderModal(true, "COMPLETED", {
      ...mockPO, status: "DELIVERED", order_details: [makeDetail({ id: "d1" })],
    })

    expect(screen.getByText(/Estimated Freight.*4\.500\.000/)).toBeInTheDocument()
    expect(screen.getByLabelText("Actual Freight (IDR)")).toHaveValue(null)
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }))

    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({ id: mockPO.id, data: { status: "COMPLETED", short_receipts: [] } })
  })
})

describe("COMPLETED transition — remarks for qty discrepancy", () => {
  it("renders a remarks input for every row, including the row where received qty matches ordered qty", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8 }), makeDetail({ id: "d2", ordered_qty: 5, received_qty: 5 })],
    }
    renderModal(true, "COMPLETED", po)
    fireEvent.click(screen.getByText("Show all 2 items"))

    expect(screen.queryAllByPlaceholderText("Remarks...")).toHaveLength(2)
  })

  it("does not block Confirm when a non-discrepant row's remarks is left empty", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 5, received_qty: 5, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)
    fireEvent.click(screen.getByText("Show all 1 items"))

    expect(screen.getByPlaceholderText("Remarks...")).toBeInTheDocument()

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).not.toBeDisabled()
  })

  it("renders a remarks input for an under-receipt row and gates Confirm until it is filled", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)

    const remarksInput = screen.getByPlaceholderText("Remarks...")
    expect(remarksInput).toBeInTheDocument()

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).toBeDisabled()

    fireEvent.change(remarksInput, { target: { value: "Short shipped by supplier" } })
    expect(confirmBtn).not.toBeDisabled()
  })

  it("gates Confirm on remarks for an over-receipt row (not just under-receipt)", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 10, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)
    fireEvent.click(screen.getByText("Show all 1 items"))

    const remarksInput = screen.getByPlaceholderText("Remarks...")
    expect(remarksInput).toBeInTheDocument()

    const confirmBtnBefore = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtnBefore).not.toBeDisabled()

    const qtyInput = screen.getByDisplayValue("10")
    fireEvent.change(qtyInput, { target: { value: "12" } })

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).toBeDisabled()
  })

  it("does not require a fresh remarks entry when the row's already-stored remarks is non-empty", () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8, remarks: "Already noted last week" })],
    }
    renderModal(true, "COMPLETED", po)

    const remarksInput = screen.getByPlaceholderText("Remarks...") as HTMLInputElement
    expect(remarksInput.value).toBe("Already noted last week")

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    expect(confirmBtn).not.toBeDisabled()
  })

  it("includes remarks in the order_details payload alongside received_qty on confirm", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockResolvedValue({})
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)

    const remarksInput = screen.getByPlaceholderText("Remarks...")
    fireEvent.change(remarksInput, { target: { value: "Box damaged in transit" } })

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    await userEvent.click(confirmBtn)

    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
      id: po.id,
      data: expect.objectContaining({
        status: "COMPLETED",
        order_details: [{ id: "d1", remarks: "Box damaged in transit" }],
      }),
    })
  })

  it("sends both received_qty and remarks when both are edited for a discrepant row", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockResolvedValue({})
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 10, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)
    fireEvent.click(screen.getByText("Show all 1 items"))

    const qtyInput = screen.getByDisplayValue("10")
    fireEvent.change(qtyInput, { target: { value: "7" } })

    const remarksInput = screen.getByPlaceholderText("Remarks...")
    fireEvent.change(remarksInput, { target: { value: "Partial delivery" } })

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    await userEvent.click(confirmBtn)

    expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
      id: po.id,
      data: expect.objectContaining({
        status: "COMPLETED",
        order_details: [{ id: "d1", received_qty: 7, remarks: "Partial delivery" }],
      }),
    })
  })

  it("surfaces the real backend field error if a remarks-missing submission somehow reaches the server", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockRejectedValue({
      status: 400,
      message: "Validation failed.",
      fieldErrors: {
        order_details: "Remarks is required for Variant d1 when moving to COMPLETED status with partial delivery (received_qty: 8, ordered_qty: 10).",
      },
    })
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 10, received_qty: 8, remarks: "already there" })],
    }
    renderModal(true, "COMPLETED", po)

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    await userEvent.click(confirmBtn)

    expect(vi.mocked(toast).error).toHaveBeenCalledWith(
      "Remarks is required for Variant d1 when moving to COMPLETED status with partial delivery (received_qty: 8, ordered_qty: 10).",
    )
  })
})

describe("Confirm error handling — surfaces normalized ApiError", () => {
  it("toasts the order_details field error over the generic message when fieldErrors is present", async () => {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockRejectedValue({
      status: 400,
      message: "Validation failed.",
      fieldErrors: {
        order_details:
          "Remarks is required for Black/M when moving to COMPLETED status with partial delivery (received_qty: 4, ordered_qty: 20).",
      },
    })
    const po: PurchaseOrder = {
      ...mockPO,
      status: "DELIVERED",
      order_details: [makeDetail({ id: "d1", ordered_qty: 20, received_qty: 4, remarks: "" })],
    }
    renderModal(true, "COMPLETED", po)

    // Fill remarks so the new client-side gate doesn't block the click before this
    // fallback (real-backend-error) path can be exercised.
    fireEvent.change(screen.getByPlaceholderText("Remarks..."), { target: { value: "Partial delivery" } })

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    await userEvent.click(confirmBtn)

    expect(vi.mocked(toast).error).toHaveBeenCalledWith(
      "Remarks is required for Black/M when moving to COMPLETED status with partial delivery (received_qty: 4, ordered_qty: 20).",
    )
  })

  it("falls back to err.message when there are no fieldErrors", async () => {
    mockCheckResult = { can_transition: true, target_status: "SHIPPED", missing_fields: [] }
    mockUpdateMutateAsync.mockRejectedValue({
      status: 0,
      message: "Network error. Please check your connection.",
    })
    renderModal(true, "SHIPPED")

    const confirmBtn = screen.getByRole("button", { name: /confirm/i })
    await userEvent.click(confirmBtn)

    expect(vi.mocked(toast).error).toHaveBeenCalledWith("Network error. Please check your connection.")
  })
})

describe("completion date", () => {
  let patch: MockInstance | undefined
  afterEach(() => { patch?.mockRestore() })

  const dateLabel = "Date and time (WIB)"
  const po = { ...mockPO, status: "DELIVERED" as const, order_details: [makeDetail({ id: "d1" })] }

  function openCompletion(order: PurchaseOrder = po) {
    mockCheckResult = { can_transition: true, target_status: "COMPLETED", missing_fields: [], short_receipts: [] }
    mockUpdateMutateAsync.mockReset().mockResolvedValue({})
    vi.mocked(toast.error).mockClear()
    renderModal(true, "COMPLETED", order)
    return { date: screen.getByLabelText(dateLabel), confirm: screen.getByRole("button", { name: /confirm|saving/i }) }
  }

  it("sends no date when the prefilled time is left alone, and reports success", async () => {
    const { confirm } = openCompletion()
    await userEvent.click(confirm)
    expect(mockUpdateMutateAsync.mock.calls[0][0].data).not.toHaveProperty("occurred_at")
    expect(toast.success).toHaveBeenCalledWith("Status updated to COMPLETED")
  })

  it("sends an edited date read as WIB", async () => {
    const { date, confirm } = openCompletion()
    fireEvent.change(date, { target: { value: "2026-05-02T13:45" } })
    await userEvent.click(confirm)
    expect(mockUpdateMutateAsync.mock.calls[0][0].data.occurred_at).toBe("2026-05-02T06:45:00.000Z")
  })

  it.each([
    ["a closed month", 409, { code: "period_closed" }, "This date is in a closed month. Choose a date in an open month."],
    ["a future date", 400, { error: "Date cannot be in the future." }, "Date cannot be in the future."],
    ["a date before the last receipt", 400, { occurred_at: "Date cannot be before the order's last receipt or payment." }, "Date cannot be before the order's last receipt or payment."],
  ])("shows %s under the date and focuses it", async (_, status, data, message) => {
    const { date, confirm } = openCompletion()
    mockUpdateMutateAsync.mockRejectedValue(normalizeError({ response: { status, data } }))
    await userEvent.click(confirm)
    expect(date).toHaveAccessibleDescription(message)
    expect(date).toHaveFocus()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ["names both dates when a new receipt is dated too", true, "The completion date or the received date is in a closed month."],
    ["names only the completion date without a new receipt", false, "This date is in a closed month. Choose a date in an open month."],
  ])("%s", async (_, receives, message) => {
    const { date, confirm } = openCompletion({ ...po, order_details: [makeDetail({ id: "d1", received_qty: 8, remarks: "Late" })] })
    mockUpdateMutateAsync.mockRejectedValue(normalizeError({ response: { status: 409, data: { code: "period_closed" } } }))
    if (receives) {
      fireEvent.change(screen.getByDisplayValue("8"), { target: { value: "10" } })
      fireEvent.change(screen.getByLabelText("Received Date"), { target: { value: "2026-05-15" } })
    }
    await userEvent.click(confirm)
    expect(date).toHaveAccessibleDescription(message)
  })

  it("keeps other failures away from the date", async () => {
    const { date, confirm } = openCompletion()
    mockUpdateMutateAsync.mockRejectedValue(normalizeError({ response: { status: 400, data: { order_details: ["Not enough stock."] } } }))
    await userEvent.click(confirm)
    expect(toast.error).toHaveBeenCalledWith("Not enough stock.")
    expect(date).not.toHaveAccessibleDescription()
  })

  it("disables the button while saving", () => {
    mockUpdatePending = true
    expect(openCompletion().confirm).toBeDisabled()
  })

  it("has no date field or key for other transitions", async () => {
    mockCheckResult = { can_transition: true, target_status: "SHIPPED", missing_fields: [] }
    mockUpdateMutateAsync.mockReset().mockResolvedValue({})
    renderModal()
    expect(screen.queryByLabelText(dateLabel)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }))
    expect(mockUpdateMutateAsync.mock.calls[0][0].data).not.toHaveProperty("occurred_at")
  })

  it("keeps the date when the update is sent with a file", async () => {
    patch = vi.spyOn(http, "patch").mockResolvedValue({})
    await updatePurchaseOrder("01ABC", { delivery_order_file: new File(["x"], "do.pdf"), occurred_at: "2026-05-02T06:45:00.000Z" })
    expect((patch.mock.calls[0]?.[1] as FormData).get("occurred_at")).toBe("2026-05-02T06:45:00.000Z")
  })
})

describe("ORDERED transition — supplier list", () => {
  const missingSupplier = { field: "supplier_name", label: "Supplier", section: "General", message: "Supplier is required." }
  const linkedPO: PurchaseOrder = { ...mockPO, status: "DRAFT", supplier_id: "s1", supplier_name: "Alpha" }

  function open(po: PurchaseOrder, missing = false) {
    mockCheckResult = { can_transition: !missing, target_status: "ORDERED", missing_fields: missing ? [missingSupplier] : [] }
    mockUpdateMutateAsync.mockClear().mockResolvedValue({})
    renderModal(true, "ORDERED", po)
    return { list: screen.getByRole("combobox", { name: "Supplier" }), confirm: screen.getByRole("button", { name: /confirm/i }) }
  }
  const sent = () => mockUpdateMutateAsync.mock.calls[0][0].data
  async function pick(list: HTMLElement, name: string) {
    await userEvent.click(list)
    await userEvent.click(await screen.findByRole("option", { name }))
  }

  it("lists the active suppliers and blocks Confirm until one is chosen", async () => {
    const { list, confirm } = open({ ...mockPO, status: "DRAFT", supplier_name: null }, true)
    expect(confirm).toBeDisabled()
    await pick(list, "Beta")
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)
    expect(sent()).toMatchObject({ supplier_id: "s2" })
    expect(sent()).not.toHaveProperty("supplier_name")
  })

  it("preselects the linked supplier and sends nothing about it", async () => {
    const { list, confirm } = open(linkedPO)
    expect(list).toHaveTextContent("Alpha")
    await userEvent.click(confirm)
    expect(sent()).not.toHaveProperty("supplier_id")
    expect(sent()).not.toHaveProperty("supplier_name")
  })

  it("sends supplier_id when the linked supplier is changed", async () => {
    const { list, confirm } = open(linkedPO)
    await pick(list, "Beta")
    await userEvent.click(confirm)
    expect(sent()).toMatchObject({ supplier_id: "s2" })
  })

  it.each([
    ["a typed name only", { supplier_id: null, supplier_name: "Old Typed Shop" }],
    ["an inactive linked supplier", { supplier_id: "gone", supplier_name: "Closed Shop" }],
  ])("keeps the name visible for %s and sends nothing", async (_case, supplier) => {
    const { list, confirm } = open({ ...mockPO, status: "DRAFT", ...supplier })
    expect(list).toHaveTextContent(supplier.supplier_name)
    await userEvent.click(confirm)
    expect(sent()).not.toHaveProperty("supplier_id")
    expect(sent()).not.toHaveProperty("supplier_name")
  })

  it.each([
    ["loading", { data: undefined, isLoading: true, isError: false }],
    ["empty", { data: [], isLoading: false, isError: false }],
  ])("stays usable while the supplier list is %s", (_case, query) => {
    mockSupplierQuery = query
    const { list, confirm } = open(linkedPO)
    expect(list).toHaveTextContent("Alpha")
    expect(confirm).toBeEnabled()
  })

  it("offers a retry when the list fails and still confirms a linked order", async () => {
    mockSupplierQuery = { data: undefined, isLoading: false, isError: true, error: { status: 500, message: "Server error." } }
    const { confirm } = open(linkedPO)
    expect(screen.getByRole("alert")).toHaveTextContent("Server error.")
    await userEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(mockRefetchSuppliers).toHaveBeenCalled()
    expect(confirm).toBeEnabled()
  })

  it("shows the server's supplier error", async () => {
    const { confirm } = open(linkedPO)
    mockUpdateMutateAsync.mockRejectedValueOnce({ message: "Validation failed.", fieldErrors: { supplier_id: "Supplier not found." } })
    await userEvent.click(confirm)
    expect(toast.error).toHaveBeenCalledWith("Supplier not found.")
  })
})

it("says why an advance other than Completed was refused for a closed month", async () => {
  mockCheckResult = { can_transition: true, target_status: "DELIVERED", missing_fields: [] }
  mockUpdateMutateAsync.mockRejectedValueOnce(normalizeError({ response: { status: 409, data: { code: "period_closed" } } }))
  const error = vi.spyOn(toast, "error")
  renderModal(true, "DELIVERED")

  await userEvent.click(screen.getByRole("button", { name: /confirm/i }))

  expect(error).toHaveBeenCalledWith("This date is in a closed month. Choose a date in an open month.")
  error.mockRestore()
})

it("shows a missing-buyer refusal in the ordering dialog until the next try", async () => {
  const message = "Choose a business entity before ordering."
  mockCheckResult = { can_transition: true, target_status: "ORDERED", missing_fields: [] }
  mockUpdateMutateAsync.mockReset()
    .mockRejectedValueOnce(normalizeError({ response: { status: 400, data: { buying_entity_id: [message] } } }))
    .mockResolvedValue({})
  vi.mocked(toast.error).mockClear()
  renderModal(true, "ORDERED", { ...mockPO, status: "DRAFT" })
  const confirm = screen.getByRole("button", { name: /confirm/i })

  await userEvent.click(confirm)
  expect(screen.getByRole("alert")).toHaveTextContent(message)
  expect(toast.error).not.toHaveBeenCalled()

  await userEvent.click(confirm)
  expect(screen.queryByText(message)).not.toBeInTheDocument()
})
