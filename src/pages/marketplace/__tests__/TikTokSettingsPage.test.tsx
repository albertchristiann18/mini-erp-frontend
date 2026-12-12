import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import type { ApiError } from '../../../lib/errors'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { TikTokShop } from '../../../types/tiktok'
import TikTokSettingsPage from '../tiktok/TikTokSettingsPage'

vi.mock('../../../hooks/api/useMarketplace', () => ({
  useTikTokShops: vi.fn(),
  useCreateTikTokShop: vi.fn(),
  useUpdateTikTokShop: vi.fn(),
  useDeleteTikTokShop: vi.fn(),
  useRefreshTikTokToken: vi.fn(),
}))

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

import {
  useTikTokShops,
  useCreateTikTokShop,
  useUpdateTikTokShop,
  useDeleteTikTokShop,
  useRefreshTikTokToken,
} from '../../../hooks/api/useMarketplace'

const baseMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }
const shop: TikTokShop = {
  id: 's1', company: 'My Company', shop_id: 'shop123', shop_name: 'TikTok Shop',
  app_key: 'key123', access_token: 'tok', refresh_token: 'ref',
  token_expires_at: null, is_active: true, warehouse: null, cdate: '', udate: '',
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TikTokSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function setupHooks() {
  vi.mocked(useCreateTikTokShop).mockReturnValue(idleMutation())
  vi.mocked(useUpdateTikTokShop).mockReturnValue(idleMutation())
  vi.mocked(useDeleteTikTokShop).mockReturnValue(idleMutation())
  vi.mocked(useRefreshTikTokToken).mockReturnValue(idleMutation())
}

function showShops(...shops: TikTokShop[]) {
  vi.mocked(useTikTokShops).mockReturnValue(querySuccess({
    results: shops, count: shops.length, next: null, previous: null,
  }))
}

async function submitShopRename() {
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const dialog = screen.getByRole('dialog', { name: 'Edit TikTok Shop' })
  const name = within(dialog).getByDisplayValue('TikTok Shop')
  await userEvent.clear(name)
  await userEvent.type(name, 'Renamed Shop')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Update' }))
  return { dialog, name }
}

it('shows loading while waiting for connected shops', () => {
  vi.mocked(useTikTokShops).mockReturnValue({
    data: undefined, isLoading: true, isError: false, error: null, refetch: vi.fn(),
  } as never)
  setupHooks()

  renderPage()

  expect(screen.getByRole('status', { name: 'Loading' })).toBeVisible()
  expect(screen.queryByText('No shops connected')).not.toBeInTheDocument()
})

it('renders empty state', () => {
  showShops()
  setupHooks()

  renderPage()

  expect(screen.getByText('No shops connected')).toBeInTheDocument()
})

it('shows error state when list query fails', () => {
  vi.mocked(useTikTokShops).mockReturnValue({
    data: undefined,
    isLoading: false, isError: true,
    error: { status: 500, message: 'Failed to load TikTok shops' },
    refetch: vi.fn(),
  } as never)
  setupHooks()

  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load TikTok shops')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})

it('shows required field validation errors on empty submit', async () => {
  vi.mocked(useTikTokShops).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  setupHooks()

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /add shop/i }))
  await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

  expect(await screen.findByText('Company is required')).toBeInTheDocument()
})

it('app_secret not required on edit and shows placeholder', async () => {
  showShops(shop)
  setupHooks()

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /^edit$/i }))

  const appSecretInput = screen.getByPlaceholderText(/leave blank to keep current/i)
  expect(appSecretInput).toBeInTheDocument()
  expect(appSecretInput).not.toBeRequired()
})

it('clicking Edit prefills form with existing shop values', async () => {
  showShops(shop)
  setupHooks()

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /^edit$/i }))

  expect(screen.getByDisplayValue('My Company')).toBeInTheDocument()
  expect(screen.getByDisplayValue('shop123')).toBeInTheDocument()
  expect(screen.getByDisplayValue('TikTok Shop')).toBeInTheDocument()
  expect(screen.getByDisplayValue('key123')).toBeInTheDocument()
})

it('disables submit while in flight', async () => {
  vi.mocked(useTikTokShops).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateTikTokShop).mockReturnValue({
    mutate: vi.fn(), mutateAsync: vi.fn(() => new Promise(() => { /* never resolves */ })), isPending: true,
  } as never)
  vi.mocked(useUpdateTikTokShop).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteTikTokShop).mockReturnValue(baseMutation as never)
  vi.mocked(useRefreshTikTokToken).mockReturnValue(baseMutation as never)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /add shop/i }))

  const submitBtn = screen.getByRole('button', { name: /creating/i })
  expect(submitBtn).toBeDisabled()
})

it('distinguishes expired tokens from valid tokens in the shop list', () => {
  showShops(
    { ...shop, token_expires_at: '2000-01-01T00:00:00Z' },
    { ...shop, id: 's2', shop_id: 'shop456', shop_name: 'Second Shop', token_expires_at: '2999-01-01T00:00:00Z' },
  )
  setupHooks()

  renderPage()

  expect(within(screen.getByRole('row', { name: /TikTok Shop/ })).getByText('Expired')).toBeVisible()
  expect(within(screen.getByRole('row', { name: /Second Shop/ })).getByText('Valid')).toBeVisible()
})

