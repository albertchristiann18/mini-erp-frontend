import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { PropsWithChildren } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ProductDetailPage from '../ProductDetailPage'
import ProductEditPage from '../ProductEditPage'
import { AuthContext } from '../../../contexts/AuthContext'
import { useCreateMirror, useSetMirrorActive } from '../../../hooks/api/inventory'
import { productKeys, productVariantKeys, productVariantStockKeys, variantSearchKeys } from '../../../lib/inventoryKeys'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

registerApiServer()

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= vi.fn()
  Element.prototype.releasePointerCapture ??= vi.fn()
  Element.prototype.scrollIntoView ??= vi.fn()
})

beforeEach(() => vi.clearAllMocks())

const emptyPage = { count: 0, next: null, previous: null, results: [] }
const entities = [
  { id: 'e1', name: 'North Seller', brand_id: 'b1', is_active: true },
  { id: 'e2', name: 'South Seller', brand_id: 'b1', is_active: true },
  { id: 'e3', name: 'East Seller', brand_id: 'b1', is_active: true },
  { id: 'e4', name: 'West Seller', brand_id: 'b1', is_active: false },
]
const south = { id: 'm2', business_entity: 'e2', business_entity_name: 'South Seller', is_active: true }
const east = { id: 'm3', business_entity: 'e3', business_entity_name: 'East Seller', is_active: false }
const sourceOfMirror = { id: 'p0', business_entity: 'e1', business_entity_name: 'North Seller' }

type Reply = { status: number; body: Record<string, string> } | 'network'

function serve(overrides: Record<string, unknown> = {}, reply?: Reply, hold?: Promise<void>) {
  const product = {
    id: 'p1', name: 'Canvas Bag', category_id: 'cat-1', category_name: 'Bags', sku_code: 'BAG',
    description: 'A sturdy bag that carries everything.', is_active: true, business_entity: 'e1',
    photos: [], mirror_of: null, mirrors: [],
    dim1_key: 'Warna', dim1_options: ['Red'], dim2_key: '', dim2_options: [],
    variant_options: { Warna: ['Red'] },
    variants: [{ id: 'v1', sku_variant_code: 'BAG-RED', base_price: 90000, is_active: true, total_available_qty: 0, variant_values: { Warna: 'Red' } }],
    ...overrides,
  }
  const sent: { url: string; body: unknown }[] = []
  const state = { loads: 0 }
  const write = async ({ request }: { request: Request }) => {
    sent.push({ url: new URL(request.url).pathname, body: await request.json() })
    await hold
    if (reply === 'network') return HttpResponse.error()
    if (reply) return HttpResponse.json(reply.body, { status: reply.status })
    return HttpResponse.json({})
  }
  server.use(
    http.get(`${apiBaseUrl}/product/p1/`, () => { state.loads += 1; return HttpResponse.json(product) }),
    http.post(`${apiBaseUrl}/product/:id/mirrors/`, write),
    http.patch(`${apiBaseUrl}/product/:id/mirror/`, write),
    http.patch(`${apiBaseUrl}/product/p1/`, write),
    http.post(`${apiBaseUrl}/product/p1/save_variants/`, write),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [], entities })),
    http.get(`${apiBaseUrl}/category/`, () => HttpResponse.json({ ...emptyPage, count: 1, results: [{ id: 'cat-1', name: 'Bags', category_code: 'BG' }] })),
    http.get(`${apiBaseUrl}/*`, () => HttpResponse.json(emptyPage)),
  )
  return { sent, state }
}

function renderAt(path = '/inventory/products/p1', isStaff = true) {
  const Wrapper = createQueryWrapper()
  render(
    <AuthContext.Provider value={authSession(isStaff)}><Wrapper>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/inventory/products/:id" element={<ProductDetailPage />} />
          <Route path="/inventory/products/:id/edit" element={<ProductEditPage />} />
        </Routes>
      </MemoryRouter>
    </Wrapper></AuthContext.Provider>,
  )
}

const addButton = () => screen.findByRole('button', { name: 'Also sell from...' })

async function openDialog() {
  const user = userEvent.setup()
  const button = await addButton()
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
  return { user, select: screen.getByRole('combobox', { name: 'Entity' }) }
}

async function chooseAndSave(option: string) {
  const { user, select } = await openDialog()
  await user.click(select)
  await user.click(screen.getByRole('option', { name: option }))
  await user.click(screen.getByRole('button', { name: 'Add' }))
  return select
}

