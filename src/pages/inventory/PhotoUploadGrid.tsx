import { useState, useRef, useEffect } from 'react'
import { X, ImagePlus } from 'lucide-react'
import type { ProductPhoto } from '../../types/inventory'
import { useUploadProductPhoto, useDeleteProductPhoto, useReorderProductPhotos } from '../../hooks/api/inventory'
import { toast } from '../../lib/toast'

interface Props {
  productId: string | null
  photos: ProductPhoto[]
  pendingFiles: File[]
  onPhotosChange: (photos: ProductPhoto[]) => void
  onPendingFilesChange: (files: File[]) => void
  runProductWrite: (write: () => Promise<void>) => Promise<void>
  queueUploads?: boolean
  disabled?: boolean
}

export function PhotoUploadGrid({
  productId, photos, pendingFiles, onPhotosChange, onPendingFilesChange, runProductWrite,
  queueUploads = !productId, disabled,
}: Props) {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const previewImages = useRef<Array<HTMLImageElement | null>>([])
  const previewUrls = useRef(new Map<File, string>())

  const uploadMutation = useUploadProductPhoto(productId ?? '')
  const deleteMutation = useDeleteProductPhoto(productId ?? '')
  const reorderMutation = useReorderProductPhotos(productId ?? '')

  useEffect(() => {
    const urls = previewUrls.current
    for (const [file, url] of urls) {
      if (!pendingFiles.includes(file)) {
        URL.revokeObjectURL(url)
        urls.delete(file)
      }
    }
    pendingFiles.forEach((file, index) => {
      const url = urls.get(file) ?? URL.createObjectURL(file)
      urls.set(file, url)
      const image = previewImages.current[index]
      if (image) image.src = url
    })
  }, [pendingFiles])

  useEffect(() => {
    const urls = previewUrls.current
    return () => {
      urls.forEach(url => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  const allItems = [...photos, ...pendingFiles.map((_, i) => ({
    id: `pending-${i}`,
    image_url: null,
    order: photos.length + i,
    is_primary: photos.length === 0 && i === 0,
  }))]

  const totalCount = allItems.length
  const canAdd = totalCount < 9
  const isBusy = disabled || uploading

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isBusy) return
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    const remaining = 9 - totalCount
    const toAdd = files.slice(0, remaining)
    if (queueUploads) {
      onPendingFilesChange([...pendingFiles, ...toAdd])
      return
    }
    await runProductWrite(async () => {
      setUploading(true)
      try {
        const uploaded: ProductPhoto[] = []
        for (const file of toAdd) {
          const result = await uploadMutation.mutateAsync(file)
          uploaded.push(result)
          onPhotosChange([...photos, ...uploaded])
        }
      } catch {
        toast.error('Failed to upload photo')
      } finally {
        setUploading(false)
      }
    })
  }

  const handleDelete = async (index: number) => {
    if (isBusy) return
    if (index >= photos.length) {
      const newFiles = pendingFiles.filter((_, i) => i !== index - photos.length)
      onPendingFilesChange(newFiles)
      return
    }
    const photo = photos[index]
    await runProductWrite(async () => {
      try {
        await deleteMutation.mutateAsync(photo.id)
        onPhotosChange(photos.filter((_, i) => i !== index).map((photo, i) => ({
          ...photo, order: i, is_primary: i === 0,
        })))
      } catch {
        toast.error('Failed to delete photo')
      }
    })
  }

  const handleDragStart = (index: number) => setDragIndex(index)
  const handleDragOver = (e: React.DragEvent) => e.preventDefault()

  const handleDrop = async (targetIndex: number) => {
    setDragIndex(null)
    if (isBusy || dragIndex === null || dragIndex === targetIndex) return
    const pending = dragIndex >= photos.length
    if (pending !== (targetIndex >= photos.length)) return

    if (pending) {
      const reordered = [...pendingFiles]
      const [moved] = reordered.splice(dragIndex - photos.length, 1)
      reordered.splice(targetIndex - photos.length, 0, moved)
      onPendingFilesChange(reordered)
      return
    }
    const reordered = [...photos]
    const [moved] = reordered.splice(dragIndex, 1)
    reordered.splice(targetIndex, 0, moved)
    const newOrder = reordered.map(item => item.id)
    await runProductWrite(async () => {
      try {
        await reorderMutation.mutateAsync(newOrder)
        onPhotosChange(reordered.map((item, i) => ({ ...item, order: i, is_primary: i === 0 })))
      } catch {
        toast.error('Failed to reorder photos')
      }
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">Photos</span>
        <span className="text-xs text-muted-foreground">{totalCount}/9</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {allItems.map((item, index) => (
          <div
            key={item.id}
            draggable={!isBusy}
            onDragStart={() => handleDragStart(index)}
            onDragEnd={() => setDragIndex(null)}
            onDragOver={handleDragOver}
            onDrop={() => handleDrop(index)}
            className={`relative aspect-square rounded-lg border-2 overflow-hidden cursor-grab ${
              item.is_primary ? 'border-primary' : 'border-border'
            } ${dragIndex === index ? 'opacity-50' : ''}`}
          >
            <img
              ref={index >= photos.length ? image => { previewImages.current[index - photos.length] = image } : undefined}
              src={item.image_url ?? undefined}
              alt=""
              className="w-full h-full object-cover"
            />
            {item.is_primary && (
              <span className="absolute top-1 left-1 bg-primary text-primary-foreground text-[10px] px-1.5 py-0.5 rounded font-medium">
                Main
              </span>
            )}
            <button
              type="button"
              aria-label={`Remove photo ${index + 1}`}
              disabled={isBusy}
              onClick={() => handleDelete(index)}
              className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-5 h-5 flex items-center justify-center hover:bg-black/80"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
        {canAdd && (
          <label className="aspect-square rounded-lg border-2 border-dashed border-border hover:border-primary cursor-pointer flex flex-col items-center justify-center text-muted-foreground hover:text-primary transition-colors">
            <ImagePlus className="w-6 h-6 mb-1" />
            <span className="text-xs">{uploading ? 'Uploading...' : 'Add Photo'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleFileSelect}
              disabled={isBusy}
            />
          </label>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {photos.length > 0 && pendingFiles.length > 0
          ? 'Drag to reorder uploaded or pending photos within their groups. The first photo is the main photo.'
          : 'Drag to reorder. First photo is the main photo.'}
      </p>
    </div>
  )
}
