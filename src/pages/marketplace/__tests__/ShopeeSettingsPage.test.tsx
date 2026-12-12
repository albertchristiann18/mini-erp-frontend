import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { ShopeeShop } from '../../../types/shopee'
import ShopeeSettingsPage from '../shopee/ShopeeSettingsPage'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('../../../hooks/api/useMarketplace', () => ({
  useShopeeShops: vi.fn(),
  useCreateShopeeShop: vi.fn(),
  useDeleteShopeeShop: vi.fn(),
  useTriggerShopeeSync: vi.fn(),
}))

import {
  useShopeeShops,
  useCreateShopeeShop,
  useDeleteShopeeShop,
  useTriggerShopeeSync,
} from '../../../hooks/api/useMarketplace'

const baseMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }
const shop: ShopeeShop = {
  id: 'shop-1', shop_name: 'Example Shop', shop_id: 100, partner_id: 200,
  access_token: 'fixture-access', refresh_token: 'fixture-refresh',
  is_active: true, token_expires_at: null, created_at: '', updated_at: '',
}

function setupShopHooks(shops: ShopeeShop[]) {
  vi.mocked(useShopeeShops).mockReturnValue(querySuccess({
    results: shops, count: shops.length, next: null, previous: null,
  }))
  vi.mocked(useCreateShopeeShop).mockReturnValue(idleMutation())
  vi.mocked(useDeleteShopeeShop).mockReturnValue(idleMutation())
  vi.mocked(useTriggerShopeeSync).mockReturnValue(idleMutation())
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ShopeeSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it('renders empty state', () => {
  vi.mocked(useShopeeShops).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useTriggerShopeeSync).mockReturnValue(baseMutation as never)

  renderPage()

  expect(screen.getByText('No shops connected')).toBeInTheDocument()
})

it('shows error state when list query fails', () => {
  vi.mocked(useShopeeShops).mockReturnValue({
    data: undefined,
    isLoading: false, isError: true,
    error: { status: 500, message: 'Failed to load shops' },
    refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useTriggerShopeeSync).mockReturnValue(baseMutation as never)

  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Failed to load shops')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})

it('shows required field validation errors on empty submit', async () => {
  vi.mocked(useShopeeShops).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useDeleteShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useTriggerShopeeSync).mockReturnValue(baseMutation as never)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /add shop/i }))
  await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

  expect(await screen.findByText('Shop name is required')).toBeInTheDocument()
})

it('disables submit while in flight', async () => {
  vi.mocked(useShopeeShops).mockReturnValue({
    data: { results: [], count: 0, next: null, previous: null },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  } as never)
  vi.mocked(useCreateShopeeShop).mockReturnValue({
    mutate: vi.fn(), mutateAsync: vi.fn(() => new Promise(() => { /* never resolves */ })), isPending: true,
  } as never)
  vi.mocked(useDeleteShopeeShop).mockReturnValue(baseMutation as never)
  vi.mocked(useTriggerShopeeSync).mockReturnValue(baseMutation as never)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /add shop/i }))

  const submitBtn = screen.getByRole('button', { name: /creating/i })
  expect(submitBtn).toBeDisabled()
})

it('keeps shop details after a rejected name and saves the corrected shop', async () => {
  setupShopHooks([])
  const apiError = { status: 400, message: 'Validation failed.', fieldErrors: { shop_name: 'Shop name already exists' } }
  const mutateAsync = vi.fn<ReturnType<typeof useCreateShopeeShop>['mutateAsync']>()
    .mockRejectedValueOnce(apiError)
    .mockResolvedValueOnce({ ...shop, shop_id: 123, partner_id: 456, shop_name: 'New Shop Name' })
  vi.mocked(useCreateShopeeShop).mockReturnValue(idleMutation({ mutateAsync }))

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /add shop/i }))

  const dialog = screen.getByRole('dialog', { name: /add shopee shop/i })
  // Fill all required fields to pass Zod validation and reach mutateAsync
  // textboxes: shop_name, access_token, refresh_token; spinbuttons: shop_id, partner_id; partner_key is type=password
  const textboxes = within(dialog).getAllByRole('textbox')
  const spinbuttons = within(dialog).getAllByRole('spinbutton')
  const passwordInputs = dialog.querySelectorAll('input[type="password"]')
  await userEvent.type(textboxes[0], 'My Shop')         // shop_name
  await userEvent.type(spinbuttons[0], '123')             // shop_id
  await userEvent.type(spinbuttons[1], '456')             // partner_id
  await userEvent.type(passwordInputs[0] as HTMLElement, 'key123')  // partner_key
  await userEvent.type(textboxes[1], 'token123')         // access_token
  await userEvent.type(textboxes[2], 'refresh123')       // refresh_token
  await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

  expect(await screen.findByText('Shop name already exists')).toBeInTheDocument()
  expect(textboxes[0]).toHaveValue('My Shop')
  await userEvent.clear(textboxes[0])
  await userEvent.type(textboxes[0], 'New Shop Name')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(mutateAsync).toHaveBeenLastCalledWith({
    shop_name: 'New Shop Name', shop_id: 123, partner_id: 456,
    partner_key: 'key123', access_token: 'token123', refresh_token: 'refresh123', token_expires_at: null,
  })
  expect(toast.success).toHaveBeenCalledWith('Shop created')
})

