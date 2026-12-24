import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { Sidebar } from '../Sidebar'

it('offers Marketplace Settings but no Channels page', () => {
  render(
    <MemoryRouter>
      <Sidebar />
    </MemoryRouter>,
  )

  expect(screen.getByRole('link', { name: 'Marketplace Settings' })).toHaveAttribute('href', '/marketplace/settings')
  expect(screen.queryByRole('link', { name: 'Channels' })).not.toBeInTheDocument()
})
