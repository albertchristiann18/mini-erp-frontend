import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { vi, it, expect } from 'vitest'
import type { useAuth } from '../../../contexts/AuthContext'
import type {
  useCompanyMarketplaces, useCreateCompanyMarketplace, useDeleteCompanyMarketplace, useUpdateCompanyMarketplace,
} from '../../../hooks/api/inventory'
import { toast } from '../../../lib/toast'
import type { ApiError } from '../../../lib/errors'
import { authSession, idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import type { CompanyMarketplace } from '../../../types/inventory'
import MarketplacesPage from '../MarketplacesPage'

const mockUseCompanyMarketplaces = vi.fn()
const mockUseCreateCompanyMarketplace = vi.fn()
const mockUseUpdateCompanyMarketplace = vi.fn()
const mockUseDeleteCompanyMarketplace = vi.fn()
const mockUseAuth = vi.fn()

vi.mock('../../../hooks/api/inventory', () => ({
  useCompanyMarketplaces: (...args: unknown[]) => mockUseCompanyMarketplaces(...args),
  useCreateCompanyMarketplace: (...args: unknown[]) => mockUseCreateCompanyMarketplace(...args),
  useUpdateCompanyMarketplace: (...args: unknown[]) => mockUseUpdateCompanyMarketplace(...args),
  useDeleteCompanyMarketplace: (...args: unknown[]) => mockUseDeleteCompanyMarketplace(...args),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: (...args: unknown[]) => mockUseAuth(...args),
}))

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MarketplacesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function openCreateDialog() {
  renderPage()
  await userEvent.click(screen.getByRole('button', { name: /new marketplace/i }))
  return screen.getByRole('dialog', { name: 'New Marketplace' })
}

const mockMarketplaces: CompanyMarketplace[] = [
  { id: 'm1', company_id: 'c1', name: 'Shopee', is_active: true, cdate: '', udate: '' },
  { id: 'm2', company_id: 'c1', name: 'Tokopedia', is_active: true, cdate: '', udate: '' },
]

const baseListHook = { data: { results: mockMarketplaces, count: 2, next: null, previous: null }, isLoading: false, isError: false, error: null, refetch: vi.fn() }
const emptyListHook = { data: { results: [], count: 0, next: null, previous: null }, isLoading: false, isError: false, error: null, refetch: vi.fn() }
const baseMutateMock = { mutateAsync: vi.fn(), isPending: false }

function mockStaffCreate(mutateAsync: typeof baseMutateMock.mutateAsync) {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(emptyListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue({ ...baseMutateMock, mutateAsync })
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)
}

it('test_renders_list', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(baseListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  expect(screen.getByText('Shopee')).toBeInTheDocument()
  expect(screen.getByText('Tokopedia')).toBeInTheDocument()
})

it('test_empty_state', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(emptyListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  expect(screen.getByText('No marketplaces yet')).toBeInTheDocument()
})

it('test_shows_new_button_for_staff', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(emptyListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  expect(screen.getByText('New Marketplace')).toBeInTheDocument()
})

it('test_hides_new_button_for_non_staff', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: false } })
  mockUseCompanyMarketplaces.mockReturnValue({ ...baseListHook })
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  expect(screen.queryByText('New Marketplace')).not.toBeInTheDocument()
})

it('test_shows_delete_button_for_staff', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(baseListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  const { container } = renderPage()

  expect(container.querySelector('.lucide-trash2')).toBeInTheDocument()
})

it('shows error state when list query fails', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: true,
    error: { status: 500, message: 'Server error' },
    refetch: vi.fn(),
  })
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(screen.getByText('Server error')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
})

it('shows name required validation error when form submitted empty', async () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(emptyListHook)
  mockUseCreateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /new marketplace/i }))
  await userEvent.click(screen.getByRole('button', { name: /create/i }))

  expect(await screen.findByText('Name is required')).toBeInTheDocument()
})

