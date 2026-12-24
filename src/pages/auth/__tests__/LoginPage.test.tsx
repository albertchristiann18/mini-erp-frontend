import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import LoginPage from '../LoginPage'

const login = vi.fn()

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null, login }) }))

async function submitLogin() {
  const user = userEvent.setup()
  const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>)
  await user.type(container.querySelector('input[name="username"]')!, 'operator')
  await user.type(container.querySelector('input[name="password"]')!, 'secret')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
}

beforeEach(() => {
  login.mockReset()
})

it('shows the network message when the server cannot be reached', async () => {
  login.mockRejectedValue({ status: 0, message: 'Network error. Please check your connection.' })

  await submitLogin()

  expect(await screen.findByText('Network error. Please check your connection.')).toBeInTheDocument()
  expect(screen.queryByText('Invalid username or password')).not.toBeInTheDocument()
})

it('shows the credentials message when the server rejects the password', async () => {
  // The client rejects the raw AxiosError (not an ApiError) on a 401 with no stored tokens
  login.mockRejectedValue(Object.assign(new Error('Request failed with status code 401'), {
    status: 401,
    response: { status: 401 },
  }))

  await submitLogin()

  expect(await screen.findByText('Invalid username or password')).toBeInTheDocument()
  expect(screen.queryByText('Request failed with status code 401')).not.toBeInTheDocument()
})
