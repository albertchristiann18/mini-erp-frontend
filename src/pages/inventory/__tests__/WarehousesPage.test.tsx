import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { AuthContext } from '../../../contexts/AuthContext'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import WarehousesPage from '../WarehousesPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

registerApiServer()

const main = { id: 'warehouse-1', name: 'Main Warehouse', address: '101 Main St', is_active: true }
const endpoint = `${apiBaseUrl}/warehouse/`

function renderPage(isStaff = true) {
  const QueryWrapper = createQueryWrapper()
  return render(
    <AuthContext.Provider value={{
      user: {
        id: 1, username: 'operator', email: '', is_staff: isStaff,
        company_id: 'company-1', company_name: 'Test Company', role: null,
      },
      tokens: null,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    }}>
      <QueryWrapper><WarehousesPage /></QueryWrapper>
    </AuthContext.Provider>,
  )
}

it('shows warehouses across pages without offering changes to non-staff users', async () => {
  const user = userEvent.setup()
  const warehousePages: (string | null)[] = []
  server.use(http.get(endpoint, ({ request }) => {
    const page = new URL(request.url).searchParams.get('page')
    warehousePages.push(page)
    const warehouse = page === '2'
      ? { id: 'warehouse-2', name: 'Return Warehouse', address: '', is_active: false }
      : main
    return HttpResponse.json({ count: 22, results: [warehouse], next: null, previous: null })
  }))
  renderPage(false)

  expect(await screen.findByRole('cell', { name: 'Main Warehouse' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'New Warehouse' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Next' }))

  expect(await screen.findByRole('row', { name: /Return Warehouse.*Inactive/ })).toBeInTheDocument()
  expect(screen.queryByRole('cell', { name: 'Main Warehouse' })).not.toBeInTheDocument()
  expect(warehousePages).toEqual(['1', '2'])
})

it('validates a name and adds the new warehouse after saving', async () => {
  const user = userEvent.setup()
  const receiving = { id: 'warehouse-3', name: 'Receiving', address: '201 Second St', is_active: true }
  let warehouses = [main]
  let body: unknown
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json({ count: warehouses.length, results: warehouses, next: null, previous: null }),
    ),
    http.post(endpoint, async ({ request }) => {
      body = await request.json()
      warehouses = [...warehouses, receiving]
      return HttpResponse.json(receiving, { status: 201 })
    }),
  )
  renderPage()

  await user.click(screen.getByRole('button', { name: 'New Warehouse' }))
  const form = within(screen.getByRole('dialog', { name: 'New Warehouse' }))
  await user.click(form.getByRole('button', { name: 'Create' }))
  expect(await form.findByText('Name is required')).toBeInTheDocument()
  expect(body).toBeUndefined()

  await user.type(form.getByPlaceholderText('Warehouse name'), 'Receiving')
  await user.type(form.getByPlaceholderText('Warehouse address'), '201 Second St')
  await user.click(form.getByRole('button', { name: 'Create' }))

  expect(await screen.findByRole('row', { name: /Receiving.*201 Second St.*Active/ })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'New Warehouse' })).not.toBeInTheDocument()
  expect(body).toEqual({ name: 'Receiving', address: '201 Second St', is_active: true })
})

it('keeps edits open after a failed save and applies the corrected values to the selected warehouse', async () => {
  const user = userEvent.setup()
  const updated = { ...main, name: 'Returns', is_active: false }
  let warehouse = main
  const requests: unknown[] = []
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json({ count: 1, results: [warehouse], next: null, previous: null }),
    ),
    http.patch(`${endpoint}warehouse-1/`, async ({ request }) => {
      requests.push(await request.json())
      if (requests.length === 1) return HttpResponse.json({ detail: 'Update failed.' }, { status: 409 })
      warehouse = updated
      return HttpResponse.json(updated)
    }),
  )
  renderPage()

  const row = await screen.findByRole('row', { name: /Main Warehouse/ })
  await user.click(within(row).getByRole('button'))
  const form = within(screen.getByRole('dialog', { name: 'Edit Warehouse' }))
  const name = form.getByPlaceholderText('Warehouse name')
  await user.clear(name)
  await user.type(name, 'Returns')
  await user.click(form.getByRole('checkbox', { name: 'Active' }))
  await user.click(form.getByRole('button', { name: 'Update' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to save warehouse'))
  expect(name).toHaveValue('Returns')
  expect(form.getByRole('checkbox', { name: 'Active' })).not.toBeChecked()
  await user.click(form.getByRole('button', { name: 'Update' }))

  expect(await screen.findByRole('row', { name: /Returns.*Inactive/ })).toBeInTheDocument()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({ name: 'Returns', is_active: false })
})