it('disables submit button while request is in flight', async () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseCompanyMarketplaces.mockReturnValue(emptyListHook)
  const mutateAsync = vi.fn(() => new Promise(() => { /* never resolves */ }))
  mockUseCreateCompanyMarketplace.mockReturnValue({ mutateAsync, isPending: true })
  mockUseUpdateCompanyMarketplace.mockReturnValue(baseMutateMock)
  mockUseDeleteCompanyMarketplace.mockReturnValue(baseMutateMock)

  renderPage()

  await userEvent.click(screen.getByRole('button', { name: /new marketplace/i }))

  const submitBtn = screen.getByRole('button', { name: /saving/i })
  expect(submitBtn).toBeDisabled()
})

it('creates an inactive marketplace and closes the form after saving', async () => {
  const mutateAsync = vi.fn().mockResolvedValue({
    id: 'm3', company_id: 'c1', name: 'Lazada', is_active: false, cdate: '', udate: '',
  })
  mockStaffCreate(mutateAsync)

  const dialog = await openCreateDialog()
  await userEvent.type(within(dialog).getByPlaceholderText('Marketplace name'), 'Lazada')
  await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Active' }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

  expect(mutateAsync).toHaveBeenCalledWith({ name: 'Lazada', is_active: false })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(vi.mocked(toast.success)).toHaveBeenCalledWith('Marketplace created')
})

it('keeps the marketplace form open and shows a rejected name', async () => {
  const error: ApiError = {
    status: 400,
    message: 'Invalid marketplace',
    fieldErrors: { name: 'This marketplace name is already in use' },
  }
  mockStaffCreate(vi.fn().mockRejectedValue(error))

  const dialog = await openCreateDialog()
  const name = within(dialog).getByPlaceholderText('Marketplace name')
  await userEvent.type(name, 'Shopee')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

  expect(await within(dialog).findByText('This marketplace name is already in use')).toBeVisible()
  expect(name).toHaveValue('Shopee')
})

function mockStaffList() {
  mockUseAuth.mockReturnValue(authSession(true) satisfies ReturnType<typeof useAuth>)
  mockUseCompanyMarketplaces.mockReturnValue(querySuccess(baseListHook.data) satisfies ReturnType<typeof useCompanyMarketplaces>)
  mockUseCreateCompanyMarketplace.mockReturnValue(idleMutation() satisfies ReturnType<typeof useCreateCompanyMarketplace>)
  mockUseUpdateCompanyMarketplace.mockReturnValue(idleMutation() satisfies ReturnType<typeof useUpdateCompanyMarketplace>)
  mockUseDeleteCompanyMarketplace.mockReturnValue(idleMutation() satisfies ReturnType<typeof useDeleteCompanyMarketplace>)
}

it('searches by name on Enter and through the Search button', async () => {
  const user = userEvent.setup()
  mockStaffList()
  mockUseCompanyMarketplaces.mockImplementation(((params) => {
    const results = params?.search
      ? mockMarketplaces.filter(marketplace => marketplace.name === params.search)
      : mockMarketplaces
    return querySuccess({ ...baseListHook.data, results, count: results.length })
  }) satisfies typeof useCompanyMarketplaces)
  renderPage()

  const search = screen.getByPlaceholderText('Search marketplaces...')
  await user.type(search, 'Tokopedia{Enter}')
  expect(screen.getByRole('cell', { name: 'Tokopedia' })).toBeInTheDocument()
  expect(screen.queryByRole('cell', { name: 'Shopee' })).not.toBeInTheDocument()

  await user.clear(search)
  await user.type(search, 'Shopee')
  await user.click(screen.getByRole('button', { name: 'Search' }))
  expect(screen.getByRole('cell', { name: 'Shopee' })).toBeInTheDocument()
  expect(screen.queryByRole('cell', { name: 'Tokopedia' })).not.toBeInTheDocument()
})

