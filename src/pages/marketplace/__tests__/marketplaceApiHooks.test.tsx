import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import {
  useCreateMarketplaceConnection, useDeleteMarketplaceConnection, useUpdateMarketplaceConnection,
  useCreateShopeeShop, useDeleteShopeeShop, useUpdateShopeeShop,
  useCreateTikTokShop, useDeleteTikTokShop, useUpdateTikTokShop,
  useMarketplaceConnections, useRefreshTikTokToken, useShopeeShops, useShopeeWebhookLogs,
  useTikTokShops, useTikTokWebhookLogs, useToggleMarketplaceConnection, useTriggerShopeeSync,
} from '../../../hooks/api/useMarketplace'
import { apiBaseUrl, createQueryWrapper, registerApiServer } from '../../../test/apiHookTestUtils'
import { server } from '../../../test/mswServer'

registerApiServer()

describe('marketplace API hooks', () => {
  it('loads the requested connections page again after disabling a connection', async () => {
    let connection = { id: 'connection-1', platform: 'SHOPEE', display_name: 'Example shop', is_active: true }
    let page: string | null = null
    server.use(
      http.get(`${apiBaseUrl}/marketplace-connections/`, ({ request }) => {
        page = new URL(request.url).searchParams.get('page')
        return HttpResponse.json({ count: 21, next: null, previous: '?page=1', results: [connection] })
      }),
      http.post(`${apiBaseUrl}/marketplace-connections/connection-1/toggle_active/`, () => {
        connection = { ...connection, is_active: false }
        return HttpResponse.json(connection)
      }),
    )

    const { result } = renderHook(() => ({
      list: useMarketplaceConnections(2), toggle: useToggleMarketplaceConnection(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results[0]?.is_active).toBe(true))

    await act(async () => {
      await expect(result.current.toggle.mutateAsync('connection-1')).resolves.toEqual({
        id: 'connection-1', platform: 'SHOPEE', display_name: 'Example shop', is_active: false,
      })
    })
    await waitFor(() => expect(result.current.list.data?.results[0]?.is_active).toBe(false))
    expect(page).toBe('2')
  })

  it.each([
    { filter: 'all', processed: null },
    { filter: 'processed', processed: 'true' },
    { filter: 'unprocessed', processed: 'false' },
  ])('sends the correct processed filter when viewing $filter Shopee logs', async ({ filter, processed }) => {
    const log = { id: 'log-1', processed: processed === 'true' }
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/api/shopee/webhook-logs/`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json({ count: 21, next: null, previous: '?page=1', results: [log] })
    }))

    const { result } = renderHook(() => useShopeeWebhookLogs(2, filter), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data?.results).toEqual([log]))
    expect(params?.get('page')).toBe('2')
    expect(params?.get('page_size')).toBe('20')
    expect(params?.get('processed')).toBe(processed)
  })

  it('reports a Shopee synchronization failure for the selected shop', async () => {
    server.use(
      http.post(`${apiBaseUrl}/api/shopee/shops/shopee-1/trigger_sync/`, () =>
        HttpResponse.json({ detail: 'A sync is already running.' }, { status: 409 })),
    )

    const { result } = renderHook(useTriggerShopeeSync, { wrapper: createQueryWrapper() })
    await act(async () => {
      await expect(result.current.mutateAsync('shopee-1')).rejects.toEqual({
        status: 409, message: 'A sync is already running.',
      })
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('returns the first Shopee shop page when no page was selected', async () => {
    const shop = { id: 'shopee-1', shop_name: 'Example' }
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/api/shopee/shops/`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json({ count: 1, next: null, previous: null, results: [shop] })
    }))

    const { result } = renderHook(() => useShopeeShops(), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.data?.results).toEqual([shop]))
    expect(params?.get('page')).toBe('1')
    expect(params?.get('page_size')).toBe('20')
  })

  it('reports the refreshed TikTok token expiration to existing shop-list subscribers', async () => {
    let expiresAt = '2026-02-10T12:00:00Z'
    const freshExpiration = '2026-02-17T12:00:00Z'
    server.use(
      http.get(`${apiBaseUrl}/api/tiktok/shops/`, () => HttpResponse.json({
        count: 1, next: null, previous: null,
        results: [{ id: 'tiktok-1', token_expires_at: expiresAt }],
      })),
      http.post(`${apiBaseUrl}/api/tiktok/shops/tiktok-1/refresh_token/`, () => {
        expiresAt = freshExpiration
        return HttpResponse.json({ id: 'tiktok-1', token_expires_at: expiresAt })
      }),
    )

    const { result } = renderHook(() => ({
      list: useTikTokShops(1), refresh: useRefreshTikTokToken(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results[0]?.token_expires_at).toBe('2026-02-10T12:00:00Z'))

    await act(async () => {
      await expect(result.current.refresh.mutateAsync('tiktok-1')).resolves.toMatchObject({
        token_expires_at: freshExpiration,
      })
    })
    await waitFor(() => expect(result.current.list.data?.results[0]?.token_expires_at).toBe(freshExpiration))
  })

  it('returns an empty TikTok webhook logs page as a successful response', async () => {
    let params: URLSearchParams | undefined
    server.use(http.get(`${apiBaseUrl}/api/tiktok/webhook-logs/`, ({ request }) => {
      params = new URL(request.url).searchParams
      return HttpResponse.json({ count: 0, next: null, previous: null, results: [] })
    }))

    const { result } = renderHook(() => useTikTokWebhookLogs(1), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.results).toEqual([])
    expect(params?.get('page')).toBe('1')
    expect(params?.get('page_size')).toBe('20')
  })

  it('refreshes connections after creating, renaming, and disconnecting a marketplace', async () => {
    const url = `${apiBaseUrl}/marketplace-connections/`
    const createPayload = { platform: 'TIKTOK' as const, display_name: 'New TikTok Store' }
    const created = { ...createPayload, id: 'connection-1' }
    const renamed = { ...created, display_name: 'Renamed TikTok Store' }
    let connections: Array<typeof created> = []
    server.use(
      http.get(url, () => HttpResponse.json({
        count: connections.length, next: null, previous: null, results: connections,
      })),
      http.post(url, async ({ request }) => {
        expect(await request.json()).toEqual(createPayload)
        connections = [created]
        return HttpResponse.json(created, { status: 201 })
      }),
      http.patch(`${url}connection-1/`, async ({ request }) => {
        expect(await request.json()).toEqual({ display_name: 'Renamed TikTok Store' })
        connections = [renamed]
        return HttpResponse.json(renamed)
      }),
      http.delete(`${url}connection-1/`, () => {
        connections = []
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHook(() => ({
      list: useMarketplaceConnections(),
      create: useCreateMarketplaceConnection(),
      update: useUpdateMarketplaceConnection(),
      remove: useDeleteMarketplaceConnection(),
    }), { wrapper: createQueryWrapper() })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))

    await act(async () => { await result.current.create.mutateAsync(createPayload) })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([created]))

    await act(async () => {
      await result.current.update.mutateAsync({ id: 'connection-1', data: { display_name: 'Renamed TikTok Store' } })
    })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([renamed]))

    await act(async () => { await result.current.remove.mutateAsync('connection-1') })
    await waitFor(() => expect(result.current.list.data?.results).toEqual([]))
  })

  it('creates and edits a Shopee shop and reports why deleting it was rejected', async () => {
    const url = `${apiBaseUrl}/api/shopee/shops/`
    const createPayload = {
      shop_name: 'Shopee Store', shop_id: 101, partner_id: 201,
      partner_key: 'fixture-key', access_token: 'fixture-access', refresh_token: 'fixture-refresh',
    }
    server.use(
      http.post(url, async ({ request }) => {
        expect(await request.json()).toEqual(createPayload)
        return HttpResponse.json({ id: 'shopee-1', shop_name: 'Shopee Store' }, { status: 201 })
      }),
      http.patch(`${url}shopee-1/`, async ({ request }) => {
        expect(await request.json()).toEqual({ shop_name: 'Renamed Shopee Store' })
        return HttpResponse.json({ id: 'shopee-1', shop_name: 'Renamed Shopee Store' })
      }),
      http.delete(`${url}shopee-1/`, () => HttpResponse.json({ detail: 'Shop is in use' }, { status: 409 })),
    )
    const { result } = renderHook(() => ({
      create: useCreateShopeeShop(), update: useUpdateShopeeShop(), remove: useDeleteShopeeShop(),
    }), { wrapper: createQueryWrapper() })

    await act(async () => {
      await expect(result.current.create.mutateAsync(createPayload)).resolves.toMatchObject({ id: 'shopee-1' })
      await expect(result.current.update.mutateAsync({
        id: 'shopee-1', data: { shop_name: 'Renamed Shopee Store' },
      })).resolves.toMatchObject({ shop_name: 'Renamed Shopee Store' })
      await expect(result.current.remove.mutateAsync('shopee-1')).rejects.toEqual({ status: 409, message: 'Shop is in use' })
    })
  })

  it('uses the TikTok shop identifier for warehouse updates and removal', async () => {
    const url = `${apiBaseUrl}/api/tiktok/shops/`
    const createPayload = {
      company: 'company-1', shop_id: 'provider-shop-1', shop_name: 'TikTok Shop',
      app_key: 'fixture-key', app_secret: 'fixture-secret',
    }
    server.use(
      http.post(url, async ({ request }) => {
        expect(await request.json()).toEqual(createPayload)
        return HttpResponse.json({ id: 'tiktok-1', shop_id: 'provider-shop-1' }, { status: 201 })
      }),
      http.patch(`${url}tiktok-1/`, async ({ request }) => {
        expect(await request.json()).toEqual({ warehouse: 'warehouse-1' })
        return HttpResponse.json({ id: 'tiktok-1', warehouse: 'warehouse-1' })
      }),
      http.delete(`${url}tiktok-1/`, () => new HttpResponse(null, { status: 204 })),
    )
    const { result } = renderHook(() => ({
      create: useCreateTikTokShop(), update: useUpdateTikTokShop(), remove: useDeleteTikTokShop(),
    }), { wrapper: createQueryWrapper() })

    await act(async () => {
      await expect(result.current.create.mutateAsync(createPayload)).resolves.toMatchObject({ id: 'tiktok-1' })
      await expect(result.current.update.mutateAsync({
        id: 'tiktok-1', data: { warehouse: 'warehouse-1' },
      })).resolves.toMatchObject({ warehouse: 'warehouse-1' })
      await result.current.remove.mutateAsync('tiktok-1')
    })
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true))
  })
})
