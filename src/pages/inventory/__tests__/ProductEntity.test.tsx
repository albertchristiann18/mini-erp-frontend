import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import ProductDetailPage from '../ProductDetailPage'
import ProductEditPage from '../ProductEditPage'
import { AuthContext } from '../../../contexts/AuthContext'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

registerApiServer()

const emptyPage = { count: 0, next: null, previous: null, results: [] }

function serve(businessEntity: string | null, rejection?: { status: number; body: Record<string, string> }) {
  let product = {
    id: 'p1', name: 'Old name', category_id: 'cat-1', category_name: 'Bags', sku_code: 'BAG',
    description: 'A sturdy bag that carries everything.', is_active: true, business_entity: businessEntity,
    mirror_of: null, mirrors: [],
    variants: [], photos: [],
  }
  const patches: unknown[] = []
  let loads = 0
  server.use(
    http.get(`${apiBaseUrl}/product/p1/`, () => { loads += 1; return HttpResponse.json(product) }),
    http.patch(`${apiBaseUrl}/product/p1/`, async ({ request }) => {
      const body = await request.json() as Partial<typeof product>
      patches.push(body)
      if (rejection) return HttpResponse.json(rejection.body, { status: rejection.status })
      product = { ...product, ...body }
      return HttpResponse.json(product)
    }),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({
      brands: [],
      entities: [
        { id: 'e1', name: 'North Seller', brand_id: 'b1', is_active: true },
        { id: 'e2', name: 'South Seller', brand_id: 'b1', is_active: true },
        { id: 'e3', name: 'West Seller', brand_id: 'b1', is_active: false },
      ],
    })),
    http.get(`${apiBaseUrl}/*`, () => HttpResponse.json(emptyPage)),
  )
  return { patches, loads: () => loads }
}

function renderAt(path: string, isStaff = true, role: string | null = null) {
  const Wrapper = createQueryWrapper()
  render(
    <AuthContext.Provider value={authSession(isStaff, role)}><Wrapper>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/inventory/products/:id" element={<ProductDetailPage />} />
          <Route path="/inventory/products/:id/edit" element={<ProductEditPage />} />
        </Routes>
      </MemoryRouter>
    </Wrapper></AuthContext.Provider>,
  )
}

const detail = '/inventory/products/p1'
const edit = '/inventory/products/p1/edit'

async function choose(option: string) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('combobox', { name: 'Business entity' }))
  await user.click(screen.getByRole('option', { name: option }))
}

it.each([detail, edit])('saves a chosen business entity immediately on %s', async path => {
  const api = serve(null)
  renderAt(path)

  await choose('South Seller')

  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Business entity' })).toHaveTextContent('South Seller'))
  expect(api.patches).toEqual([{ business_entity: 'e2' }])
})

it.each([
  [null, 'No entity', ['No entity', 'North Seller', 'South Seller']],
  ['e3', 'West Seller (switched off)', ['No entity', 'North Seller', 'South Seller', 'West Seller (switched off)']],
])('offers a switched-off entity only when it is the current one (%s)', async (current, shown, options) => {
  serve(current)
  renderAt(detail)

  const select = await screen.findByRole('combobox', { name: 'Business entity' })
  expect(select).toHaveTextContent(shown)
  await userEvent.click(select)

  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(options)
})

it('clears the entity with an explicit null', async () => {
  const api = serve('e1')
  renderAt(detail)

  await choose('No entity')

  await waitFor(() => expect(api.patches).toEqual([{ business_entity: null }]))
})

it('keeps unsaved form edits across the reload and leaves the entity out of the form save', async () => {
  const api = serve(null)
  const user = userEvent.setup()
  renderAt(edit)
  const name = await screen.findByDisplayValue('Old name')
  await user.clear(name)
  await user.type(name, 'Unsaved name')

  await choose('North Seller')

  await waitFor(() => expect(api.loads()).toBe(2))
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Business entity' })).toHaveTextContent('North Seller'))
  expect(name).toHaveValue('Unsaved name')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))
  await waitFor(() => expect(api.patches).toHaveLength(2))
  expect(api.patches[1]).toMatchObject({ name: 'Unsaved name' })
  expect(api.patches[1]).not.toHaveProperty('business_entity')
})

it.each([
  [400, { business_entity: 'Cannot clear the business entity while the product has stock.' }, 'Cannot clear the business entity while the product has stock.'],
  [404, { detail: 'Business entity not found.' }, 'Business entity not found.'],
])('shows the server message when the change is refused with %s', async (status, body, message) => {
  serve('e1', { status, body: body as Record<string, string> })
  renderAt(detail)

  await choose('No entity')

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))
  expect(screen.getByRole('combobox', { name: 'Business entity' })).toHaveTextContent('North Seller')
})

it.each([detail, edit])('shows non-staff the entity name read-only on %s', async path => {
  serve('e1')
  renderAt(path, false)

  expect(await screen.findByText('North Seller')).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Business entity' })).not.toBeInTheDocument()
})

it('shows a visible error when the entities fail to load, and recovers on retry', async () => {
  serve(null)
  server.use(http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ detail: 'Boom' }, { status: 500 })))
  const user = userEvent.setup()
  renderAt(detail)

  expect(await screen.findByText('Could not load business entities')).toBeVisible()
  serve(null)
  await user.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await screen.findByRole('combobox', { name: 'Business entity' })).toBeInTheDocument()
})

it('tells staff to set up a business entity first when there is none', async () => {
  serve(null)
  server.use(http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })))
  renderAt(detail)

  expect(await screen.findByText('No business entities yet. Set up a business entity first.')).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Set up a business entity first' })).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Business entity' })).not.toBeInTheDocument()
})

it.each([true, false])('links an admin (staff: %s) to the business entities page when there is none', async isStaff => {
  serve(null)
  server.use(http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })))
  renderAt(detail, isStaff, 'admin')

  expect(await screen.findByRole('link', { name: 'Set up a business entity first' })).toHaveAttribute('href', '/inventory/business-entities')
})

it('shows a user who is neither staff nor admin no setup prompt when there are no entities', async () => {
  serve(null)
  server.use(http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities: [] })))
  renderAt(detail, false)

  expect(await screen.findByText('No entity')).toBeVisible()
  expect(screen.queryByText(/No business entities yet/)).not.toBeInTheDocument()
})
