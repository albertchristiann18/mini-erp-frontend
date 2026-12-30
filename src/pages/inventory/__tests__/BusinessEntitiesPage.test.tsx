import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import BusinessEntitiesPage from '../BusinessEntitiesPage'
import { AuthContext } from '../../../contexts/AuthContext'
import { toast } from '../../../lib/toast'
import { apiBaseUrl, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

registerApiServer()
beforeEach(() => vi.clearAllMocks())

const north = { id: 'e1', name: 'North Seller', brand_id: 'b1', brand_name: 'Acme', is_active: true, cdate: '', udate: '' }
const south = { ...north, id: 'e2', name: 'South Seller', is_active: false }
const brands = [{ id: 'b1', name: 'Acme', is_active: true }, { id: 'b9', name: 'Old Brand', is_active: false }]
const switchOffText = 'It can no longer be chosen for new products, orders or channels. Its reports and past records stay. You can no longer add stock with a cost to its products by hand. Orders already placed can still be received.'

interface Refusal { status: number; body: Record<string, string | string[]> }

function serve({ rows = [north, south], count, scopeBrands = brands, refusal, gate }: {
  rows?: (typeof north)[]
  count?: number
  scopeBrands?: typeof brands
  refusal?: Refusal
  gate?: Promise<void>
} = {}) {
  let entities = rows
  const posts: unknown[] = []
  const patches: unknown[] = []
  const queries: string[] = []
  const reply = async () => {
    await gate
    return refusal ? HttpResponse.json(refusal.body, { status: refusal.status }) : undefined
  }
  server.use(
    http.get(`${apiBaseUrl}/legal-entities/`, ({ request }) => {
      const query = new URL(request.url).searchParams
      queries.push(query.toString())
      const results = entities.filter(e => e.name.includes(query.get('search') ?? ''))
      return HttpResponse.json({ count: count ?? results.length, next: null, previous: null, results })
    }),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: scopeBrands, entities })),
    http.post(`${apiBaseUrl}/legal-entities/`, async ({ request }) => {
      const body = await request.json() as { name: string }
      posts.push(body)
      const refused = await reply()
      if (refused) return refused
      const created = { ...north, id: 'e3', name: body.name }
      entities = [...entities, created]
      return HttpResponse.json(created, { status: 201 })
    }),
    http.patch(`${apiBaseUrl}/legal-entities/:id/`, async ({ request, params }) => {
      const body = await request.json() as Partial<typeof north>
      patches.push(body)
      const refused = await reply()
      if (refused) return refused
      entities = entities.map(e => e.id === params.id ? { ...e, ...body } : e)
      return HttpResponse.json(entities.find(e => e.id === params.id))
    }),
  )
  return { posts, patches, queries }
}

function Where() {
  return <p data-testid="where">{useLocation().search}</p>
}

function renderPage({ path = '/inventory/business-entities', isStaff = true, role = 'admin' } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <AuthContext.Provider value={authSession(isStaff, role)}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <BusinessEntitiesPage />
          <Where />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
  return userEvent.setup()
}

const rowOf = async (name: string) => screen.findByRole('row', { name: new RegExp(name) })
const dialogOf = (name: string) => screen.getByRole('dialog', { name })

async function openCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'New Business Entity' }))
  return dialogOf('New Business Entity')
}

async function chooseBrand(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('combobox', { name: /Brand/ }))
  await user.click(screen.getByRole('option', { name }))
}

