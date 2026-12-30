import { useState } from 'react'
import { Search, Plus, Pencil } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useReturnFocus } from '../../hooks/inventory/useReturnFocus'
import { useUrlSearch } from '../../hooks/inventory/useUrlSearch'
import { useBrands, useUpdateBrand } from '../../hooks/api/inventory'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Pagination } from '../../components/Pagination'
import { Loading, ErrorState } from '../../components/ui/queryPrimitives'
import { toast } from '../../lib/toast'
import type { Brand } from '../../types/inventory'
import { serverMessage, type ApiError } from '../../lib/errors'
import { BrandFormDialog } from './BrandFormDialog'

// The dialog keeps its brand while it closes, so its text does not change on the way out.
interface DialogState { open: boolean; brand?: Brand }

export default function BrandsPage() {
  const canWrite = useAuth().user?.role === 'admin'
  const { search, page, input, setInput, submitSearch, goToPage } = useUrlSearch()
  const [formDialog, setFormDialog] = useState<DialogState>({ open: false })

  const params: Record<string, string | number> = { page, page_size: 20 }
  if (search) params.search = search
  const { data, isLoading, isError, error, refetch } = useBrands(params)
  const updateMutation = useUpdateBrand()
  const totalPages = data ? Math.ceil(data.count / 20) : 1

  const { rememberOpener, returnFocus } = useReturnFocus()

  const openForm = (button: HTMLElement, brand?: Brand) => {
    rememberOpener(button)
    setFormDialog({ open: true, brand })
  }

  const toggle = async (brand: Brand) => {
    if (updateMutation.isPending) return
    try {
      await updateMutation.mutateAsync({ id: brand.id, data: { is_active: !brand.is_active } })
      toast.success(brand.is_active ? 'Brand deactivated' : 'Brand activated')
    } catch (err) {
      toast.error(serverMessage(err as ApiError, 'Failed to update brand'))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form
          role="search"
          className="flex min-w-0 flex-wrap items-center gap-2"
          onSubmit={e => { e.preventDefault(); submitSearch() }}
        >
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8 h-8 text-sm"
              aria-label="Search brands"
              placeholder="Search brands..."
              value={input}
              onChange={e => setInput(e.target.value)}
            />
          </div>
          <Button type="submit" variant="outline" size="sm">Search</Button>
        </form>
        <span className="text-sm text-muted-foreground">{data?.count ?? 0} brands</span>
        {canWrite && (
          <Button size="sm" onClick={e => openForm(e.currentTarget)}>
            <Plus className="h-4 w-4 mr-1" /> New Brand
          </Button>
        )}
      </div>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
              {canWrite && <TableHead className="w-24"><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={3}><Loading /></TableCell></TableRow>
            ) : isError ? (
              <TableRow><TableCell colSpan={3}><ErrorState error={error} onRetry={refetch} /></TableCell></TableRow>
            ) : data?.results.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center text-muted-foreground">
                  {search ? `No brand matches "${search}"` : 'No brands yet'}
                </TableCell>
              </TableRow>
            ) : data?.results.map(brand => (
              <TableRow key={brand.id}>
                <TableCell className="font-medium">{brand.name}</TableCell>
                <TableCell>
                  <Badge variant={brand.is_active ? 'success' : 'secondary'}>
                    {brand.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>
                {canWrite && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${brand.name}`} onClick={e => openForm(e.currentTarget, brand)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {/* aria-disabled, not disabled: a disabled button drops keyboard focus. */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs aria-disabled:opacity-50"
                        aria-disabled={updateMutation.isPending}
                        onClick={() => toggle(brand)}
                      >
                        {brand.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} isLoading={isLoading} />
      <BrandFormDialog {...formDialog} returnFocus={returnFocus} onClose={() => setFormDialog(current => ({ ...current, open: false }))} />
    </div>
  )
}
