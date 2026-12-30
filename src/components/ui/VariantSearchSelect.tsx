import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Search } from 'lucide-react'
import { Input } from './input'
import { Button } from './button'
import { ErrorState } from './queryPrimitives'
import { cn } from '../../lib/utils'
import { useVariantSearch } from '../../hooks/api/inventory'
import { QuickCreateProductModal } from './QuickCreateProduct'

interface Props {
  value: string
  selectedLabel?: string
  onSelect: (id: string, label: string, productId: string, productName: string, productSupplierLink: string | null, productPhotoUrl: string | null, lastUnitPriceForeign: string | null, lastCurrency: string | null, lastDiscountedUnitPriceForeign: string | null) => void
  onQuickCreated?: (variants: Array<{
    id: string
    label: string
    productId: string
    productName: string
    productSupplierLink: string | null
    productPhotoUrl: string | null
    lastUnitPriceForeign: string | null
    lastCurrency: string | null
    lastDiscountedUnitPriceForeign: string | null
  }>) => void
  placeholder?: string
  excludeVariantIds?: Set<string>
  supplierId?: string
  showProductName?: boolean
  hideNewProduct?: boolean
  // For the trigger button, so a form can label it, mark it invalid and focus it.
  id?: string
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  'data-invalid'?: boolean
}

