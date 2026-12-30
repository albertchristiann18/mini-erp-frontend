import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, vi, it, expect } from 'vitest'
import { toast } from '../../../lib/toast'
import { authSession, idleMutation, queryError, queryLoading, querySuccess } from '../../../test/queryHookFixtures'
import BrandsPage from '../BrandsPage'

const mockUseBrands = vi.fn()
const mockUseCreateBrand = vi.fn()
const mockUseUpdateBrand = vi.fn()
const mockUseAuth = vi.fn()

vi.mock('../../../hooks/api/inventory', () => ({
  useBrands: (...args: unknown[]) => mockUseBrands(...args),
  useCreateBrand: () => mockUseCreateBrand(),
  useUpdateBrand: () => mockUseUpdateBrand(),
}))

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

vi.mock('../../../lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

function Where() {
  return <p data-testid="where">{useLocation().search}</p>
}

function renderPage(path = '/inventory/brands') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <BrandsPage />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** A write that stays pending until released, on a real mutation so `isPending` changes. */
function holdWrite(hook: typeof mockUseUpdateBrand, write: typeof update) {
  let release = () => {}
  write.mockReturnValue(new Promise<void>(resolve => { release = resolve }))
  hook.mockImplementation(() => useMutation({ mutationFn: (input: unknown) => write(input) }))
  return () => release()
}

const brands = [
  { id: 'b1', company_id: 'c1', name: 'Brand A', is_active: true, cdate: '', udate: '' },
  { id: 'b2', company_id: 'c1', name: 'Brand B', is_active: true, cdate: '', udate: '' },
]
const listOf = (results: typeof brands, count = results.length) => querySuccess({ results, count, next: null, previous: null })

const create = vi.fn()
const update = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  create.mockResolvedValue(brands[0])
  update.mockResolvedValue(brands[0])
  mockUseAuth.mockReturnValue(authSession(true, 'admin'))
  mockUseBrands.mockReturnValue(listOf(brands))
  mockUseCreateBrand.mockReturnValue(idleMutation({ mutateAsync: create }))
  mockUseUpdateBrand.mockReturnValue(idleMutation({ mutateAsync: update }))
})

it('lists the brands', () => {
  renderPage()

  expect(screen.getByRole('cell', { name: 'Brand A' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Brand B' })).toBeInTheDocument()
  expect(screen.getByText('2 brands')).toBeInTheDocument()
})

it('says when there are no brands', () => {
  mockUseBrands.mockReturnValue(listOf([]))
  renderPage()

  expect(screen.getByText('No brands yet')).toBeInTheDocument()
})

it('shows a loading state', () => {
  mockUseBrands.mockReturnValue(queryLoading())
  renderPage()

  expect(screen.getByRole('status', { name: /loading/i })).toBeInTheDocument()
})

it('shows a load failure with a retry', async () => {
  const refetch = vi.fn()
  mockUseBrands.mockReturnValue(queryError({ status: 500, message: 'Server is down.' }, refetch))
  const user = userEvent.setup()
  renderPage()

  expect(screen.getByRole('alert')).toHaveTextContent('Server is down.')
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(refetch).toHaveBeenCalled()
})

it('shows no write controls to a staff user who is not an admin', () => {
  mockUseAuth.mockReturnValue(authSession(true, 'finance'))
  renderPage()

  expect(screen.queryByRole('button', { name: 'New Brand' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit Brand A' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument()
})

it('shows the write controls to an admin who is not staff', () => {
  mockUseAuth.mockReturnValue(authSession(false, 'admin'))
  renderPage()

  expect(screen.getByRole('button', { name: 'New Brand' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Brand A' })).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Deactivate' })).toHaveLength(2)
})

it('creates an inactive brand from only a name', async () => {
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  const dialog = screen.getByRole('dialog', { name: 'New Brand' })
  const submit = within(dialog).getByRole('button', { name: 'Create' })
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), ' Brand C ')
  await user.click(within(dialog).getByRole('checkbox', { name: 'Active' }))
  await user.click(submit)

  expect(create).toHaveBeenCalledWith({ name: 'Brand C', is_active: false })
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Brand created')
})

it('activates an inactive brand by sending only its status', async () => {
  mockUseBrands.mockReturnValue(listOf([{ ...brands[0], is_active: false }]))
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Activate' }))

  expect(update).toHaveBeenCalledWith({ id: 'b1', data: { is_active: true } })
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Brand activated'))
})

it('keeps the edited name available to retry after a rejected update', async () => {
  update.mockRejectedValueOnce({ status: 400, message: 'This name already exists.' })
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Edit Brand B' }))
  const dialog = screen.getByRole('dialog', { name: 'Edit Brand' })
  const name = within(dialog).getByDisplayValue('Brand B')
  await user.clear(name)
  await user.type(name, 'Brand North')
  await user.click(within(dialog).getByRole('button', { name: 'Update' }))

  expect(update).toHaveBeenCalledWith({ id: 'b2', data: { name: 'Brand North', is_active: true } })
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This name already exists.'))
  expect(name).toHaveValue('Brand North')

  await user.click(within(dialog).getByRole('button', { name: 'Update' }))
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(toast.success).toHaveBeenCalledWith('Brand updated')
})

it('changes only the selected brand status and reports a rejected change', async () => {
  update.mockRejectedValueOnce({ status: 409, message: 'Brand is in use.' })
  const user = userEvent.setup()
  renderPage()
  const row = screen.getByRole('row', { name: /Brand A/ })
  const deactivate = within(row).getByRole('button', { name: 'Deactivate' })
  await user.click(deactivate)

  expect(update).toHaveBeenCalledWith({ id: 'b1', data: { is_active: false } })
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Brand is in use.'))

  await user.click(deactivate)
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Brand deactivated'))
})

it('applies the typed search only after the user submits it', async () => {
  const user = userEvent.setup()
  renderPage()
  const search = screen.getByRole('textbox', { name: 'Search brands' })
  await user.type(search, 'Brand B')
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 1, page_size: 20 })

  await user.keyboard('{Enter}')
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 1, page_size: 20, search: 'Brand B' })

  await user.clear(search)
  await user.click(screen.getByRole('button', { name: 'Search' }))
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 1, page_size: 20 })
})

