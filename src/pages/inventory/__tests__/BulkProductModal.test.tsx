import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { BulkProductModal } from '../BulkProductModal'

vi.mock('../../../lib/toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

registerApiServer()

it('rejects malformed input before importing a JSON array and displays row errors', async () => {
  const user = userEvent.setup()
  const requests: unknown[] = []
  server.use(http.post(`${apiBaseUrl}/product/bulk_create/`, async ({ request }) => {
    requests.push(await request.json())
    return HttpResponse.json({ created: 1, errors: ['Row 2: SKU already exists.'] })
  }))
  const close = vi.fn()
  const view = render(<BulkProductModal open onClose={close} />, { wrapper: createQueryWrapper() })
  const input = screen.getByRole('textbox')
  const submit = screen.getByRole('button', { name: 'Import' })

  await user.click(input)
  await user.paste('[broken')
  await user.click(submit)
  expect(toast.error).toHaveBeenCalledWith('Invalid JSON')

  await user.clear(input)
  await user.click(input)
  await user.paste('{"name":"Travel Bag"}')
  await user.click(submit)
  expect(toast.error).toHaveBeenCalledWith('Input must be a JSON array')
  expect(requests).toHaveLength(0)

  const products = [{ name: 'Travel Bag', sku: 'BAG-01' }, { name: 'Carry Bag', sku: 'BAG-EXISTING' }]
  await user.clear(input)
  await user.click(input)
  await user.paste(JSON.stringify(products))
  await user.click(submit)

  expect(await screen.findByText('Created: 1')).toBeInTheDocument()
  expect(screen.getByText('Row 2: SKU already exists.')).toBeInTheDocument()
  expect(requests).toEqual([products])
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(close).toHaveBeenCalledOnce()

  view.rerender(<BulkProductModal open={false} onClose={close} />)
  view.rerender(<BulkProductModal open onClose={close} />)
  expect(screen.getByRole('textbox')).toHaveValue('')
  expect(screen.queryByText('Created: 1')).not.toBeInTheDocument()
})

it.each([
  [[{}, { description: ['Ensure this field has at least 25 characters.'] }], 'Item 2: description: Ensure this field has at least 25 characters.'],
  [{ error: 'SKU BAG-01 is already used.' }, 'SKU BAG-01 is already used.'],
])('shows why the server refused the import', async (body, reason) => {
  const user = userEvent.setup()
  server.use(http.post(`${apiBaseUrl}/product/bulk_create/`, () => HttpResponse.json(body, { status: 400 })))
  render(<BulkProductModal open onClose={vi.fn()} />, { wrapper: createQueryWrapper() })

  await user.click(screen.getByRole('textbox'))
  await user.paste('[{}]')
  await user.click(screen.getByRole('button', { name: 'Import' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(reason))
})

it('shows an example that can be pasted as it is', () => {
  render(<BulkProductModal open onClose={vi.fn()} />, { wrapper: createQueryWrapper() })
  const [example] = JSON.parse(screen.getByRole('textbox').getAttribute('placeholder')!)
  expect(example.description.length).toBeGreaterThanOrEqual(25)
})
