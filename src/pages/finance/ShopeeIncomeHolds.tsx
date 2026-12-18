import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '../../components/ui/button'
import { useResolveShopeeIncomeHold, useShopeeIncomeHolds } from '../../hooks/api/useShopeeUploads'
import { applyApiErrors } from '../../lib/formHelpers'
import type { ShopeeIncomeHold } from '../../types/finance'

const labels: Record<string, string> = { unknown_order: 'Unknown order', unknown_adjustment: 'Unknown adjustment', price_mismatch: 'Price mismatch', refund_mismatch: 'Refund mismatch', unknown_column: 'Unknown column' }
const categories = ['SALES', 'MARKETPLACE_FEE', 'TAX', 'OPERATIONAL', 'MARKETING', 'OTHERS']
const schema = z.object({ reason: z.string().trim().min(1, 'Enter a reason.').max(255), category: z.string() })
type Values = z.infer<typeof schema>

function IncomeHold({ hold, admin }: { hold: ShopeeIncomeHold; admin: boolean }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { reason: '', category: '' } })
  const resolve = useResolveShopeeIncomeHold()
  const types = hold.hold_details.map(detail => detail.type)
  const adjustment = types.length === 1 && types[0] === 'unknown_adjustment'
  const allowed = adjustment || (types.length > 0 && types.every(type => ['price_mismatch', 'refund_mismatch', 'unknown_column'].includes(type)))
  return <section className="space-y-2 border p-3">
    <h3>{hold.order_number} — {hold.channel}</h3>
    {hold.hold_details.map((detail, index) => <p key={index}>{labels[detail.type] ?? detail.type}{detail.amount && `: ${detail.amount}`}</p>)}
    {types.includes('unknown_order') && <p>Upload Data Pesanan to clear the unknown order.</p>}
    {admin && allowed && <form onSubmit={form.handleSubmit(values => {
      if (adjustment && !categories.includes(values.category)) {
        form.setError('category', { message: 'Choose a category.' })
        return
      }
      resolve.mutate({ id: hold.id, reason: values.reason, ...(adjustment ? { category: values.category } : {}) }, {
        onError: error => applyApiErrors(form, error),
      })
    })}>
      <label>Reason <input maxLength={255} {...form.register('reason')} /></label>
      {form.formState.errors.reason && <p role="alert">{form.formState.errors.reason.message}</p>}
      {adjustment && <label>Category <select {...form.register('category')}>
        <option value="">Select category</option>{categories.map(item => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}
      </select></label>}
      {form.formState.errors.category && <p role="alert">{form.formState.errors.category.message}</p>}
      <Button type="submit" disabled={resolve.isPending}>Resolve</Button>
      {resolve.isError && <div role="alert"><p>{resolve.error.message}</p>{Object.entries(resolve.error.fieldErrors ?? {}).filter(([field]) => field !== 'reason' && field !== 'category').map(([field, message]) => <p key={field}>{message}</p>)}</div>}
    </form>}
  </section>
}

export function ShopeeIncomeHolds({ admin }: { admin: boolean }) {
  const holds = useShopeeIncomeHolds()
  return <section className="space-y-2"><h2>Income blockers</h2>
    {holds.isLoading && <p>Loading blockers...</p>}
    {holds.isError && <p>Could not load blockers. <Button onClick={() => holds.refetch()}>Retry</Button></p>}
    {holds.data?.length === 0 && <p>No income blockers.</p>}
    {holds.data?.map(hold => <IncomeHold key={hold.id} hold={hold} admin={admin} />)}
  </section>
}
