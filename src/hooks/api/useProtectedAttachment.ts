import { useMutation } from '@tanstack/react-query'
import { fetchProtectedAttachment, protectedAttachmentUrl } from '../../api/protectedFiles'
import { toast } from '../../lib/toast'

const extensions: Record<string, string | undefined> = {
  'application/pdf': '.pdf',
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

export function useProtectedAttachment(source: string, label: string) {
  const { mutate: download, isPending } = useMutation({
    mutationFn: async () => {
      const { blob, filename } = await fetchProtectedAttachment(source)
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = filename || `${label}${extensions[blob.type] ?? ''}`
      document.body.appendChild(link)
      try {
        link.click()
      } finally {
        link.remove()
        window.setTimeout(URL.revokeObjectURL.bind(URL, objectUrl), 0)
      }
    },
    onError: () => toast.error(`Failed to download ${label}`),
  })

  return { isProtected: protectedAttachmentUrl(source) !== undefined, download, isPending }
}
