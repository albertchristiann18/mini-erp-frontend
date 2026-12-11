import React, { useState } from 'react'
import { X, ImagePlus, Loader2 } from 'lucide-react'
import { ProtectedImage } from '../../../components/ui/protected-image'

export interface FotoCellProps {
  photoUrl: string | null
  rowSpan: number
  isEditing: boolean
  onUpload: (file: File) => Promise<void>
  onDelete: () => Promise<void>
}

export function FotoCell({ photoUrl, rowSpan, isEditing, onUpload, onDelete }: FotoCellProps) {
  const [loading, setLoading] = useState(false)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      setLoading(true)
      await onUpload(file)
    } finally {
      setLoading(false)
      e.target.value = ''
    }
  }

  const handleDelete = async () => {
    try {
      setLoading(true)
      await onDelete()
    } finally {
      setLoading(false)
    }
  }

  return (
    <td rowSpan={rowSpan} className="px-2 py-2 align-top w-16">
      {isEditing ? (
        <div className="group relative flex flex-col items-center gap-1">
          <div className="peer flex size-14 items-center justify-center overflow-hidden rounded border border-dashed border-border transition-colors group-hover:border-primary">
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            ) : photoUrl ? (
              <ProtectedImage src={photoUrl} alt="" className="w-full h-full object-cover rounded" />
            ) : (
              <ImagePlus className="h-5 w-5 text-muted-foreground" />
            )}
          </div>
          <label className="absolute top-0 flex size-14 cursor-pointer items-center justify-center rounded focus-within:ring-2 focus-within:ring-ring [&>svg]:hidden peer-has-[button]:static peer-has-[button]:size-6 peer-has-[button]:[&>svg]:block">
            <ImagePlus aria-hidden className="size-5 text-muted-foreground" />
            <input type="file" accept="image/*" aria-label="Upload dimension photo" className="sr-only" onChange={handleFileChange} />
          </label>
          {photoUrl && !loading && (
            <button type="button" onClick={handleDelete} className="text-muted-foreground hover:text-destructive">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      ) : (
        <div className="w-14 h-14 rounded border border-dashed border-border bg-muted/30" />
      )}
    </td>
  )
}
