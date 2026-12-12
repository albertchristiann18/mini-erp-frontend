import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { ShopeeWebhookLog } from '../../../types/shopee'
import ShopeeWebhookLogPage from '../shopee/ShopeeWebhookLogPage'

registerApiServer()

const url = `${apiBaseUrl}/api/shopee/webhook-logs/`
const log: ShopeeWebhookLog = {
  id: 'log-1',
  shop: 'shop-1',
  event_type: 3,
  payload: { order_sn: 'example-order' },
  processed: true,
  error_message: null,
  created_at: '2026-02-10T12:00:00Z',
}

it('opens a log payload, then returns to the first page when filtering for unprocessed events', async () => {
  const user = userEvent.setup()
  server.use(http.get(url, ({ request }) => {
    const params = new URL(request.url).searchParams
    if (params.get('page') === '1' && params.get('processed') === 'false') {
      return HttpResponse.json({
        count: 1, next: null, previous: null, results: [{
          ...log, id: 'pending-1', event_type: 99, processed: false, error_message: 'Order not found',
        }],
      })
    }
    const firstPage = params.get('page') === '1'
    return HttpResponse.json({
      count: 21,
      next: firstPage ? '?page=2' : null,
      previous: firstPage ? null : '?page=1',
      results: firstPage ? [log] : [{ ...log, id: 'log-2', event_type: 4 }],
    })
  }))

  render(<ShopeeWebhookLogPage />, { wrapper: createQueryWrapper() })
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  const row = await screen.findByRole('row', { name: /order update/i })
  expect(within(row).getByText('Processed')).toBeInTheDocument()
  await user.click(row)
  expect(screen.getByText(/example-order/)).toBeInTheDocument()
  await user.click(row)
  expect(screen.queryByText(/example-order/)).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Shop Update')).toBeInTheDocument()
  expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()

  await user.click(screen.getByRole('combobox'))
  await user.click(screen.getByRole('option', { name: 'Unprocessed' }))
  const pending = await screen.findByRole('row', { name: /order not found/i })
  expect(within(pending).getByText('Unknown')).toBeInTheDocument()
  expect(within(pending).getByText('Pending')).toBeInTheDocument()
  expect(screen.queryByText('Shop Update')).not.toBeInTheDocument()
})

it('shows a request failure and the empty state after a successful retry', async () => {
  const user = userEvent.setup()
  server.use(http.get(url, () => HttpResponse.json({ detail: 'Cannot load Shopee logs' }, { status: 503 })))
  render(<ShopeeWebhookLogPage />, { wrapper: createQueryWrapper() })

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load Shopee logs')
  server.use(http.get(url, () => HttpResponse.json({ count: 0, next: null, previous: null, results: [] })))
  await user.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await screen.findByText('No webhook logs found')).toBeInTheDocument()
})
