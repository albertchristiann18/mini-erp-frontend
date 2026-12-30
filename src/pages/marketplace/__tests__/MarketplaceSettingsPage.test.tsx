import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { idleMutation, queryError, queryPending, querySuccess } from '../../../test/queryHookFixtures'
import type { MarketplaceConnection } from '../../../types/marketplace'
import MarketplaceSettingsPage from '../MarketplaceSettingsPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/useMarketplace', () => ({
  useMarketplaceConnections: vi.fn(),
  useCreateMarketplaceConnection: vi.fn(),
  useToggleMarketplaceConnection: vi.fn(),
  useDeleteMarketplaceConnection: vi.fn(),
  useUpdateMarketplaceConnection: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
}))

vi.mock('../../../hooks/api/useRecap', () => ({ useFinanceScopeOptions: vi.fn() }))

const scopeOptions = {
  brands: [],
  entities: [{ id: 'e1', name: 'North Seller', brand_id: 'b1', is_active: true }, { id: 'e2', name: 'South Seller', brand_id: 'b1', is_active: true }],
}
beforeEach(() => vi.mocked(useFinanceScopeOptions).mockReturnValue(querySuccess(scopeOptions)))

import {
  useMarketplaceConnections,
  useCreateMarketplaceConnection,
  useToggleMarketplaceConnection,
  useDeleteMarketplaceConnection,
  useUpdateMarketplaceConnection,
} from '../../../hooks/api/useMarketplace'
import { useFinanceScopeOptions } from '../../../hooks/api/useRecap'

const mockConnections = [
  { id: 'c1', company: 'co1', platform: 'SHOPEE' as const, display_name: 'My Shopee', is_active: true, business_entity_id: 'e1', shopee_seller_username: '', shopee_shop_id: null, tiktok_shop_id: null, cdate: '', udate: '' },
]

const baseMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }

function setupConnectionHooks(connections: MarketplaceConnection[]) {
  vi.mocked(useMarketplaceConnections).mockReturnValue(querySuccess({
    results: connections, count: connections.length, next: null, previous: null,
  }))
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(idleMutation())
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(idleMutation())
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(idleMutation())
}

async function chooseEntity(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('combobox', { name: 'Business entity' }))
  await user.click(screen.getByRole('option', { name }))
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MarketplaceSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('renders connection list', () => {
  vi.mocked(useMarketplaceConnections).mockReturnValue({
    data: { results: mockConnections, count: 1, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(baseMutation as never)

  renderPage()

  expect(screen.getByText('My Shopee')).toBeInTheDocument()
})

it('shows error state when list query fails', () => {
  vi.mocked(useMarketplaceConnections).mockReturnValue({
    data: undefined,
    isLoading: false, isError: true,
    error: { status: 500, message: 'Failed to load connections' },
    refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(baseMutation as never)

  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load connections')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})

it('shows empty state when no connections', () => {
  vi.mocked(useMarketplaceConnections).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(baseMutation as never)

  renderPage()

  expect(screen.getByText(/no marketplaces connected yet/i)).toBeInTheDocument()
})

it('shows display_name required validation error on empty submit', async () => {
  vi.mocked(useMarketplaceConnections).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(baseMutation as never)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /connect marketplace/i }))
  await userEvent.click(screen.getByRole('button', { name: /^connect$/i }))

  expect(await screen.findByText('Display name is required')).toBeInTheDocument()
})

it('disables submit button while in flight', async () => {
  vi.mocked(useMarketplaceConnections).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue({
    mutate: vi.fn(), mutateAsync: vi.fn(() => new Promise(() => { /* never resolves */ })), isPending: true,
  } as never)
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(baseMutation as never)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /connect marketplace/i }))

  const submitBtn = screen.getByRole('button', { name: /connecting/i })
  expect(submitBtn).toBeDisabled()
})

it('preserves a rejected connection name and connects the selected platform after retry', async () => {
  const user = userEvent.setup()
  setupConnectionHooks([])
  const mutateAsync = vi.fn<ReturnType<typeof useCreateMarketplaceConnection>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 400, message: 'Invalid connection', fieldErrors: { display_name: 'Name is already used' } })
    .mockResolvedValueOnce({ ...mockConnections[0], id: 'connection-tiktok', platform: 'TIKTOK', display_name: 'TikTok Store' })
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))

  renderPage()
  await user.click(screen.getByRole('button', { name: 'Connect Marketplace' }))
  const dialog = screen.getByRole('dialog', { name: 'Connect Marketplace' })
  const name = within(dialog).getByRole('textbox')
  const connect = within(dialog).getByRole('button', { name: 'Connect' })
  await user.click(within(dialog).getByRole('button', { name: 'TikTok' }))
  await user.type(name, 'Official Store')
  await chooseEntity(user, 'South Seller')
  await user.click(connect)

  expect(await within(dialog).findByText('Name is already used')).toBeInTheDocument()
  expect(name).toHaveValue('Official Store')
  await user.clear(name)
  await user.type(name, 'TikTok Store')
  await user.click(connect)

  expect(mutateAsync).toHaveBeenNthCalledWith(1, { platform: 'TIKTOK', display_name: 'Official Store', business_entity_id: 'e2' })
  expect(mutateAsync).toHaveBeenNthCalledWith(2, { platform: 'TIKTOK', display_name: 'TikTok Store', business_entity_id: 'e2' })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Marketplace connected')
})

