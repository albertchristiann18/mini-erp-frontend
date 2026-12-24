import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { authSession, idleMutation, querySuccess } from '../../../test/queryHookFixtures'
import BusinessEntitiesPage from '../BusinessEntitiesPage'

const mockUseBusinessEntities = vi.fn()
const mockUseCreateBusinessEntity = vi.fn()
const mockUseUpdateBusinessEntity = vi.fn()
const mockUseAuth = vi.fn()

vi.mock('../../../hooks/api/inventory', () => ({
  useBusinessEntities: (...args: unknown[]) => mockUseBusinessEntities(...args),
  useCreateBusinessEntity: (...args: unknown[]) => mockUseCreateBusinessEntity(...args),
  useUpdateBusinessEntity: (...args: unknown[]) => mockUseUpdateBusinessEntity(...args),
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
        <BusinessEntitiesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const mockEntities = [
  { id: 'be1', company_id: 'c1', name: 'Toko A', marketplace_id: 'm1', marketplace_name: 'Shopee', is_active: true, cdate: '', udate: '' },
  { id: 'be2', company_id: 'c1', name: 'Toko B', marketplace_id: 'm2', marketplace_name: 'Tokopedia', is_active: true, cdate: '', udate: '' },
]

it('test_renders_list', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseBusinessEntities.mockReturnValue({ data: { results: mockEntities, count: 2, next: null, previous: null }, isLoading: false })
  mockUseCreateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  mockUseUpdateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  renderPage()

  expect(screen.getByText('Toko A')).toBeInTheDocument()
  expect(screen.getByText('Toko B')).toBeInTheDocument()
})

it('test_empty_state', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseBusinessEntities.mockReturnValue({ data: { results: [], count: 0, next: null, previous: null }, isLoading: false })
  mockUseCreateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  mockUseUpdateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  renderPage()

  expect(screen.getByText('No business entities yet')).toBeInTheDocument()
})

it('test_shows_new_button_for_staff', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseBusinessEntities.mockReturnValue({ data: { results: [], count: 0, next: null, previous: null }, isLoading: false })
  mockUseCreateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  mockUseUpdateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  renderPage()

  expect(screen.getByText('New Business Entity')).toBeInTheDocument()
})

it('test_hides_new_button_for_non_staff', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: false } })
  mockUseBusinessEntities.mockReturnValue({ data: { results: mockEntities, count: 2, next: null, previous: null }, isLoading: false })
  mockUseCreateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  mockUseUpdateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  renderPage()

  expect(screen.queryByText('New Business Entity')).not.toBeInTheDocument()
})

it('test_loading_state', () => {
  mockUseAuth.mockReturnValue({ user: { is_staff: true } })
  mockUseBusinessEntities.mockReturnValue({ data: undefined, isLoading: true })
  mockUseCreateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  mockUseUpdateBusinessEntity.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })

  renderPage()

  expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
})

describe('managing business entities', () => {
  const create = vi.fn()
  const update = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    create.mockResolvedValue(mockEntities[0])
    update.mockResolvedValue(mockEntities[0])
    mockUseAuth.mockReturnValue(authSession(true))
    mockUseBusinessEntities.mockReturnValue(querySuccess({
      results: mockEntities, count: 2, next: null, previous: null,
    }))
    mockUseCreateBusinessEntity.mockReturnValue(idleMutation({ mutateAsync: create }))
    mockUseUpdateBusinessEntity.mockReturnValue(idleMutation({ mutateAsync: update }))
  })

  it('creates an inactive business entity from only a name', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Business Entity' }))
    const dialog = screen.getByRole('dialog', { name: 'New Business Entity' })
    const submit = within(dialog).getByRole('button', { name: 'Create' })
    expect(submit).toBeDisabled()
    await user.type(within(dialog).getByPlaceholderText('Business entity name'), ' Toko C ')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Active' }))
    await user.click(submit)

    expect(create).toHaveBeenCalledWith({ name: 'Toko C', is_active: false })
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(toast.success).toHaveBeenCalledWith('Business entity created')
  })

  it('shows no marketplace column or field', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.queryByRole('columnheader', { name: 'Marketplace' })).not.toBeInTheDocument()
    expect(screen.queryByText('Shopee')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'New Business Entity' }))
    const dialog = screen.getByRole('dialog', { name: 'New Business Entity' })
    expect(within(dialog).queryByText('Marketplace')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('activates an inactive entity by sending only its status', async () => {
    mockUseBusinessEntities.mockReturnValue(querySuccess({
      results: [{ ...mockEntities[0], is_active: false }], count: 1, next: null, previous: null,
    }))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Activate' }))

    expect(update).toHaveBeenCalledWith({ id: 'be1', data: { is_active: true } })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Business entity activated'))
  })

  it('keeps the edited name available to retry after a rejected update', async () => {
    update.mockRejectedValueOnce({ status: 400, message: 'This name already exists.' })
    const user = userEvent.setup()
    renderPage()
    const row = screen.getByRole('row', { name: /Toko B/ })
    await user.click(within(row).getByRole('button', { name: '' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit Business Entity' })
    const name = within(dialog).getByDisplayValue('Toko B')
    await user.clear(name)
    await user.type(name, 'Toko North')
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))

    expect(update).toHaveBeenCalledWith({
      id: 'be2', data: { name: 'Toko North', is_active: true },
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to save business entity'))
    expect(name).toHaveValue('Toko North')
    expect(dialog).toBeVisible()

    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(toast.success).toHaveBeenCalledWith('Business entity updated')
  })

  it('changes only the selected entity status and reports a rejected change', async () => {
    update.mockRejectedValueOnce({ status: 409, message: 'Entity is in use.' })
    const user = userEvent.setup()
    renderPage()
    const row = screen.getByRole('row', { name: /Toko A/ })
    const deactivate = within(row).getByRole('button', { name: 'Deactivate' })
    await user.click(deactivate)

    expect(update).toHaveBeenCalledWith({ id: 'be1', data: { is_active: false } })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to update business entity'))
    expect(deactivate).toBeVisible()

    await user.click(deactivate)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Business entity deactivated'))
  })

  it('applies the typed search only after the user submits it', async () => {
    const user = userEvent.setup()
    renderPage()
    const search = screen.getByPlaceholderText('Search business entities...')
    await user.type(search, 'Toko B')
    expect(mockUseBusinessEntities).toHaveBeenLastCalledWith({ page: 1, page_size: 20 })

    await user.keyboard('{Enter}')
    expect(mockUseBusinessEntities).toHaveBeenLastCalledWith({ page: 1, page_size: 20, search: 'Toko B' })

    await user.clear(search)
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(mockUseBusinessEntities).toHaveBeenLastCalledWith({ page: 1, page_size: 20 })
  })
})
