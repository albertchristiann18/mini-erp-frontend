import client from './client'
import { http } from '../lib/http'

function matchApiUrl(source: string, path: RegExp): string | undefined {
  try {
    const api = new URL(client.defaults.baseURL ?? '', window.location.origin)
    const url = new URL(source, api.origin)
    if (
      url.origin === api.origin &&
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username && !url.password &&
      path.test(url.pathname)
    ) return url.href
  } catch {
    // A malformed URL cannot be used for an authenticated request.
  }
}

export function protectedPhotoUrl(source: string): string | undefined {
  return matchApiUrl(source, /^\/product\/[\w-]+\/photo-proxy\/$/)
}

export async function fetchProtectedPhoto(source: string, signal: AbortSignal): Promise<Blob> {
  const url = protectedPhotoUrl(source)
  if (!url) throw new Error('Invalid protected photo URL')
  return http.get<Blob>(url, { responseType: 'blob', signal })
}

export function protectedAttachmentUrl(source: string): string | undefined {
  return matchApiUrl(source, /^\/purchase-order\/[\w-]+\/file\/(?:purchase_order_invoice_file|delivery_order_file|delivery_order_invoice_file|packing_list_file)\/$/)
}

function responseFilename(disposition: unknown): string | undefined {
  if (typeof disposition !== 'string') return
  try {
    const encoded = /;\s*filename\*=utf-8''([^;]+)/i.exec(disposition)?.[1]
    const filename = encoded
      ? decodeURIComponent(encoded)
      : /;\s*filename="((?:[^"\\]|\\.)*)"/i.exec(disposition)?.[1].replace(/\\(.)/g, '$1')
    return filename?.replace(/[\\/\p{Cc}]/gu, '_').trim()
  } catch {
    return undefined
  }
}

export async function fetchProtectedAttachment(source: string): Promise<{ blob: Blob; filename?: string }> {
  const url = protectedAttachmentUrl(source)
  if (!url) throw new Error('Invalid protected attachment URL')
  const response = await http.getResponse<Blob>(url, { responseType: 'blob' })
  return { blob: response.data, filename: responseFilename(response.headers['content-disposition']) }
}
