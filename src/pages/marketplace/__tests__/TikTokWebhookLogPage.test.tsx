import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import type { TikTokWebhookLog } from '../../../types/tiktok'
import TikTokWebhookLogPage from '../tiktok/TikTokWebhookLogPage'

registerApiServer()

const url = `${apiBaseUrl}/api/tiktok/webhook-logs/`
const log: TikTokWebhookLog = {
  id: 'log-1',
  shop: null,
  event_type: 'ORDER_STATUS_CHANGE',
  payload: { order_id: 'example-order' },
  processed: false,
  error: 'Shop could not be identified',
  cdate: '2026-02-10T12:00:00Z',
}

it('shows a pending webhook error and payload, and displays processed logs on the next page', async () => {
  const user = userEvent.setup()
  server.use(http.get(url, ({ request }) => {
    const firstPage = new URL(request.url).searchParams.get('page') === '1'
    return HttpResponse.json({
      count: 21,
      next: firstPage ? '?page=2' : null,
      previous: firstPage ? null : '?page=1',
      results: firstPage ? [log] : [{
        ...log, id: 'log-2', shop: 'shop-1', event_type: 'RETURN_STATUS_CHANGE', processed: true, error: '',
      }],
    })
  }))

  render(<TikTokWebhookLogPage />, { wrapper: createQueryWrapper() })
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  const row = await screen.findByRole('row', { name: /order_status_change/i })
  expect(within(row).getByText('Pending')).toBeInTheDocument()
  expect(within(row).getByText('Shop could not be identified')).toBeInTheDocument()
  expect(within(row).getByText('-')).toBeInTheDocument()
  await user.click(row)
  expect(screen.getByText(/example-order/)).toBeInTheDocument()
  await user.click(row)
  expect(screen.queryByText(/example-order/)).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Next' }))
  const processed = await screen.findByRole('row', { name: /return_status_change/i })
  expect(within(processed).getByText('Processed')).toBeInTheDocument()
  expect(within(processed).getByText('shop-1')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
})

it('returns to an empty log list after retrying a failed request', async () => {
  const user = userEvent.setup()
  server.use(http.get(url, () => HttpResponse.json({ detail: 'Cannot load TikTok logs' }, { status: 503 })))
  render(<TikTokWebhookLogPage />, { wrapper: createQueryWrapper() })

  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot load TikTok logs')
  server.use(http.get(url, () => HttpResponse.json({ count: 0, next: null, previous: null, results: [] })))
  await user.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await screen.findByText('No webhook logs found')).toBeInTheDocument()
})
