import { useState } from 'react'
import type { MirrorSource } from '../../../types/inventory'
import { MirrorStockNote } from '../MirrorStockNote'

interface VariantComboboxProps {
  value: string
  onChange: (id: string) => void
  variants: Array<{ id: string; product_name: string; name: string; sku_variant_code: string; mirror_of?: MirrorSource | null }>
}

export function VariantCombobox({ value, onChange, variants }: VariantComboboxProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)

  const selected = variants.find(v => v.id === value) ?? null
  const filtered = query.trim()
    ? variants.filter(v =>
        v.name.toLowerCase().includes(query.toLowerCase()) ||
        v.product_name.toLowerCase().includes(query.toLowerCase()) ||
        v.sku_variant_code.toLowerCase().includes(query.toLowerCase())
      )
    : variants

  return (
    <div className="relative">
      <input
        className="flex h-9 w-[260px] rounded-md border border-border bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
        placeholder="Search variant..."
        value={open ? query : (selected ? `${selected.product_name} · ${selected.name}` : '')}
        onFocus={() => { setOpen(true); setQuery('') }}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            const first = filtered.find(v => !v.mirror_of)
            if (first) {
              onChange(first.id)
              setOpen(false)
              setQuery('')
            }
          }
          if (e.key === 'Escape') {
            setOpen(false)
            setQuery('')
          }
        }}
        onBlur={() => {
          setTimeout(() => setOpen(false), 150)
        }}
        autoComplete="off"
      />
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 max-h-60 w-[320px] overflow-y-auto rounded-md border bg-card shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">No variants found</div>
          ) : (
            filtered.map(v => (
              <button
                key={v.id}
                type="button"
                disabled={!!v.mirror_of}
                onMouseDown={() => {
                  onChange(v.id)
                  setOpen(false)
                  setQuery('')
                }}
                className={`flex w-full flex-col px-3 py-2 text-left text-sm enabled:hover:bg-accent enabled:hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-50 ${
                  v.id === value ? 'bg-accent/50' : ''
                }`}
              >
                <span className="font-medium">{v.product_name} · {v.name}</span>
                <span className="text-xs text-muted-foreground font-mono">{v.sku_variant_code}</span>
                {v.mirror_of && <MirrorStockNote entityName={v.mirror_of.business_entity_name} className="text-xs" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