it('lists each entity with its brand and status', async () => {
  serve()
  renderPage()

  expect(await rowOf('North Seller')).toHaveTextContent(/North Seller.*Acme.*Active/)
  expect(await rowOf('South Seller')).toHaveTextContent('Inactive')
  expect(screen.getByRole('heading', { name: 'Business Entities' })).toBeInTheDocument()
  expect(screen.getByText('Legal sellers (PT or CV). Each one belongs to a brand.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
})

it('shows loading, then a failure with a retry that recovers', async () => {
  serve()
  server.use(http.get(`${apiBaseUrl}/legal-entities/`, () => HttpResponse.json({ detail: 'Boom' }, { status: 500 }), { once: true }))
  const user = renderPage()

  expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
  await user.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await rowOf('North Seller')).toBeInTheDocument()
})

it('says when there are no entities yet', async () => {
  serve({ rows: [] })
  renderPage()

  expect(await screen.findByText('No business entities yet')).toBeInTheDocument()
})

it('says when a search finds nothing', async () => {
  serve()
  const user = renderPage()
  await user.type(screen.getByRole('textbox', { name: 'Search business entities' }), 'Zed{Enter}')

  expect(await screen.findByText('No business entity matches "Zed"')).toBeInTheDocument()
  expect(screen.queryByText('No business entities yet')).not.toBeInTheDocument()
})

it('keeps the search and page in the URL and returns to page 1 on a new search', async () => {
  const api = serve({ count: 40 })
  const user = renderPage({ path: '/inventory/business-entities?page=2' })
  await rowOf('North Seller')
  expect(api.queries).toEqual(['page=2'])

  await user.type(screen.getByRole('textbox', { name: 'Search business entities' }), 'North{Enter}')

  await waitFor(() => expect(api.queries).toEqual(['page=2', 'page=1&search=North']))
  expect(screen.getByTestId('where')).toHaveTextContent('?search=North')

  await user.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('?search=North&page=2'))
})

it('shows no write controls to a staff user who is not an admin', async () => {
  serve()
  renderPage({ isStaff: true, role: 'finance' })

  await rowOf('North Seller')
  expect(screen.queryByRole('button', { name: 'New Business Entity' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Switch/ })).not.toBeInTheDocument()
})

it('shows the write controls to an admin who is not staff', async () => {
  serve()
  renderPage({ isStaff: false, role: 'admin' })

  const row = await rowOf('North Seller')
  expect(screen.getByRole('button', { name: 'New Business Entity' })).toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'Edit North Seller' })).toHaveTextContent('Edit')
  expect(within(row).getByRole('button', { name: 'Switch off North Seller' })).toHaveTextContent('Switch off')
  expect(screen.getByRole('button', { name: 'Switch on South Seller' })).toHaveTextContent('Switch on')
})

it('creates an entity under an active brand with a trimmed name', async () => {
  const api = serve()
  const user = renderPage()
  const dialog = await openCreate(user)
  expect(within(dialog).getByText('The brand cannot be changed later.')).toBeInTheDocument()
  expect(within(dialog).getByText('A manual sales channel is created too.')).toBeInTheDocument()

  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), '  East Seller ')
  await user.click(await within(dialog).findByRole('combobox', { name: /Brand/ }))
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Acme'])
  await user.click(screen.getByRole('option', { name: 'Acme' }))
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(api.posts).toEqual([{ name: 'East Seller', brand_id: 'b1' }])
  expect(toast.success).toHaveBeenCalledWith('Business entity created')
  expect(await rowOf('East Seller')).toBeInTheDocument()
})

it('requires a name of at most 255 characters and a brand', async () => {
  const api = serve()
  const user = renderPage()
  const dialog = await openCreate(user)
  await within(dialog).findByRole('combobox', { name: /Brand/ })
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  expect(await within(dialog).findByText('Name is required')).toBeInTheDocument()
  expect(within(dialog).getByText('Brand is required')).toBeInTheDocument()

  await user.click(within(dialog).getByRole('textbox', { name: /Name/ }))
  await user.paste('x'.repeat(256))
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  expect(await within(dialog).findByText('Name must be 255 characters or fewer')).toBeInTheDocument()
  expect(api.posts).toEqual([])
})

it.each([
  ['name', 'A business entity with this name already exists.'],
  ['brand_id', 'This brand is not available.'],
])('shows a server refusal of %s at its field', async (field, message) => {
  serve({ refusal: { status: 400, body: { [field]: [message] } } })
  const user = renderPage()
  const dialog = await openCreate(user)
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'East Seller')
  await chooseBrand(user, 'Acme')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  const shown = await within(dialog).findByText(message)
  const control = field === 'name'
    ? within(dialog).getByRole('textbox', { name: /Name/ })
    : within(dialog).getByRole('combobox', { name: /Brand/ })
  expect(control).toHaveAccessibleDescription(message)
  await waitFor(() => expect(control).toHaveFocus())
  expect(shown).toBeVisible()
  expect(toast.error).not.toHaveBeenCalled()
})

