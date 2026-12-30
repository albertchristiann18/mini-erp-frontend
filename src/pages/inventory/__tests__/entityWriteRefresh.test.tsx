/** A brand or entity write must reach every screen that shows its result, without a reload. */
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import BusinessEntitiesPage from '../BusinessEntitiesPage'
import ProductDetailPage from '../ProductDetailPage'
import { AuthContext } from '../../../contexts/AuthContext'
import {
  useBrands, useBusinessEntities, useCreateBrand, useCreateBusinessEntity, useUpdateBrand, useUpdateBusinessEntity,
} from '../../../hooks/api/inventory'
import { useMarketplaceConnections } from '../../../hooks/api/useMarketplace'
import { usePnlChannels } from '../../../hooks/api/usePnlReports'
import { useFinanceScopeOptions } from '../../../hooks/api/useRecap'
import { useShopeeUploadChannels } from '../../../hooks/api/useShopeeUploads'
import { apiBaseUrl, createAuthQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'
import { authSession } from '../../../test/queryHookFixtures'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

registerApiServer()

const emptyPage = { count: 0, next: null, previous: null, results: [] }

describe.each([
  ['creating a brand', () => useCreateBrand(), { name: 'Acme' }, ['brands', 'entities', 'scopes', 'channels']],
  ['editing a brand', () => useUpdateBrand(), { id: 'x', data: { name: 'Acme' } }, ['brands', 'entities', 'scopes', 'channels']],
  ['creating an entity', () => useCreateBusinessEntity(), { name: 'East', brand_id: 'b1' }, ['entities', 'scopes', 'channels']],
  ['editing an entity', () => useUpdateBusinessEntity(), { id: 'x', data: { is_active: false } }, ['entities', 'scopes', 'channels']],
])('%s', (_, useWrite, input, refreshed) => {
  it(`reloads ${refreshed.join(', ')}`, async () => {
    const loads = { brands: 0, entities: 0, scopes: 0, channels: 0 }
    const count = (key: keyof typeof loads, body: object) => () => { loads[key] += 1; return HttpResponse.json(body) }
    server.use(
      http.get(`${apiBaseUrl}/business-entities/`, count('brands', emptyPage)),
      http.get(`${apiBaseUrl}/legal-entities/`, count('entities', emptyPage)),
      http.get(`${apiBaseUrl}/finance/scopes/`, count('scopes', { brands: [], entities: [] })),
      http.get(`${apiBaseUrl}/marketplace-connections/`, count('channels', emptyPage)),
      http.post(`${apiBaseUrl}/*`, () => HttpResponse.json({}, { status: 201 })),
      http.patch(`${apiBaseUrl}/*`, () => HttpResponse.json({})),
    )
    const { result } = renderHook(() => ({
      brands: useBrands(), entities: useBusinessEntities(), scopes: useFinanceScopeOptions(),
      // The three places that list sales channels, each under its own query key.
      settings: useMarketplaceConnections(), shopee: useShopeeUploadChannels(), pnl: usePnlChannels(true),
      write: useWrite(),
    }), { wrapper: createAuthQueryWrapper() })
    await waitFor(() => expect([result.current.brands, result.current.entities, result.current.scopes, result.current.settings, result.current.shopee, result.current.pnl].every(q => q.isSuccess)).toBe(true))
    const before = { ...loads }

    await act(async () => { await (result.current.write.mutateAsync as (value: unknown) => Promise<unknown>)(input) })

    await waitFor(() => expect(loads).toEqual({
      brands: before.brands + (refreshed.includes('brands') ? 1 : 0),
      entities: before.entities + 1,
      scopes: before.scopes + 1,
      channels: before.channels + 3,
    }))
  })
})

it('offers a newly created entity on a product without a reload', async () => {
  let entities: { id: string; name: string; brand_id: string; is_active: boolean }[] = [{ id: 'e1', name: 'North Seller', brand_id: 'b1', is_active: true }]
  const patches: unknown[] = []
  server.use(
    http.get(`${apiBaseUrl}/product/p1/`, () => HttpResponse.json({
      id: 'p1', name: 'Bag', category_id: 'cat-1', category_name: 'Bags', sku_code: 'BAG', description: '',
      is_active: true, business_entity: null, mirror_of: null, mirrors: [], variants: [], photos: [],
    })),
    http.get(`${apiBaseUrl}/finance/scopes/`, () => HttpResponse.json({ brands: [{ id: 'b1', name: 'Acme', is_active: true }], entities })),
    http.post(`${apiBaseUrl}/legal-entities/`, async ({ request }) => {
      const { name } = await request.json() as { name: string }
      entities = [...entities, { id: 'e2', name, brand_id: 'b1', is_active: true }]
      return HttpResponse.json(entities[1], { status: 201 })
    }),
    http.patch(`${apiBaseUrl}/product/p1/`, async ({ request }) => {
      patches.push(await request.json())
      return HttpResponse.json({})
    }),
    http.get(`${apiBaseUrl}/*`, () => HttpResponse.json(emptyPage)),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })
  render(
    <AuthContext.Provider value={authSession(true, 'admin')}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/inventory/products/p1']}>
          <Link to="/inventory/products/p1">to product</Link>
          <Link to="/inventory/business-entities">to entities</Link>
          <Routes>
            <Route path="/inventory/products/:id" element={<ProductDetailPage />} />
            <Route path="/inventory/business-entities" element={<BusinessEntitiesPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  )
  const user = userEvent.setup()
  await screen.findByRole('combobox', { name: 'Business entity' })

  await user.click(screen.getByRole('link', { name: 'to entities' }))
  await user.click(screen.getByRole('button', { name: 'New Business Entity' }))
  const dialog = screen.getByRole('dialog', { name: 'New Business Entity' })
  await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'East Seller')
  await user.click(await within(dialog).findByRole('combobox', { name: /Brand/ }))
  await user.click(screen.getByRole('option', { name: 'Acme' }))
  await user.click(within(dialog).getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(dialog).not.toBeInTheDocument())

  await user.click(screen.getByRole('link', { name: 'to product' }))
  await user.click(await screen.findByRole('combobox', { name: 'Business entity' }))

  await user.click(await screen.findByRole('option', { name: 'East Seller' }))

  await waitFor(() => expect(patches).toEqual([{ business_entity: 'e2' }]))
})