it('connects a Manual channel', async () => {
  const user = userEvent.setup()
  setupConnectionHooks([])
  const mutateAsync = vi.fn().mockResolvedValue({})
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Connect Marketplace' }))
  await user.click(screen.getByRole('button', { name: 'Manual' }))
  await user.type(screen.getByRole('textbox'), 'Shop Counter')
  await chooseEntity(user, 'North Seller')
  await user.click(screen.getByRole('button', { name: 'Connect' }))

  expect(mutateAsync).toHaveBeenCalledWith({ platform: 'MANUAL', display_name: 'Shop Counter', business_entity_id: 'e1' })
})

it('leaves the current connection active when a status change is rejected', async () => {
  const user = userEvent.setup()
  setupConnectionHooks(mockConnections)
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useToggleMarketplaceConnection>['mutate']>()
    .mockImplementation((id, options) => options?.onError?.(
      Object.assign(new Error('Status change rejected'), { status: 409 }), id, undefined, context,
    ))
  vi.mocked(useToggleMarketplaceConnection).mockReturnValue(idleMutation({ mutate }))

  renderPage()
  const connection = screen.getByRole('switch', { checked: true })
  await user.click(connection)

  expect(mutate).toHaveBeenCalledWith('c1', expect.anything())
  expect(toast.error).toHaveBeenCalledWith('Failed to toggle connection')
  expect(connection).toBeChecked()
})

it('cancels disconnect without a request and keeps confirmation open when disconnect fails', async () => {
  const user = userEvent.setup()
  setupConnectionHooks(mockConnections)
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useDeleteMarketplaceConnection>['mutate']>()
    .mockImplementationOnce((id, options) => options?.onError?.({ status: 500, message: 'Disconnect failed' }, id, undefined, context))
    .mockImplementationOnce((id, options) => options?.onSuccess?.(undefined, id, undefined, context))
  vi.mocked(useDeleteMarketplaceConnection).mockReturnValue(idleMutation({ mutate }))

  renderPage()
  const [, remove] = screen.getAllByRole('button', { name: '' })
  await user.click(remove)
  const heading = 'Disconnect Marketplace'
  await user.click(within(screen.getByRole('dialog', { name: heading })).getByRole('button', { name: 'Cancel' }))
  expect(mutate).not.toHaveBeenCalled()

  await user.click(remove)
  const dialog = screen.getByRole('dialog', { name: heading })
  const disconnect = within(dialog).getByRole('button', { name: 'Disconnect' })
  await user.click(disconnect)
  expect(toast.error).toHaveBeenCalledWith('Failed to disconnect')
  expect(dialog).toBeInTheDocument()

  await user.click(disconnect)
  expect(mutate).toHaveBeenCalledTimes(2)
  expect(mutate).toHaveBeenLastCalledWith('c1', expect.anything())
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Disconnected')
})

it('names the business entity of each channel', () => {
  setupConnectionHooks(mockConnections)
  renderPage()

  expect(screen.getByText('North Seller')).toBeInTheDocument()
})

