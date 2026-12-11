import { useProtectedImage } from '../../hooks/api/useProtectedImage'
import { cn } from '../../lib/utils'
import { Empty, ErrorState, Loading } from './queryPrimitives'

interface ProtectedImageProps {
  src: string
  alt: string
  className?: string
}

export function ProtectedImage({ src, alt, className }: ProtectedImageProps) {
  return <ResolvedImage key={src} src={src} alt={alt} className={className} />
}

function ResolvedImage({ src, alt, className }: ProtectedImageProps) {
  const { image, retry } = useProtectedImage(src)
  if (image.status === 'ready') return <img src={image.src} alt={alt} className={className} />
  if (image.status === 'error') return <ErrorState error={image.error} onRetry={retry} className={className} compact />

  const placeholderClassName = cn(className, 'p-0 [&_svg]:size-4')
  if (image.status === 'loading') return <Loading className={placeholderClassName} />
  return <Empty message="No image" className={cn(placeholderClassName, 'justify-center gap-0 [&_p]:sr-only')} />
}
