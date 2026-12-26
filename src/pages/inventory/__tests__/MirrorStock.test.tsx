import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { beforeAll, expect, it, vi } from 'vitest'
import StockPage from '../StockPage'
import BulkStockUpdatePage from '../BulkStockUpdatePage'
import { BulkStockModal } from '../BulkStockModal'
import { AuthContext } from '../../../contexts/AuthContext'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

registerApiServer()

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= vi.fn()
  Element.prototype.releasePointerCapture ??= vi.fn()
  Element.prototype.scrollIntoView ??= vi.fn()
})

const source = {
  id: 'v1', name: 'Red', sku_variant_code: 'BAG-RED', product: 'p1', product_name: 'Canvas Bag',
  category_name: 'Bags', physical_qty: 4, mirror_of: null,
}
const mirror = {
  ...source, id: 'v2', sku_variant_code: 'SOUTH-RED', product: 'm2', product_name: 'South Bag', physical_qty: 7,
  mirror_of: { id: 'p1', business_entity: 'e1', business_entity_name: 'North Seller' },
}
const note = "Sells from North Seller's stock"
const page = <T,>(results: T[]) => ({ count: results.length, next: null, previous: null, results })

function show(element: ReactElement) {
  const sent: { variant_id: string }[][] = []
  server.use(
    // The mirror comes first, so picking "the first match" would pick it.
    http.get(`${apiBaseUrl}/product-variants/`, () => HttpResponse.json(page([mirror, source]))),
    http.get(`${apiBaseUrl}/warehouse/`, () => HttpResponse.json(page([{ id: 'w1', name: 'Main' }]))),
    http.get(`${apiBaseUrl}/inventory-summary/`, () => HttpResponse.json({
      warehouses: [], summary: {},
      products: [{ variants: [source, mirror].map(v => ({ variant_id: v.id, warehouse_stocks: { w1: v.physical_qty }, latest_layer_unit_cost: '1000' })) }],
    })),
    http.post(`${apiBaseUrl}/inventory/adjust-costed/`, async ({ request }) => {
      sent.push(await request.json() as { variant_id: string }[])
      return HttpResponse.json({ summary: { successful: 1, failed: 0 } })
    }),
  )
  const Wrapper = createQueryWrapper()
  render(
    <AuthContext.Provider value={authSession(true)}><Wrapper>
      <MemoryRouter>{element}</MemoryRouter>
    </Wrapper></AuthContext.Provider>,
  )
  return { sent, user: userEvent.setup() }
}

it('keeps a mirror visible but read-only on the stock page, out of select all and bulk edit', async () => {
  const { sent, user } = show(<StockPage />)
  const mirrorRow = await screen.findByRole('row', { name: /South Bag/ })
  const sourceRow = screen.getByRole('row', { name: /Canvas Bag/ })
  expect(within(mirrorRow).getByText(note)).toBeInTheDocument()
  await waitFor(() => expect(within(mirrorRow).getByRole('checkbox', { name: 'Select SOUTH-RED' })).toBeDisabled())
  expect(within(mirrorRow).getByRole('spinbutton', { name: 'Quantity for SOUTH-RED' })).toBeDisabled()
  within(mirrorRow).getAllByRole('button').forEach(button => expect(button).toBeDisabled())

  const selectAll = screen.getByRole('checkbox', { name: 'Select all SKUs' })
  await user.click(selectAll)
  expect(selectAll).toBeChecked()
  expect(within(mirrorRow).getByRole('checkbox')).not.toBeChecked()
  expect(screen.getByText('1 selected')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Bulk Edit Stock' }))
  await user.type(screen.getByPlaceholderText('Enter quantity'), '2')
  await user.click(screen.getByRole('button', { name: /^Stage/ }))
  expect(within(sourceRow).getByText('6')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Save Selected \(1\)/ }))

  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].map(u => u.variant_id)).toEqual(['v1'])

  const qty = () => within(sourceRow).getByRole('spinbutton', { name: 'Quantity for BAG-RED' })
  await waitFor(() => expect(qty()).toHaveValue(null))
  await user.type(qty(), '3')
  await user.click(within(sourceRow).getByRole('button', { name: '+' }))
  expect(qty()).toHaveValue(3)
})

it('does not let a mirror be picked in the bulk stock modal', async () => {
  const { sent, user } = show(<BulkStockModal open onClose={vi.fn()} />)
  const search = screen.getByPlaceholderText('Search variant...')
  await user.click(search)

  const option = await screen.findByRole('button', { name: /South Bag/ })
  expect(option).toBeDisabled()
  expect(within(option).getByText(note)).toBeInTheDocument()
  await user.type(search, 'bag{Enter}')
  expect(search).toHaveValue('Canvas Bag · Red')

  await user.click(screen.getAllByRole('combobox')[0])
  await user.click(await screen.findByRole('option', { name: 'Main' }))
  await user.type(screen.getByLabelText('Qty'), '4')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Update Stock' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Update Stock' }))

  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].map(u => u.variant_id)).toEqual(['v1'])
})

it('does not let a mirror be added on the bulk stock update page', async () => {
  const { sent, user } = show(<BulkStockUpdatePage />)
  await user.type(screen.getByPlaceholderText('Search by product name or SKU...'), 'bag{Enter}')

  expect(await screen.findByText(note)).toBeInTheDocument()
  const [addMirror, addSource] = screen.getAllByRole('button', { name: '+ Add' })
  expect(addMirror).toBeDisabled()
  await user.click(addMirror)
  expect(screen.queryByRole('button', { name: /Update \d/ })).not.toBeInTheDocument()

  await user.click(addSource)
  await user.click(screen.getAllByRole('combobox')[0])
  await user.click(await screen.findByRole('option', { name: 'Main' }))
  await user.type(screen.getByLabelText('Qty'), '2')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Update 1 Row' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Update 1 Row' }))

  await waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0].map(u => u.variant_id)).toEqual(['v1'])
})
