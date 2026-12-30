import { useState } from 'react'
import { Search, Plus } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useReturnFocus } from '../../hooks/inventory/useReturnFocus'
import { useUrlSearch } from '../../hooks/inventory/useUrlSearch'
import { useBusinessEntities, useUpdateBusinessEntity } from '../../hooks/api/inventory'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import { Pagination } from '../../components/Pagination'
import { Empty, ErrorState, Loading } from '../../components/ui/queryPrimitives'
import { serverMessage } from '../../lib/errors'
import { toast } from '../../lib/toast'
import type { BusinessEntity } from '../../types/inventory'
import { BusinessEntityFormDialog } from './BusinessEntityFormDialog'
import { SwitchOffDialog } from './SwitchOffDialog'

// The dialog keeps its entity while it closes, so its text does not change on the way out.
interface DialogState { open: boolean; entity?: BusinessEntity }

export default function BusinessEntitiesPage() {
  const canWrite = useAuth().user?.role === 'admin'
  const { search, page, input, setInput, submitSearch, goToPage } = useUrlSearch()
  const [formDialog, setFormDialog] = useState<DialogState>({ open: false })
  const [switchOff, setSwitchOff] = useState<DialogState>({ open: false })

  const { data, isLoading, isError, error, refetch } = useBusinessEntities(search ? { page, search } : { page })
  const switchOn = useUpdateBusinessEntity()
  const totalPages = data ? Math.ceil(data.count / 20) : 1

  const { rememberOpener, returnFocus } = useReturnFocus()

  const openForm = (button: HTMLElement, entity?: BusinessEntity) => {
    rememberOpener(button)
    setFormDialog({ open: true, entity })
  }

  const toggle = (button: HTMLElement, entity: BusinessEntity) => {
    rememberOpener(button)
    if (entity.is_active) return setSwitchOff({ open: true, entity })
    if (switchOn.isPending) return
    switchOn.mutate({ id: entity.id, data: { is_active: true } }, {
      onSuccess: () => toast.success('Business entity switched on'),
      onError: err => toast.error(serverMessage(err, 'Failed to switch on business entity')),
    })
  }

  const renderList = () => {
    if (isLoading) return <Loading />
    if (isError) return <ErrorState error={error} onRetry={refetch} />
    if (!data?.results.length) return <Empty message={search ? `No business entity matches "${search}"` : 'No business entities yet'} />
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Brand</TableHead>
            <TableHead>Status</TableHead>
            {canWrite && <TableHead><span className="sr-only">Actions</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.results.map(entity => (
            <TableRow key={entity.id}>
              <TableCell className="font-semibold text-foreground">{entity.name}</TableCell>
              <TableCell className="text-muted-foreground">{entity.brand_name}</TableCell>
              <TableCell>
                <Badge variant={entity.is_active ? 'success' : 'secondary'}>{entity.is_active ? 'Active' : 'Inactive'}</Badge>
              </TableCell>
              {canWrite && (
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" aria-label={`Edit ${entity.name}`} onClick={e => openForm(e.currentTarget, entity)}>Edit</Button>
                    {/* aria-disabled, not disabled: a disabled button drops keyboard focus. */}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="aria-disabled:opacity-50"
                      aria-label={`${entity.is_active ? 'Switch off' : 'Switch on'} ${entity.name}`}
                      aria-disabled={!entity.is_active && switchOn.isPending}
                      onClick={e => toggle(e.currentTarget, entity)}
                    >
                      {entity.is_active ? 'Switch off' : 'Switch on'}
                    </Button>
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold">Business Entities</h2>
        <p className="text-sm text-muted-foreground">Legal sellers (PT or CV). Each one belongs to a brand.</p>
      </div>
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
              aria-label="Search business entities"
              placeholder="Search business entities..."
              value={input}
              onChange={e => setInput(e.target.value)}
            />
          </div>
          <Button type="submit" variant="outline" size="sm">Search</Button>
        </form>
        {canWrite && (
          <Button size="sm" className="h-auto min-h-8 py-1" onClick={e => openForm(e.currentTarget)}>
            <Plus className="h-4 w-4 mr-1 shrink-0" /> New Business Entity
          </Button>
        )}
      </div>
      <div className="rounded-lg border bg-card">{renderList()}</div>
      <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} isLoading={isLoading} />
      <BusinessEntityFormDialog {...formDialog} returnFocus={returnFocus} onClose={() => setFormDialog(current => ({ ...current, open: false }))} />
      <SwitchOffDialog {...switchOff} returnFocus={returnFocus} onClose={() => setSwitchOff(current => ({ ...current, open: false }))} />
    </div>
  )
}