it('reports a token refresh failure and confirms a successful retry', async () => {
  showShops(shop)
  setupHooks()
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useRefreshTikTokToken>['mutate']>()
    .mockImplementationOnce((id, options) => {
      options?.onError?.(new Error('Refresh unavailable'), id, undefined, context)
    })
    .mockImplementationOnce((id, options) => {
      options?.onSuccess?.(shop, id, undefined, context)
    })
  vi.mocked(useRefreshTikTokToken).mockReturnValue({ ...baseMutation, mutate } as never)

  renderPage()
  const refresh = screen.getByRole('button', { name: 'Refresh Token' })
  await userEvent.click(refresh)
  expect(mutate).toHaveBeenNthCalledWith(1, 's1', expect.any(Object))
  expect(vi.mocked(toast.error)).toHaveBeenCalledWith('Failed to refresh token')

  await userEvent.click(refresh)
  expect(mutate).toHaveBeenNthCalledWith(2, 's1', expect.any(Object))
  expect(vi.mocked(toast.success)).toHaveBeenCalledWith('Token refreshed')
})

it('updates the selected shop with an edited name and closes the form', async () => {
  showShops(shop)
  setupHooks()
  const mutateAsync = vi.fn().mockResolvedValue({ ...shop, shop_name: 'Renamed Shop' })
  vi.mocked(useUpdateTikTokShop).mockReturnValue({ ...baseMutation, mutateAsync } as never)

  renderPage()
  const { dialog } = await submitShopRename()

  expect(mutateAsync).toHaveBeenCalledWith({
    id: 's1',
    data: expect.objectContaining({ shop_name: 'Renamed Shop' }),
  })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(vi.mocked(toast.success)).toHaveBeenCalledWith('Shop updated')
})

it('shows a shop update failure and preserves the entered changes', async () => {
  showShops(shop)
  setupHooks()
  const error: ApiError = { status: 503, message: 'Service unavailable' }
  const mutateAsync = vi.fn().mockRejectedValue(error)
  vi.mocked(useUpdateTikTokShop).mockReturnValue({ ...baseMutation, mutateAsync } as never)

  renderPage()
  const { dialog, name } = await submitShopRename()

  await waitFor(() => expect(vi.mocked(toast.error)).toHaveBeenCalledWith('Failed to update shop'))
  expect(dialog).toBeVisible()
  expect(name).toHaveValue('Renamed Shop')
})

it('registers a new TikTok shop with the supplied warehouse and credentials', async () => {
  const user = userEvent.setup()
  showShops()
  setupHooks()
  const mutateAsync = vi.fn<ReturnType<typeof useCreateTikTokShop>['mutateAsync']>().mockResolvedValue(shop)
  vi.mocked(useCreateTikTokShop).mockReturnValue(idleMutation({ mutateAsync }))

  renderPage()
  await user.click(screen.getByRole('button', { name: 'Add Shop' }))
  const dialog = screen.getByRole('dialog', { name: 'Add TikTok Shop' })
  const [company, shopId, shopName, appKey, warehouse] = within(dialog).getAllByRole('textbox')
  await user.type(company, 'My Company')
  await user.type(shopId, 'shop123')
  await user.type(shopName, 'TikTok Shop')
  await user.type(appKey, 'fixture-key')
  await user.tab()
  await user.keyboard('fixture-secret')
  await user.type(warehouse, 'Warehouse A')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(mutateAsync).toHaveBeenCalledWith({
    company: 'My Company', shop_id: 'shop123', shop_name: 'TikTok Shop',
    app_key: 'fixture-key', app_secret: 'fixture-secret', warehouse: 'Warehouse A',
  })
  expect(toast.success).toHaveBeenCalledWith('Shop created')
})

it('deletes only the selected TikTok shop after confirming', async () => {
  const user = userEvent.setup()
  showShops(shop, { ...shop, id: 's2', shop_id: 'shop456', shop_name: 'Second Shop', is_active: false })
  setupHooks()
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useDeleteTikTokShop>['mutate']>()
    .mockImplementation((id, options) => options?.onSuccess?.(undefined, id, undefined, context))
  vi.mocked(useDeleteTikTokShop).mockReturnValue(idleMutation({ mutate }))

  renderPage()
  const row = within(screen.getByRole('row', { name: /second shop/i }))
  expect(row.getByText('Inactive')).toBeInTheDocument()
  await user.click(row.getByRole('button', { name: 'Delete' }))
  const dialog = screen.getByRole('dialog', { name: 'Delete Shop' })
  expect(mutate).not.toHaveBeenCalled()

  await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
  expect(mutate).toHaveBeenCalledWith('s2', expect.anything())
  expect(toast.success).toHaveBeenCalledWith('Shop deleted')
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})