it('identifies expired credentials and reports the selected shop sync outcome', async () => {
  const user = userEvent.setup()
  setupShopHooks([
    { ...shop, id: 'expired-shop', shop_name: 'Archived Shop', is_active: false, token_expires_at: '2000-01-01T00:00:00Z' },
    { ...shop, id: 'current-shop', shop_name: 'Current Shop', shop_id: 101 },
  ])
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useTriggerShopeeSync>['mutate']>()
    .mockImplementationOnce((id, options) => options?.onError?.(Object.assign(new Error('Sync failed'), { status: 500 }), id, undefined, context))
    .mockImplementationOnce((id, options) => options?.onSuccess?.({ status: 'queued' }, id, undefined, context))
  vi.mocked(useTriggerShopeeSync).mockReturnValue(idleMutation({ mutate }))
  renderPage()

  const archived = within(screen.getByRole('row', { name: /archived shop/i }))
  expect(archived.getByText('Expired')).toBeInTheDocument()
  expect(archived.getByText('Inactive')).toBeInTheDocument()
  const current = within(screen.getByRole('row', { name: /current shop/i }))
  expect(current.getByText('Valid')).toBeInTheDocument()

  const sync = current.getByRole('button', { name: 'Sync Now' })
  await user.click(sync)
  expect(toast.error).toHaveBeenCalledWith('Failed to trigger sync')
  await user.click(sync)
  expect(toast.success).toHaveBeenCalledWith('Sync triggered')
  expect(mutate).toHaveBeenCalledTimes(2)
  expect(mutate).toHaveBeenNthCalledWith(1, 'current-shop', expect.anything())
  expect(mutate).toHaveBeenNthCalledWith(2, 'current-shop', expect.anything())
})

it('requires confirmation before deleting the chosen Shopee shop', async () => {
  const user = userEvent.setup()
  setupShopHooks([shop])
  const context = { client: new QueryClient(), meta: undefined }
  const mutate = vi.fn<ReturnType<typeof useDeleteShopeeShop>['mutate']>()
    .mockImplementationOnce((id, options) => options?.onError?.({ status: 500, message: 'Delete failed' }, id, undefined, context))
    .mockImplementationOnce((id, options) => options?.onSuccess?.(undefined, id, undefined, context))
  vi.mocked(useDeleteShopeeShop).mockReturnValue(idleMutation({ mutate }))
  renderPage()

  const remove = within(screen.getByRole('row', { name: /example shop/i })).getByRole('button', { name: 'Delete' })
  await user.click(remove)
  const firstDialog = within(screen.getByRole('dialog', { name: 'Delete Shop' }))
  await user.click(firstDialog.getByRole('button', { name: 'Cancel' }))
  expect(mutate).not.toHaveBeenCalled()

  await user.click(remove)
  const dialog = screen.getByRole('dialog', { name: 'Delete Shop' })
  const confirm = within(dialog).getByRole('button', { name: 'Delete' })
  await user.click(confirm)
  expect(toast.error).toHaveBeenCalledWith('Failed to delete shop')
  expect(dialog).toBeInTheDocument()

  await user.click(confirm)
  expect(mutate).toHaveBeenCalledTimes(2)
  expect(mutate).toHaveBeenLastCalledWith('shop-1', expect.anything())
  expect(toast.success).toHaveBeenCalledWith('Shop deleted')
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})