it('disables submit while saving', async () => {
  let release = () => {}
  const api = serve({ gate: new Promise<void>(resolve => { release = resolve }) })
  const user = renderPage()
  const dialog = await openCreate(user)
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'East Seller')
  await chooseBrand(user, 'Acme')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  expect(await within(dialog).findByRole('button', { name: 'Saving...' })).toBeDisabled()
  release()
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(api.posts).toHaveLength(1)
})

it('asks to create a brand first only after a successful reply with no active brand', async () => {
  serve({ scopeBrands: [brands[1]] })
  const user = renderPage()
  const dialog = await openCreate(user)

  expect(await within(dialog).findByRole('link', { name: 'Create a brand first' })).toHaveAttribute('href', '/inventory/brands')
  expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Create' })).toBeDisabled()
})

it('shows brands loading and failing separately, with a retry', async () => {
  serve()
  let fail = () => {}
  const gate = new Promise<void>(resolve => { fail = resolve })
  server.use(http.get(`${apiBaseUrl}/finance/scopes/`, async () => {
    await gate
    return HttpResponse.json({ detail: 'Boom' }, { status: 500 })
  }, { once: true }))
  const user = renderPage()
  const dialog = await openCreate(user)

  expect(within(dialog).getByRole('status', { name: /loading/i })).toBeInTheDocument()
  expect(within(dialog).queryByRole('link', { name: 'Create a brand first' })).not.toBeInTheDocument()
  fail()
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Boom')
  expect(within(dialog).queryByRole('link', { name: 'Create a brand first' })).not.toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Retry' }))

  expect(await within(dialog).findByRole('combobox', { name: /Brand/ })).toBeInTheDocument()
})

it('renames an entity without sending its brand, which is plain text', async () => {
  const api = serve()
  const user = renderPage()
  await user.click(within(await rowOf('North Seller')).getByRole('button', { name: 'Edit North Seller' }))
  const dialog = dialogOf('Edit Business Entity')
  expect(within(dialog).getByText('Acme')).toBeInTheDocument()
  expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument()

  const name = within(dialog).getByRole('textbox', { name: /Name/ })
  expect(name).toHaveValue('North Seller')
  await user.clear(name)
  await user.type(name, 'North Trading')
  await user.click(within(dialog).getByRole('button', { name: 'Update' }))

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(api.patches).toEqual([{ name: 'North Trading' }])
  expect(toast.success).toHaveBeenCalledWith('Business entity updated')
  expect(await rowOf('North Trading')).toBeInTheDocument()
})