it('requires a business entity before connecting a channel', async () => {
  const user = userEvent.setup()
  setupConnectionHooks([])
  const mutateAsync = vi.fn()
  vi.mocked(useCreateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  await user.click(screen.getByRole('button', { name: 'Connect Marketplace' }))
  await user.type(screen.getByRole('textbox'), 'Official Store')
  await user.click(screen.getByRole('button', { name: 'Connect' }))

  expect(await screen.findByText('Business entity is required')).toBeInTheDocument()
  expect(mutateAsync).not.toHaveBeenCalled()
})

it.each(['SHOPEE', 'MANUAL'] as const)('renames a %s channel without changing anything else', async platform => {
  const user = userEvent.setup()
  setupConnectionHooks([{ ...mockConnections[0], platform }])
  const mutateAsync = vi.fn().mockResolvedValue({})
  vi.mocked(useUpdateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  const [edit] = screen.getAllByRole('button', { name: '' })
  await user.click(edit)
  const name = screen.getByRole('textbox')
  await user.clear(name)
  await user.type(name, 'Renamed')
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(mutateAsync).toHaveBeenCalledWith({ id: 'c1', data: { display_name: 'Renamed' } })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

it('toasts a rejection that belongs to no visible field', async () => {
  const user = userEvent.setup()
  setupConnectionHooks(mockConnections)
  const mutateAsync = vi.fn().mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { cash_account_id: 'Cash account must belong to the entity' } })
  vi.mocked(useUpdateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  const [edit] = screen.getAllByRole('button', { name: '' })
  await user.click(edit)
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cash account must belong to the entity'))
})

it('renames a channel even when the hidden entity field would not validate', async () => {
  const user = userEvent.setup()
  setupConnectionHooks([{ ...mockConnections[0], business_entity_id: '' }])
  const mutateAsync = vi.fn().mockResolvedValue({})
  vi.mocked(useUpdateMarketplaceConnection).mockReturnValue(idleMutation({ mutateAsync }))
  renderPage()

  const [edit] = screen.getAllByRole('button', { name: '' })
  await user.click(edit)
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ id: 'c1', data: { display_name: 'My Shopee' } }))
})

const unavailable = { status: 503, message: 'Scopes unavailable' }

it.each([
  ['loading', () => queryPending<typeof scopeOptions>(), 'Loading business entity...'],
  ['failed', () => queryError<typeof scopeOptions, typeof unavailable>(unavailable, vi.fn()), 'Business entity failed to load'],
])('says on the channel card when the entity name is %s', (_state, result, text) => {
  vi.mocked(useFinanceScopeOptions).mockReturnValue(result() as never)
  setupConnectionHooks(mockConnections)
  renderPage()

  expect(screen.getByText(text)).toBeInTheDocument()
})

it.each([
  ['loading', () => queryPending<typeof scopeOptions>(), 'Loading business entities...'],
  ['empty', () => querySuccess({ brands: [], entities: [] }), 'No business entities yet. Set up a business entity first.'],
  ['failed', () => queryError<typeof scopeOptions, typeof unavailable>(unavailable, vi.fn()), 'Could not load business entities'],
  ['all switched off', () => querySuccess({ brands: [], entities: scopeOptions.entities.map(e => ({ ...e, is_active: false })) }), 'All business entities are switched off. Switch one on first.'],
])('explains a %s entity list on create', async (_state, result, text) => {
  vi.mocked(useFinanceScopeOptions).mockReturnValue(result() as never)
  setupConnectionHooks([])
  renderPage()

  await userEvent.click(screen.getByRole('button', { name: 'Connect Marketplace' }))

  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByText(text)).toBeInTheDocument()
  expect(dialog.queryByRole('combobox')).not.toBeInTheDocument()
})

it('offers no switched-off entity for a new channel', async () => {
  const [north, south] = scopeOptions.entities
  vi.mocked(useFinanceScopeOptions).mockReturnValue(querySuccess({ brands: [], entities: [north, { ...south, is_active: false }] }))
  setupConnectionHooks([])
  renderPage()

  await userEvent.click(screen.getByRole('button', { name: 'Connect Marketplace' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Business entity' }))

  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['North Seller'])
})