it('reports a failed status change and deactivates only the chosen marketplace after retry', async () => {
  const user = userEvent.setup()
  const mutateAsync = vi.fn<ReturnType<typeof useUpdateCompanyMarketplace>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 503, message: 'Try again' })
    .mockResolvedValueOnce({ ...mockMarketplaces[1], is_active: false })
  mockStaffList()
  mockUseUpdateCompanyMarketplace.mockReturnValue(idleMutation({ mutateAsync }) satisfies ReturnType<typeof useUpdateCompanyMarketplace>)
  renderPage()

  const row = screen.getByRole('row', { name: /tokopedia/i })
  const deactivate = within(row).getByRole('button', { name: 'Deactivate' })
  await user.click(deactivate)
  expect(toast.error).toHaveBeenCalledWith('Failed to update marketplace')
  expect(within(row).getByText('Active')).toBeInTheDocument()

  await user.click(deactivate)
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Marketplace deactivated'))
  expect(mutateAsync).toHaveBeenCalledTimes(2)
  expect(mutateAsync).toHaveBeenLastCalledWith({ id: 'm2', data: { is_active: false } })
})

it('prefills the selected marketplace and preserves the edit when saving fails', async () => {
  const user = userEvent.setup()
  const mutateAsync = vi.fn<ReturnType<typeof useUpdateCompanyMarketplace>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 503, message: 'Unavailable' })
    .mockResolvedValueOnce({ ...mockMarketplaces[1], name: 'Updated Store' })
  mockStaffList()
  mockUseUpdateCompanyMarketplace.mockReturnValue(idleMutation({ mutateAsync }) satisfies ReturnType<typeof useUpdateCompanyMarketplace>)
  renderPage()

  const row = within(screen.getByRole('row', { name: /tokopedia/i }))
  const [edit] = row.getAllByRole('button', { name: '' })
  await user.click(edit)
  const dialog = screen.getByRole('dialog', { name: 'Edit Marketplace' })
  const form = within(dialog)
  const name = form.getByPlaceholderText('Marketplace name')
  expect(name).toHaveValue('Tokopedia')
  expect(form.getByRole('checkbox', { name: 'Active' })).toBeChecked()
  await user.clear(name)
  await user.type(name, 'Updated Store')

  const update = form.getByRole('button', { name: 'Update' })
  await user.click(update)
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to save marketplace'))
  expect(name).toHaveValue('Updated Store')

  await user.click(update)
  expect(mutateAsync).toHaveBeenLastCalledWith({ id: 'm2', data: { name: 'Updated Store', is_active: true } })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Marketplace updated')
})

it('warns when a marketplace is in use and closes confirmation after a successful delete', async () => {
  const user = userEvent.setup()
  const mutateAsync = vi.fn<ReturnType<typeof useDeleteCompanyMarketplace>['mutateAsync']>()
    .mockRejectedValueOnce({ status: 409, message: 'Already in use' })
    .mockRejectedValueOnce({ status: 503, message: 'Unavailable' })
    .mockResolvedValueOnce(undefined)
  mockStaffList()
  mockUseDeleteCompanyMarketplace.mockReturnValue(idleMutation({ mutateAsync }) satisfies ReturnType<typeof useDeleteCompanyMarketplace>)
  renderPage()

  const row = within(screen.getByRole('row', { name: /tokopedia/i }))
  const [, remove] = row.getAllByRole('button', { name: '' })
  await user.click(remove)
  let dialog = screen.getByRole('dialog', { name: 'Delete Marketplace' })
  expect(dialog).toHaveTextContent('Delete Tokopedia?')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(mutateAsync).not.toHaveBeenCalled()

  await user.click(remove)
  dialog = screen.getByRole('dialog', { name: 'Delete Marketplace' })
  const confirm = within(dialog).getByRole('button', { name: 'Delete' })
  await user.click(confirm)
  expect(toast.error).toHaveBeenCalledWith('Cannot delete — business entities are using this marketplace')
  await user.click(confirm)
  expect(toast.error).toHaveBeenCalledWith('Failed to delete marketplace')
  expect(dialog).toBeInTheDocument()

  await user.click(confirm)
  expect(mutateAsync.mock.calls).toEqual([['m2'], ['m2'], ['m2']])
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Marketplace deleted')
})