it('goes back to page 1 when a search is made from page 2', async () => {
  mockUseBrands.mockReturnValue(listOf(brands, 40))
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 2, page_size: 20 })

  await user.type(screen.getByRole('textbox', { name: 'Search brands' }), 'A{Enter}')
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 1, page_size: 20, search: 'A' })
})

it('requires a trimmed name of at most 255 characters', async () => {
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  const dialog = screen.getByRole('dialog', { name: 'New Brand' })
  const name = within(dialog).getByRole('textbox', { name: /Name/ })
  await user.type(name, '   ')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))
  expect(await within(dialog).findByText('Name is required')).toBeInTheDocument()

  await user.clear(name)
  await user.paste('x'.repeat(256))
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))
  expect(await within(dialog).findByText('Name must be 255 characters or fewer')).toBeInTheDocument()
  expect(create).not.toHaveBeenCalled()
})

it('shows a server refusal of the name at the field and focuses it', async () => {
  create.mockRejectedValue({ status: 400, message: 'Validation failed.', fieldErrors: { name: 'Bad name.' } })
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  const dialog = screen.getByRole('dialog', { name: 'New Brand' })
  const name = within(dialog).getByRole('textbox', { name: /Name/ })
  await user.type(name, 'Brand C')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(name).toHaveAccessibleDescription('Bad name.'))
  await waitFor(() => expect(name).toHaveFocus())
  expect(toast.error).not.toHaveBeenCalled()
})

it('toasts a duplicate name reply, which names no field', async () => {
  const message = 'Brand with this name already exists for this company'
  create.mockRejectedValue({ status: 400, message, fieldErrors: { error: message } })
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  const dialog = screen.getByRole('dialog', { name: 'New Brand' })
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Brand A')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message))
  expect(dialog).toBeInTheDocument()
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveFocus())
})

it('keeps the search and page in the URL and drops the page on a new search', async () => {
  mockUseBrands.mockReturnValue(listOf(brands, 40))
  const user = userEvent.setup()
  renderPage('/inventory/brands?search=Brand&page=2')
  const search = screen.getByRole('textbox', { name: 'Search brands' })
  expect(search).toHaveValue('Brand')
  expect(mockUseBrands).toHaveBeenLastCalledWith({ page: 2, page_size: 20, search: 'Brand' })

  await user.clear(search)
  await user.type(search, 'A{Enter}')
  expect(screen.getByTestId('where').textContent).toBe('?search=A')

  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByTestId('where').textContent).toBe('?search=A&page=2')
})

it('says when a search finds nothing', () => {
  mockUseBrands.mockReturnValue(listOf([]))
  renderPage('/inventory/brands?search=Zed')

  expect(screen.getByText('No brand matches "Zed"')).toBeInTheDocument()
  expect(screen.queryByText('No brands yet')).not.toBeInTheDocument()
})

it('names the actions column', () => {
  renderPage()

  expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument()
})

it('focuses the name on open and returns focus to the create button', async () => {
  const user = userEvent.setup()
  renderPage()
  const opener = screen.getByRole('button', { name: 'New Brand' })
  await user.click(opener)
  expect(screen.getByRole('textbox', { name: /Name/ })).toHaveFocus()

  await user.keyboard('{Escape}')

  await waitFor(() => expect(opener).toHaveFocus())
})

it('returns focus to the edit button after saving', async () => {
  const user = userEvent.setup()
  renderPage()
  const opener = screen.getByRole('button', { name: 'Edit Brand A' })
  await user.click(opener)
  expect(screen.getByRole('textbox', { name: /Name/ })).toHaveFocus()

  await user.click(screen.getByRole('button', { name: 'Update' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await waitFor(() => expect(opener).toHaveFocus())
})

it('sends one status change while it runs and keeps focus on the button', async () => {
  const release = holdWrite(mockUseUpdateBrand, update)
  const user = userEvent.setup()
  renderPage()
  const button = within(screen.getByRole('row', { name: /Brand A/ })).getByRole('button', { name: 'Deactivate' })
  button.focus()
  await user.keyboard('{Enter}')

  await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'))
  await user.keyboard('{Enter}')
  expect(button).toHaveFocus()
  expect(update).toHaveBeenCalledTimes(1)
  release()

  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Brand deactivated'))
})

it('cannot be closed while a save is running', async () => {
  const release = holdWrite(mockUseCreateBrand, create)
  const user = userEvent.setup()
  renderPage()
  await user.click(screen.getByRole('button', { name: 'New Brand' }))
  const dialog = screen.getByRole('dialog', { name: 'New Brand' })
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Brand C')
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))
  await within(dialog).findByRole('button', { name: 'Saving...' })

  await user.click(document.querySelector('.bg-black\\/50') as HTMLElement)
  expect(dialog).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(dialog).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(dialog).toBeInTheDocument()
  release()

  await waitFor(() => expect(dialog).not.toBeInTheDocument())
})
