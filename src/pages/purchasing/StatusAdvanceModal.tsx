import { useEffect, useMemo, useState } from "react"
import { useController, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog"
import { Button } from "../../components/ui/button"
import { Badge } from "../../components/ui/badge"
import { Input } from "../../components/ui/input"
import { useCheckPOTransition, useUpdatePurchaseOrder } from "../../hooks/api/usePurchasing"
import { useCompletedItemsEdit } from "../../hooks/purchasing/useCompletedItemsEdit"
import { isReceiptIncrease } from "../../hooks/purchasing/purchaseOrderDetailHelpers"
import { formatIDR, formatDate } from "../../lib/utils"
import { toast } from "../../lib/toast"
import { REQUIRED_FIELDS, choicesSchema, creditSchema } from "./StatusAdvanceModal/fieldConfig"
import { RequiredFieldsList } from "./StatusAdvanceModal/RequiredFieldsList"
import { CompletedItemsTable } from "./StatusAdvanceModal/CompletedItemsTable"
import { TransitionWarningsPanel } from "./StatusAdvanceModal/TransitionWarningsPanel"
import { ReceiptDateField } from "./ReceiptDateField"
import { WibDateTimeField } from "../../components/ui/WibDateTimeField"
import { useActionDate } from "../../hooks/useActionDate"
import { ShortReceiptChoices } from "./StatusAdvanceModal/ShortReceiptChoices"
import type { PurchaseOrder, POStatus } from "../../types/purchasing"
import type { ApiError } from "../../lib/errors"

const statusVariant: Record<POStatus, "secondary" | "info" | "warning" | "success" | "destructive"> = {
  DRAFT: "secondary", ORDERED: "info", SHIPPED: "warning",
  DELIVERED: "success", COMPLETED: "success", CANCELLED: "destructive",
}

const freightSchema = z.object({
  actual_shipping_fee: z.string().regex(/^(?:\d{1,16}(?:\.\d{1,2})?)?$/,
    "Enter zero or a positive amount with up to 16 whole digits and two decimal places."),
})

interface Props {
  open: boolean
  onClose: () => void
  po: PurchaseOrder
  targetStatus: POStatus
}

export function StatusAdvanceModal(props: Props) {
  return props.open ? <StatusAdvanceModalSession key={`${props.po.id}:${props.targetStatus}`} {...props} /> : null
}

function StatusAdvanceModalSession({ open, onClose, po, targetStatus }: Props) {
  const checkMutation = useCheckPOTransition()
  const updateMutation = useUpdatePurchaseOrder()
  const [formValues, setFormValues] = useState<Record<string, string | File>>({})
  const [receiptDate, setReceiptDate] = useState("")
  const date = useActionDate("po-completion-date")
  const [buyerError, setBuyerError] = useState("")
  const choicesForm = useForm<z.infer<typeof choicesSchema>>({ resolver: zodResolver(choicesSchema), defaultValues: { choices: {} } })
  const choices = useWatch({ control: choicesForm.control, name: "choices" })
  const { control, reset: resetFreight, setError: setFreightError } = useForm({
    resolver: zodResolver(freightSchema), mode: "onChange", defaultValues: { actual_shipping_fee: "" },
  })
  const { field: freight, fieldState: { error: freightError } } = useController({ control, name: "actual_shipping_fee" })
  const completedItems = useCompletedItemsEdit(targetStatus === "COMPLETED" ? po.order_details : undefined)

  const preview = (quantities = completedItems.editedQty) => checkMutation.mutate({
    id: po.id, status: targetStatus,
    order_details: completedItems.getChangedOrderDetails(quantities).flatMap(item =>
      item.received_qty === undefined ? [] : [{ id: item.id, received_qty: item.received_qty }]),
  })

  const setField = (field: string, value: string | File) =>
    setFormValues(prev => ({ ...prev, [field]: value }))

  useEffect(() => {
    if (open) {
      const initial: Record<string, string | File> = {}
      for (const cfg of REQUIRED_FIELDS[targetStatus] ?? []) {
        if (cfg.inputType === "file") continue
        if (cfg.field === "order_details" || cfg.field === "supplier_name") continue
        const val = (po as unknown as Record<string, unknown>)[cfg.field]
        if (val != null && val !== "") {
          initial[cfg.field] = String(val)
        }
      }
      resetFreight({ actual_shipping_fee: targetStatus === "COMPLETED" ? String(po.actual_shipping_fee ?? "") : "" })
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormValues(initial)
      setReceiptDate("")
      checkMutation.mutate({ id: po.id, status: targetStatus })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const missingFieldSet = useMemo(() => {
    if (!checkMutation.data) return new Set<string>()
    return new Set(checkMutation.data.missing_fields.map(f => f.field))
  }, [checkMutation.data])

  const fieldsForTarget = useMemo(
    () => REQUIRED_FIELDS[targetStatus] ?? [],
    [targetStatus],
  )

  const allMissingFilled = useMemo(() => {
    if (!checkMutation.data) return false
    const missingFields = checkMutation.data.missing_fields.map(f => f.field)
    const fillableMissing = missingFields.filter(f => f !== "order_details")
    return fillableMissing.every(f => {
      const v = formValues[f]
      return v !== undefined && v !== "" && v !== null
    })
  }, [checkMutation.data, formValues])

  const pendingDelivery = targetStatus === "DELIVERED"
    ? (po.order_details ?? []).filter(item => isReceiptIncrease(item, item.received_qty ?? undefined))
    : []
  const changedOrderDetails = completedItems.getChangedOrderDetails()
  const newReceipts = new Set(completedItems.rows
    .filter(item => {
      const change = changedOrderDetails.find(detail => detail.id === item.id)
      return change && isReceiptIncrease(item, change.received_qty ?? item.received_qty ?? undefined)
    })
    .map(item => item.id))
  const needsReceiptDate = newReceipts.size > 0 || pendingDelivery.some(item => !item.received_date)
  const freightValid = freightSchema.safeParse({ actual_shipping_fee: freight.value }).success
  const shortReceipts = checkMutation.data?.short_receipts ?? []
  const choicesValid = shortReceipts.every(row => {
    const choice = choices[row.detail_id]
    return choice?.resolution && (choice.resolution !== "CREDIT" || creditSchema.safeParse(choice.credit_amount ?? row.shortfall_amount).success)
  })
  const canConfirm = (checkMutation.data?.can_transition || allMissingFilled) && !completedItems.hasUnresolvedRemarks
    && (!needsReceiptDate || !!receiptDate) && freightValid && choicesValid
    && (targetStatus !== "COMPLETED" || (!checkMutation.isPending && Array.isArray(checkMutation.data?.short_receipts)))

  const handleConfirm = async () => {
    const payload: Record<string, unknown> = { status: targetStatus }
    if (targetStatus === "COMPLETED") payload.short_receipts = shortReceipts.map(row => ({
      detail_id: row.detail_id, resolution: choices[row.detail_id].resolution,
      ...(choices[row.detail_id].resolution === "CREDIT" ? { credit_amount: choices[row.detail_id].credit_amount ?? row.shortfall_amount } : {}),
    }))
    for (const [key, value] of Object.entries(formValues)) {
      // supplier_name holds a picked supplier id; the server fills the name from supplier_id.
      if (key === "supplier_name") {
        if (value !== po.supplier_id) payload.supplier_id = value
      } else if (value !== "" && value !== null && value !== undefined) {
        payload[key] = value
      }
    }
    if (targetStatus === "COMPLETED" && freight.value !== "") payload.actual_shipping_fee = freight.value
    if (pendingDelivery.length > 0) {
      payload.order_details = pendingDelivery.map(item => ({
        id: item.id, received_qty: item.received_qty, received_date: item.received_date || receiptDate,
      }))
    } else if (changedOrderDetails.length > 0) {
      payload.order_details = changedOrderDetails.map(item => newReceipts.has(item.id)
        ? { ...item, received_date: receiptDate }
        : item)
    }
    const when = targetStatus === "COMPLETED" ? date.read() : {}
    if (!when) return
    Object.assign(payload, when)
    setBuyerError("")
    try {
      await updateMutation.mutateAsync({ id: po.id, data: payload })
      toast.success(`Status updated to ${targetStatus}`)
      onClose()
    } catch (err) {
      // The server refuses a closed month for a new receipt's date with the same code.
      if (targetStatus === "COMPLETED" && date.fail(err, newReceipts.size > 0
        ? "The completion date or the received date is in a closed month." : undefined)) return
      const apiError = err as ApiError
      const freightMessage = apiError.fieldErrors?.actual_shipping_fee
      if (freightMessage) setFreightError("actual_shipping_fee", { message: freightMessage })
      else if (apiError.fieldErrors?.buying_entity_id) setBuyerError(apiError.fieldErrors.buying_entity_id)
      else toast.error(apiError.fieldErrors?.supplier_name ?? apiError.fieldErrors?.supplier_id ?? apiError.fieldErrors?.short_receipts ?? apiError.fieldErrors?.order_details ?? apiError.message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Advance to {targetStatus}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {targetStatus === "COMPLETED" && !checkMutation.isPending && !Array.isArray(checkMutation.data?.short_receipts) && (
            <div role="alert">{checkMutation.data?.error ?? checkMutation.error?.message ?? "Unable to check short receipts."} <Button type="button" onClick={() => preview()}>Retry</Button></div>
          )}
          {targetStatus === "COMPLETED" && checkMutation.isPending && <p role="status">Checking short receipts...</p>}
          {checkMutation.isPending && targetStatus !== "COMPLETED" ? (
            <div className="text-center text-muted-foreground py-8">Checking requirements...</div>
          ) : (
            <>
              <div className="rounded-lg border bg-card p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{po.purchase_order_number}</span>
                  <Badge variant={statusVariant[po.status]}>{po.status}</Badge>
                  <span className="text-muted-foreground">&rarr;</span>
                  <Badge variant={statusVariant[targetStatus]}>{targetStatus}</Badge>
                </div>
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>Supplier: {po.supplier_name ?? "\u2014"}</p>
                  <p>Invoice Date: {po.invoice_date ? formatDate(po.invoice_date) : "\u2014"}</p>
                  <p>Exchange Rate: {po.exchange_rate ? Number(po.exchange_rate).toLocaleString("id-ID") : "\u2014"}</p>
                  <p>Total Amount: {formatIDR(po.total_amount)}</p>
                </div>
              </div>

              <RequiredFieldsList
                fields={fieldsForTarget}
                missingFieldSet={missingFieldSet}
                formValues={formValues}
                po={po}
                setField={setField}
              />

              {needsReceiptDate && <ReceiptDateField value={receiptDate} onChange={setReceiptDate} />}
              {targetStatus === "COMPLETED" && (
                <>
                  <p className="text-sm">Estimated Freight {formatIDR(po.shipping_fee || po.forecast_shipping_fee || 0)}</p>
                  <label className="block space-y-1 text-sm">
                    <span>Actual Freight (IDR)</span>
                    <Input {...freight} type="number" min={0} step="0.01" aria-invalid={!!freightError}
                      aria-describedby={freightError ? "actual-freight-error" : undefined} />
                  </label>
                  {freightError && <p id="actual-freight-error" role="alert" className="text-sm text-destructive">{freightError.message}</p>}
                  <CompletedItemsTable
                  visibleRows={completedItems.visibleRows}
                  totalCount={completedItems.rows.length}
                  flaggedCount={completedItems.flaggedRows.length}
                  overThreshold={completedItems.overThreshold}
                  showAll={completedItems.showAll}
                  onShowAll={() => completedItems.setShowAll(true)}
                  editedQty={completedItems.editedQty}
                  onSetQty={(id, value) => {
                    completedItems.setQty(id, value)
                    preview({ ...completedItems.editedQty, [id]: value })
                  }}
                  editedRemarks={completedItems.editedRemarks}
                  onSetRemarks={completedItems.setRemarks}
                  discrepantRowIds={completedItems.discrepantRowIds}
                  />
                  {!checkMutation.isPending && Array.isArray(checkMutation.data?.short_receipts) && shortReceipts.length === 0 && <p>No paid shortfalls.</p>}
                  {shortReceipts.map(row => <ShortReceiptChoices key={row.detail_id} row={row}
                    name={completedItems.rows.find(item => item.id === row.detail_id)?.product_variant_name ?? row.detail_id}
                    control={choicesForm.control} />)}
                </>
              )}
            </>
          )}

          {targetStatus === "COMPLETED" ? (
            <TransitionWarningsPanel
              groups={[
                ...(completedItems.liveDiscrepancies.length > 0
                  ? [{
                      message: `${completedItems.liveDiscrepancies.length} item(s) have received qty less than ordered qty.`,
                      items: completedItems.liveDiscrepancies,
                    }]
                  : []),
                ...(completedItems.liveOverReceipts.length > 0
                  ? [{
                      message: `${completedItems.liveOverReceipts.length} item(s) have received qty greater than ordered qty.`,
                      items: completedItems.liveOverReceipts,
                    }]
                  : []),
              ]}
              stillBlocked={completedItems.hasUnresolvedRemarks}
            />
          ) : (
            <TransitionWarningsPanel groups={checkMutation.data?.warnings ?? []} />
          )}
          {targetStatus === "COMPLETED" && <WibDateTimeField {...date.field} />}
          {buyerError && <p role="alert" className="text-sm text-destructive">{buyerError}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={updateMutation.isPending}>Cancel</Button>
          <Button
            onClick={handleConfirm}
            disabled={!canConfirm || updateMutation.isPending || checkMutation.isPending}
          >
            {updateMutation.isPending ? "Saving..." : `Confirm \u2192 ${targetStatus}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
