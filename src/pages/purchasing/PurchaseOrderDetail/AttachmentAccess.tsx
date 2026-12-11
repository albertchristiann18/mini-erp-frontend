import { Button } from '../../../components/ui/button'
import { useProtectedAttachment } from '../../../hooks/api/useProtectedAttachment'

interface AttachmentAccessProps {
  url: string
  label: string
}

export function AttachmentAccess({ url, label }: AttachmentAccessProps) {
  const { isProtected, download, isPending } = useProtectedAttachment(url, label)
  const className = 'w-full text-xs h-7'

  if (!isProtected) {
    return (
      <Button size="sm" variant="outline" className={className} asChild>
        <a href={url} target="_blank" rel="noopener noreferrer">View</a>
      </Button>
    )
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={className}
      aria-label={`Download ${label}`}
      disabled={isPending}
      onClick={() => download()}
    >
      {isPending ? 'Downloading...' : 'Download'}
    </Button>
  )
}