it('switches off only after confirmation', async () => {
  const api = serve()
  const user = renderPage()
  const row = await rowOf('North Seller')
  await user.click(within(row).getByRole('button', { name: 'Switch off North Seller' }))
  const dialog = dialogOf('Switch off North Seller?')
  expect(within(dialog).getByText(switchOffText)).toBeInTheDocument()

  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(dialog).not.toBeInTheDocument()
  expect(api.patches).toEqual([])

  await user.click(within(row).getByRole('button', { name: 'Switch off North Seller' }))
  await user.click(within(dialogOf('Switch off North Seller?')).getByRole('button', { name: 'Switch off' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(api.patches).toEqual([{ is_active: false }])
  expect(await within(row).findByRole('button', { name: 'Switch on North Seller' })).toBeInTheDocument()
  expect(toast.success).toHaveBeenCalledWith('Business entity switched off')
})

it('keeps the confirmation open and shows why a switch off was refused', async () => {
  let release = () => {}
  serve({ refusal: { status: 403, body: { detail: 'Not allowed.' } }, gate: new Promise<void>(resolve => { release = resolve }) })
  const user = renderPage()
  await user.click(within(await rowOf('North Seller')).getByRole('button', { name: 'Switch off North Seller' }))
  const dialog = dialogOf('Switch off North Seller?')
  await user.click(within(dialog).getByRole('button', { name: 'Switch off' }))

  const confirm = within(dialog).getByRole('button', { name: 'Switch off' })
  await waitFor(() => expect(confirm).toBeDisabled())
  // A browser drops focus from a button that becomes disabled; jsdom does not, and ignores blur() on it.
  dialog.focus()
  expect(confirm).not.toHaveFocus()
  release()

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not allowed.'))
  expect(dialog).toBeInTheDocument()
  await waitFor(() => expect(confirm).toHaveFocus())
})

it('switches on without confirmation, keeping focus and sending once while running', async () => {
  let release = () => {}
  const api = serve({ gate: new Promise<void>(resolve => { release = resolve }) })
  const user = renderPage()
  const button = within(await rowOf('South Seller')).getByRole('button', { name: 'Switch on South Seller' })
  button.focus()
  await user.keyboard('{Enter}')

  await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
  await user.keyboard('{Enter}')
  expect(button).toHaveFocus()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  release()

  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Business entity switched on'))
  expect(api.patches).toEqual([{ is_active: true }])
})

it('shows why a switch on was refused', async () => {
  serve({ refusal: { status: 403, body: { detail: 'Not allowed.' } } })
  const user = renderPage()
  await user.click(within(await rowOf('South Seller')).getByRole('button', { name: 'Switch on South Seller' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not allowed.'))
})

it.each([
  [{ detail: 'Not allowed.' }, 'Not allowed.'],
  [{ non_field_errors: ['Already taken.'] }, 'Already taken.'],
  [{ error: 'No manual channel.' }, 'No manual channel.'],
])('toasts a refusal that names no field: %o', async (body, message) => {
  serve({ refusal: { status: 400, body: body as Record<string, string> } })
  const user = renderPage()
  const dialog = await openCreate(user)
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'East Seller')
  await chooseBrand(user, 'Acme')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))
  expect(dialog).toBeInTheDocument()
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveFocus())
})

const overlay = () => document.querySelector('.bg-black\\/50') as HTMLElement

it('cannot be closed while a save is running', async () => {
  let release = () => {}
  serve({ gate: new Promise<void>(resolve => { release = resolve }) })
  const user = renderPage()
  const dialog = await openCreate(user)
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'East Seller')
  await chooseBrand(user, 'Acme')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))
  await within(dialog).findByRole('button', { name: 'Saving...' })

  await user.click(overlay())
  expect(dialog).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(dialog).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(dialog).toBeInTheDocument()
  release()

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})

it('cannot close the switch off confirmation while it is running', async () => {
  let release = () => {}
  serve({ gate: new Promise<void>(resolve => { release = resolve }) })
  const user = renderPage()
  await user.click(within(await rowOf('North Seller')).getByRole('button', { name: 'Switch off North Seller' }))
  const dialog = dialogOf('Switch off North Seller?')
  await user.click(within(dialog).getByRole('button', { name: 'Switch off' }))
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Switch off' })).toBeDisabled())

  await user.click(overlay())
  expect(dialog).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(dialog).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(dialog).toBeInTheDocument()
  release()

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})

it('focuses the name on open and returns focus to the create button', async () => {
  serve()
  const user = renderPage()
  const dialog = await openCreate(user)
  expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveFocus()

  await user.keyboard('{Escape}')

  await waitFor(() => expect(screen.getByRole('button', { name: 'New Business Entity' })).toHaveFocus())
})

it('focuses the name on open and returns focus to the edit button after saving', async () => {
  serve()
  const user = renderPage()
  const opener = within(await rowOf('North Seller')).getByRole('button', { name: 'Edit North Seller' })
  await user.click(opener)
  const dialog = dialogOf('Edit Business Entity')
  expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveFocus()

  await user.click(within(dialog).getByRole('button', { name: 'Update' }))

  await waitFor(() => expect(opener).toHaveFocus())
})

it.each(['Cancel', 'Switch off'])('returns focus to the switch button after %s', async choice => {
  serve()
  const user = renderPage()
  const row = await rowOf('North Seller')
  const opener = within(row).getByRole('button', { name: 'Switch off North Seller' })
  await user.click(opener)

  await user.click(within(dialogOf('Switch off North Seller?')).getByRole('button', { name: choice }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await waitFor(() => expect(opener).toHaveFocus())
})
