import { useEffect, useState } from 'react'
import { fetchProtectedPhoto, protectedPhotoUrl } from '../../api/protectedFiles'
import { normalizeError } from '../../lib/errors'
import type { ApiError } from '../../lib/errors'

type ImageResult =
  | { status: 'empty' | 'loading' }
  | { status: 'ready'; src: string }
  | { status: 'error'; error: ApiError }

export function useProtectedImage(source: string): { image: ImageResult; retry: () => void } {
  const isProtected = protectedPhotoUrl(source) !== undefined
  const [image, setImage] = useState<ImageResult>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  function retry() {
    setImage({ status: 'loading' })
    setAttempt(previous => previous + 1)
  }

  useEffect(() => {
    if (!isProtected) return

    const controller = new AbortController()
    let objectUrl: string | undefined
    void fetchProtectedPhoto(source, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setImage({ status: 'ready', src: objectUrl })
    }).catch((error: ApiError | Error) => {
      if (!controller.signal.aborted) {
        setImage({ status: 'error', error: error instanceof Error ? normalizeError(error) : error })
      }
    })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attempt, isProtected, source])

  if (!source) return { image: { status: 'empty' }, retry }
  return { image: isProtected ? image : { status: 'ready', src: source }, retry }
}