describe('adding a mirror', () => {
  it('offers only switched-on entities that neither own nor mirror the product, stopped mirrors included', async () => {
    serve({ mirrors: [east] })
    renderAt()
    const { user, select } = await openDialog()

    expect(select).toHaveFocus()
    await user.click(select)

    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['South Seller'])
  })

  it.each([
    ['no entity is left', { mirrors: [south, east] }],
    ['the product has no entity', { business_entity: null }],
  ])('disables the button when %s', async (_, overrides) => {
    serve(overrides)
    renderAt()

    const button = await addButton()
    // Wait for the entity options, so this is not the loading state.
    await screen.findByRole('heading', { name: 'Business entity' })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument())
    expect(button).toBeDisabled()
  })

  it.each([
    ['non-staff', {}, false],
    ['a mirror', { mirror_of: sourceOfMirror }, true],
  ])('hides the button for %s', async (_, overrides, isStaff) => {
    serve(overrides)
    renderAt(undefined, isStaff)

    await screen.findByRole('heading', { name: 'Canvas Bag' })
    expect(screen.queryByRole('button', { name: 'Also sell from...' })).not.toBeInTheDocument()
  })

  it('sends the chosen entity, closes the dialog and reloads the product', async () => {
    const api = serve()
    renderAt()

    await chooseAndSave('South Seller')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.sent).toEqual([{ url: expect.stringMatching(/\/product\/p1\/mirrors\/$/), body: { business_entity: 'e2' } }])
    await waitFor(() => expect(api.state.loads).toBe(2))
  })

  it('shows a SKU clash under the entity field and returns focus there', async () => {
    const message = 'SKU code BAG-RED is already used.'
    serve({}, { status: 400, body: { error: message } })
    renderAt()

    const select = await chooseAndSave('South Seller')

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(select).toHaveAccessibleDescription(message)
    expect(select).toBeInvalid()
    await waitFor(() => expect(select).toHaveFocus())
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('asks for an entity when saving without one', async () => {
    const api = serve()
    renderAt()
    const { user, select } = await openDialog()

    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(await screen.findByText('Choose an entity.')).toBeInTheDocument()
    await waitFor(() => expect(select).toHaveFocus())
    expect(api.sent).toEqual([])
  })

  it.each([
    ['a network error', 'network' as const, 'Network error. Please check your connection.'],
    ['a server error', { status: 500, body: {} }, 'Failed to add the mirror'],
  ])('shows a toast on %s', async (_, reply, message) => {
    serve({}, reply)
    renderAt()

    await chooseAndSave('South Seller')

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('mirror list', () => {
  it('shows the empty text on a source without mirrors', async () => {
    serve()
    renderAt()

    expect(await screen.findByText('No other entity sells this product')).toBeInTheDocument()
  })

  it('shows the page loading state while the product loads', async () => {
    serve()
    renderAt()

    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByText('No other entity sells this product')).not.toBeInTheDocument()
    // Settle, so this request does not land in the next test.
    expect(await screen.findByText('No other entity sells this product')).toBeInTheDocument()
  })

  it.each([
    ['Stop', south, false],
    ['Resume', east, true],
  ])('%s sends the mirror id and reloads the source product', async (action, mirror, isActive) => {
    const api = serve({ mirrors: [mirror] })
    renderAt()
    const row = await screen.findByRole('row', { name: new RegExp(mirror.business_entity_name) })
    expect(within(row).getByText(mirror.is_active ? 'Active' : 'Stopped')).toBeInTheDocument()

    await userEvent.click(within(row).getByRole('button', { name: `${action} ${mirror.business_entity_name}` }))

    await waitFor(() => expect(api.state.loads).toBe(2))
    expect(api.sent).toEqual([{ url: expect.stringMatching(new RegExp(`/product/${mirror.id}/mirror/$`)), body: { is_active: isActive } }])
  })

  it('shows a toast when stopping is refused', async () => {
    serve({ mirrors: [south] }, { status: 400, body: { error: 'Cannot stop it now.' } })
    renderAt()

    await userEvent.click(await screen.findByRole('button', { name: 'Stop South Seller' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cannot stop it now.'))
  })

  it('gives non-staff the list without actions', async () => {
    serve({ mirrors: [south] })
    renderAt(undefined, false)

    expect(await screen.findByRole('row', { name: /South Seller/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop South Seller' })).not.toBeInTheDocument()
  })
})

it('disables Add while the mirror is being saved', async () => {
  let release = () => {}
  serve({}, undefined, new Promise<void>(resolve => { release = resolve }))
  renderAt()

  await chooseAndSave('South Seller')

  expect(await screen.findByRole('button', { name: 'Adding…' })).toBeDisabled()
  // The open dialog hides the page behind it from the accessibility tree.
  expect(screen.getByRole('button', { name: 'Also sell from...', hidden: true })).toBeDisabled()
  release()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

it('disables Stop while the change is being saved', async () => {
  let release = () => {}
  serve({ mirrors: [south] }, undefined, new Promise<void>(resolve => { release = resolve }))
  renderAt()
  const stop = await screen.findByRole('button', { name: 'Stop South Seller' })

  await userEvent.click(stop)

  await waitFor(() => expect(stop).toBeDisabled())
  release()
  await waitFor(() => expect(stop).toBeEnabled())
})

const dimFields = ['dim1_key', 'dim2_key', 'dim1_options', 'dim2_options']

async function renameAndSave() {
  const user = userEvent.setup()
  renderAt('/inventory/products/p1/edit')
  const name = await screen.findByDisplayValue('Canvas Bag')
  await user.type(name, ' 2')
  await user.click(screen.getByRole('button', { name: 'Save Changes' }))
}

describe('mirror product', () => {
  it('saves an older mirror whose sizes were never stored, without sending or warning about them', async () => {
    const api = serve({ mirror_of: sourceOfMirror, business_entity: 'e2', dim1_key: '', dim1_options: [] })

    await renameAndSave()

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Product saved'))
    for (const field of dimFields) expect(api.sent[0].body).not.toHaveProperty(field)
    expect(api.sent[0].body).toMatchObject({ name: 'Canvas Bag 2' })
    expect(api.sent[1].url).toMatch(/save_variants/)
    expect(toast.warning).not.toHaveBeenCalled()
  })

  it('still sends the sizes of a product that is not a mirror', async () => {
    const api = serve()

    await renameAndSave()

    await waitFor(() => expect(api.sent).toHaveLength(2))
    expect(api.sent[0].body).toMatchObject({ dim1_key: 'Warna', dim1_options: ['Red'], dim2_key: '', dim2_options: [] })
  })

  it('says whose stock it sells from, with no mirror list and no entity select', async () => {
    serve({ mirror_of: sourceOfMirror, business_entity: 'e2' })
    renderAt()

    expect(await screen.findByText("Sells from North Seller's stock")).toBeInTheDocument()
    expect(screen.queryByText('No other entity sells this product')).not.toBeInTheDocument()
    expect(await screen.findByText('South Seller')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Business entity' })).not.toBeInTheDocument()
  })

  it('puts the stock note before a variant table with no editable stock', async () => {
    serve({ mirror_of: sourceOfMirror, business_entity: 'e2' })
    renderAt()

    const note = await screen.findByText("Sells from North Seller's stock")
    const table = screen.getByRole('row', { name: /BAG-RED/ }).closest('table')!
    expect(note.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(table).queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(within(table).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('locks variations and entity on edit, and saves a changed name, price and SKU code', async () => {
    const api = serve({ mirror_of: sourceOfMirror, business_entity: 'e2' })
    const user = userEvent.setup()
    renderAt('/inventory/products/p1/edit')

    expect(await screen.findByText("Sells from North Seller's stock")).toBeInTheDocument()
    expect(screen.getByText('Warna: Red')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tambah/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('remove-chip-Red')).not.toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Red/ })).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Business entity' })).not.toBeInTheDocument()

    const name = screen.getByDisplayValue('Canvas Bag')
    await user.clear(name)
    await user.type(name, 'South Bag')
    const sku = screen.getByDisplayValue('BAG-RED')
    await user.clear(sku)
    await user.type(sku, 'SOUTH-RED')
    const price = screen.getByDisplayValue('90000')
    await user.clear(price)
    await user.type(price, '95000')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(api.sent).toHaveLength(2))
    expect(api.sent[0].body).toMatchObject({ name: 'South Bag' })
    for (const field of ['business_entity', ...dimFields]) expect(api.sent[0].body).not.toHaveProperty(field)
    expect(api.sent[1].body).toEqual({
      variant_options: { Warna: ['Red'] },
      variants: [{ id: 'v1', variant_values: { Warna: 'Red' }, sku_variant_code: 'SOUTH-RED', base_price: 95000 }],
    })
  })
})

it.each([
  ['creating', () => useCreateMirror('p1'), { business_entity: 'e2' }],
  ['stopping', () => useSetMirrorActive(), { id: 'm2', is_active: false }],
])('%s a mirror marks product and variant queries stale', async (_, useMutationHook, variables) => {
  serve()
  const client = new QueryClient()
  const keys = [productKeys.detail('p1'), productVariantKeys.list({}), productVariantStockKeys.list({}), variantSearchKeys.list({})]
  keys.forEach(key => client.setQueryData(key, {}))
  const useAnyMutation = useMutationHook as () => { mutateAsync: (value: unknown) => Promise<unknown> }
  const { result } = renderHook(() => useAnyMutation(), {
    wrapper: ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })

  await act(() => result.current.mutateAsync('business_entity' in variables ? variables.business_entity : variables))

  expect(keys.map(key => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, true, true])
})