export function VariantSearchSelect({ value, selectedLabel: externalSelectedLabel, onSelect, onQuickCreated, placeholder = 'Select variant', excludeVariantIds, supplierId, showProductName, hideNewProduct, 'aria-label': ariaLabel, ...triggerProps }: Props) {
  const [open, setOpen] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [internalSelectedLabel, setInternalSelectedLabel] = useState('')
  const [quickCreateOpen, setQuickCreateOpen] = useState(false)
  const [portalTarget, setPortalTarget] = useState<Element | null>(null)
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 288 })
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const inContainer = containerRef.current?.contains(e.target as Node)
      const inDropdown = dropdownRef.current?.contains(e.target as Node)
      if (!inContainer && !inDropdown) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  // Window capture runs before the surrounding dialog's document listener, so Escape closes only the picker.
  useEffect(() => {
    if (!open) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [open])

  const { data, isLoading, isError, refetch } = useVariantSearch(
    {
      search: activeSearch || undefined,
      page_size: 10,
      ...(supplierId ? { supplier_id: supplierId } : {}),
    },
    open,
  )

  const variants = (data?.results ?? []).filter(v => !excludeVariantIds?.has(v.id))

  // The list opens as a short "Loading..." box and grows, so it is brought into view again.
  useEffect(() => {
    if (open && portalTarget) dropdownRef.current?.scrollIntoView({ block: 'nearest' })
  }, [open, portalTarget, isLoading, isError, variants.length])

  const handleSearch = () => setActiveSearch(searchInput)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      setActiveSearch(searchInput)
    }
  }

  const handleSelect = (
    id: string, label: string, productId: string, productName: string,
    productSupplierLink: string | null, productPhotoUrl: string | null,
    lastUnitPriceForeign: string | null, lastCurrency: string | null,
    lastDiscountedUnitPriceForeign: string | null,
  ) => {
    setInternalSelectedLabel(showProductName ? `${productName} · ${label}` : label)
    onSelect(id, label, productId, productName, productSupplierLink, productPhotoUrl,
      lastUnitPriceForeign, lastCurrency, lastDiscountedUnitPriceForeign)
    setOpen(false)
    setSearchInput('')
    setActiveSearch('')
    triggerRef.current?.focus()
  }

  const label = value ? (internalSelectedLabel || externalSelectedLabel || placeholder) : placeholder

  return (
    <div ref={containerRef} className="relative">
      <button
        {...triggerProps}
        // The picked product stays part of the name.
        aria-label={ariaLabel && `${ariaLabel}: ${label}`}
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex h-7 w-full items-center justify-between gap-1 rounded-md border px-2 text-xs',
          'bg-background hover:bg-accent transition-colors',
          value ? 'text-foreground' : 'text-muted-foreground',
        )}
        onClick={() => {
          if (containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect()
            const dialog = containerRef.current.closest('[data-dialog-body], [role="dialog"]')
            setPortalTarget(dialog)
            if (dialog) {
              const dialogRect = dialog.getBoundingClientRect()
              const width = Math.max(rect.width, 288)
              setDropdownPos({
                // An absolute child scrolls with the dialog, so the scrolled distance counts.
                top: rect.bottom - dialogRect.top + dialog.scrollTop + 4,
                // Clamped so the list does not run past the dialog's right edge.
                left: Math.max(0, Math.min(rect.left - dialogRect.left, dialog.clientWidth - width)) + dialog.scrollLeft,
                width,
              })
            } else {
              setDropdownPos({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 288) })
            }
          }
          setOpen(o => !o)
        }}
      >
        <span className="truncate" title={label}>{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
      </button>

      {open && createPortal(
        <div ref={dropdownRef} role="dialog" aria-label="Choose variant" style={{ position: portalTarget ? 'absolute' : 'fixed', top: dropdownPos.top, left: dropdownPos.left, width: dropdownPos.width, zIndex: 9999 }} className="rounded-md border bg-card shadow-lg">
          <div className="flex gap-1 border-b p-2">
            <Input
              className="h-7 text-xs"
              placeholder="Search name or SKU..."
              aria-label="Search variants"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
            />
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-7 w-7 shrink-0"
              aria-label="Search"
              onClick={handleSearch}
            >
              <Search className="h-3 w-3" />
            </Button>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {isLoading ? (
              <div className="px-3 py-2 text-xs text-muted-foreground">Loading...</div>
            ) : isError ? (
              <ErrorState error={{ status: 0, message: 'Could not load variants.' }} onRetry={() => refetch()} className="gap-1 py-2" />
            ) : variants.length === 0 ? (
              <div className="px-3 py-2 text-xs text-muted-foreground">No variants found</div>
            ) : (
              variants.map(v => (
                <button
                  key={v.id}
                  type="button"
                  className="w-full px-3 py-1.5 text-left text-xs hover:bg-accent transition-colors"
                  onClick={() => handleSelect(
                    v.id,
                    `${v.name} (${v.sku_variant_code})`,
                    v.product,
                    v.product_name,
                    v.product_supplier_link ?? null,
                    v.product_photo_url ?? null,
                    v.last_unit_price_foreign ?? null,
                    v.last_currency ?? null,
                    v.last_discounted_unit_price_foreign ?? null,
                  )}
                >
                  <div className="font-medium">{v.product_name}</div>
                  <div className="text-muted-foreground">
                    {v.name} · {v.sku_variant_code}
                  </div>
                </button>
              ))
            )}
          </div>
          {!hideNewProduct && (
            <div className="border-t p-2">
              <button
                type="button"
                className="w-full px-3 py-1.5 text-left text-xs text-primary hover:bg-accent transition-colors flex items-center gap-1"
                onClick={() => { setOpen(false); setQuickCreateOpen(true) }}
              >
                <span>+</span> New product
              </button>
            </div>
          )}
        </div>,
        portalTarget ?? document.body
      )}

      {!hideNewProduct && (
        <QuickCreateProductModal
          open={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          supplierId={supplierId}
          onCreated={(variants) => {
            if (variants.length === 0) {
              setQuickCreateOpen(false)
              return
            }
            const enrichedVariants = variants.map(v => ({
              ...v,
              lastUnitPriceForeign: null as string | null,
              lastCurrency: null as string | null,
              lastDiscountedUnitPriceForeign: null as string | null,
            }))
            if (onQuickCreated) {
              onQuickCreated(enrichedVariants)
            } else {
              const first = enrichedVariants[0]
              setInternalSelectedLabel(first.label)
              onSelect(first.id, first.label, first.productId, first.productName, first.productSupplierLink, first.productPhotoUrl, null, null, null)
            }
            setQuickCreateOpen(false)
          }}
        />
      )}
    </div>
  )
}
