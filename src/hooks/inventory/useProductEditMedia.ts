import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import {
  useDeleteDimensionImage, useUploadDimensionImage, useUploadAnyProductPhoto, useUploadAnyVariantPhoto,
} from '../api/inventory'
import type { DimensionImage, ProductPhoto } from '../../types/inventory'
import type { ApiError } from '../../lib/errors'
import { makeDimImageDeleteHandler, makeDimImageUploadHandler } from './productEditPayload'
import type { VariantRow } from './types'

export function useProductEditMedia(id: string | undefined) {
  const [photos, setPhotos] = useState<ProductPhoto[]>([])
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [dimensionImages, setDimensionImages] = useState<DimensionImage[]>([])
  const [pendingDimImageDeletions, setPendingDimImageDeletions] = useState<
    Array<{ dimKey: string; dimValue: string }>
  >([])
  const uploadDimensionImage = useUploadDimensionImage(id ?? '')
  const deleteDimensionImage = useDeleteDimensionImage(id ?? '')
  const uploadProductPhoto = useUploadAnyProductPhoto()
  const uploadVariantPhoto = useUploadAnyVariantPhoto()

  const savePendingMedia = async (
    productId: string,
    rows: VariantRow[],
    setRows: Dispatch<SetStateAction<VariantRow[]>>,
  ): Promise<string | undefined> => {
    const errors: string[] = []
    const deletions = await Promise.allSettled(
      pendingDimImageDeletions.map(change => deleteDimensionImage.mutateAsync(change)),
    )
    const failedDeletions = pendingDimImageDeletions.filter((_, index) => {
      const result = deletions[index]
      // Updating the product can already delete images for the old dimensions.
      return result.status === 'rejected' && (result.reason as ApiError | undefined)?.status !== 404
    })
    setPendingDimImageDeletions(prev => prev.filter(change =>
      !pendingDimImageDeletions.includes(change) || failedDeletions.includes(change)))
    if (failedDeletions.length) {
      errors.push(`remove dimension images for ${failedDeletions.map(change => change.dimValue).join(', ')}`)
    }

    const pendingVariantPhotos = rows.filter(row => !row.removed && row.id && row.pendingPhoto)
    const uploads = await Promise.allSettled(pendingVariantPhotos.map(async row => {
      const { photo_url } = await uploadVariantPhoto.mutateAsync({ productId, variantId: row.id!, image: row.pendingPhoto! })
      setRows(prev => prev.map(current => current.id === row.id && current.pendingPhoto === row.pendingPhoto
        ? { ...current, photoUrl: photo_url, pendingPhoto: null }
        : current))
    }))
    const failedVariants = pendingVariantPhotos.filter((_, index) => uploads[index].status === 'rejected')
    if (failedVariants.length) {
      errors.push(`upload variant photos for ${failedVariants.map(row => row.sku_variant_code || row.id).join(', ')}`)
    }

    // The API appends photos in upload order. Keep the remaining suffix on failure.
    for (const image of pendingFiles) {
      try {
        const photo = await uploadProductPhoto.mutateAsync({ productId, image })
        setPhotos(prev => [...prev, photo])
        setPendingFiles(prev => {
          const index = prev.indexOf(image)
          return prev.filter((_, i) => i !== index)
        })
      } catch {
        errors.push(`upload ${image.name}`)
        break
      }
    }

    if (errors.length) return `Could not ${errors.join('; ')}. Try saving again.`
  }

  return {
    photos, setPhotos, pendingFiles, setPendingFiles,
    dimensionImages, setDimensionImages, setPendingDimImageDeletions, savePendingMedia,
    handleDimensionImageUpload: makeDimImageUploadHandler(id, uploadDimensionImage, setDimensionImages),
    handleDimensionImageDelete: makeDimImageDeleteHandler(id, deleteDimensionImage, setDimensionImages),
  }
}
