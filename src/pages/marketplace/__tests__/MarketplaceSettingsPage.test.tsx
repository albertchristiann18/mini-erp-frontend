import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { MarketplaceConnection } from '../../../types/marketplace'
import MarketplaceSettingsPage from '../MarketplaceSettingsPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/useMarketplace', () => ({
  useMarketplaceConnections: vi.fn(),
  useCreateMarketplaceConnection: vi.fn(),
  useToggleMarketplaceConnection: vi.fn(),
  useDeleteMarketplaceConnection: vi.fn(),
}))

import {
  useMarketplaceConnections,
  useCreateMarketplaceConnection,
  useToggleMarketplaceConnection,
  useDeleteMarketplaceConnection,
} from '../../../hooks/api/useMarketplace'

const mockConnections = [
  { id: 'c1', company: 'co1', platform: 'SHOPEE' as const, display_name: 'My Shopee', is_active: true, shopee_shop: null, tiktok_shop: null, cdate: '', udate: '' },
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
  await user.click(connect)

  expect(await within(dialog).findByText('Name is already used')).toBeInTheDocument()
  expect(name).toHaveValue('Official Store')
  await user.clear(name)
  await user.type(name, 'TikTok Store')
  await user.click(connect)

  expect(mutateAsync).toHaveBeenNthCalledWith(1, { platform: 'TIKTOK', display_name: 'Official Store' })
  expect(mutateAsync).toHaveBeenNthCalledWith(2, { platform: 'TIKTOK', display_name: 'TikTok Store' })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Marketplace connected')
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
