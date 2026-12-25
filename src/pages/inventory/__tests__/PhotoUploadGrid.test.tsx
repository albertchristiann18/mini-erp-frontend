import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { Toaster } from '../../../components/ui/toaster'
import type { ProductPhoto } from '../../../types/inventory'
import { PhotoUploadGrid } from '../PhotoUploadGrid'

const uploadPhoto = vi.fn<(file: File) => Promise<ProductPhoto>>()
const deletePhoto = vi.fn<(id: string) => Promise<unknown>>()
const reorderPhotos = vi.fn<(ids: string[]) => Promise<unknown>>()

vi.mock('../../../hooks/api/inventory', () => ({
  useUploadProductPhoto: () => ({ mutateAsync: uploadPhoto }),
  useDeleteProductPhoto: () => ({ mutateAsync: deletePhoto }),
  useReorderProductPhotos: () => ({ mutateAsync: reorderPhotos }),
}))

const frontPhoto = { id: 'front', image_url: '/front.png', order: 0, is_primary: true }
const backPhoto = { id: 'back', image_url: '/back.png', order: 1, is_primary: false }

function renderGrid(initialPhotos: ProductPhoto[], productId: string | null = 'product-1') {
  function Grid() {
    const [photos, setPhotos] = useState(initialPhotos)
    const [pendingFiles, setPendingFiles] = useState<File[]>([])
    return (
      <PhotoUploadGrid
        productId={productId}
        photos={photos}
        pendingFiles={pendingFiles}
        onPhotosChange={setPhotos}
        onPendingFilesChange={setPendingFiles}
      />
    )
  }

  render(<><Grid /><Toaster /></>)
}

function uploadFiles(files: File | File[]) {
  return userEvent.upload(screen.getByLabelText('Add Photo'), files)
}

function removeFirstPhoto() {
  return userEvent.click(screen.getAllByRole('button', { name: '' })[0])
}

function moveFirstPhotoToSecond() {
  const [first, second] = screen.getAllByAltText('')
  fireEvent.dragStart(first)
  fireEvent.dragOver(second)
  fireEvent.drop(second)
}

afterEach(() => {
  uploadPhoto.mockReset()
  deletePhoto.mockReset()
  reorderPhotos.mockReset()
  vi.unstubAllGlobals()
})

it('keeps nine pending photos, then lets the user reorder and remove them before saving', async () => {
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
  }))
  const files = Array.from({ length: 10 }, (_, index) =>
    new File(['image'], `photo-${index + 1}.png`, { type: 'image/png' }),
  )
  renderGrid([], null)

  await uploadFiles(files)

  expect(screen.getByText('9/9')).toBeInTheDocument()
  expect(screen.queryByLabelText('Add Photo')).not.toBeInTheDocument()
  expect(screen.getAllByAltText('')).toHaveLength(9)
  expect(screen.getAllByAltText('')[8]).toHaveAttribute('src', 'blob:photo-9.png')

  moveFirstPhotoToSecond()
  expect(screen.getAllByAltText('')[0]).toHaveAttribute('src', 'blob:photo-2.png')

  await removeFirstPhoto()
  expect(screen.getByText('8/9')).toBeInTheDocument()
  expect(screen.getAllByAltText('')[0]).toHaveAttribute('src', 'blob:photo-1.png')
  expect(screen.getByLabelText('Add Photo')).toBeInTheDocument()
  expect(uploadPhoto).not.toHaveBeenCalled()
  expect(reorderPhotos).not.toHaveBeenCalled()
  expect(deletePhoto).not.toHaveBeenCalled()
})

it('uploads an added photo, promotes it when reordered, and removes it when deleted', async () => {
  uploadPhoto.mockResolvedValueOnce(backPhoto)
  reorderPhotos.mockResolvedValueOnce(undefined)
  deletePhoto.mockResolvedValueOnce(undefined)
  renderGrid([frontPhoto])

  const file = new File(['image'], 'back.png', { type: 'image/png' })
  await uploadFiles(file)
  expect(await screen.findByText('2/9')).toBeInTheDocument()
  expect(uploadPhoto).toHaveBeenCalledWith(file)
  expect(screen.getAllByAltText('')[1]).toHaveAttribute('src', '/back.png')

  moveFirstPhotoToSecond()
  await waitFor(() => expect(screen.getAllByAltText('')[0]).toHaveAttribute('src', '/back.png'))
  expect(reorderPhotos).toHaveBeenCalledWith(['back', 'front'])
  expect(screen.getByText('Main').parentElement).toContainElement(screen.getAllByAltText('')[0])

  await removeFirstPhoto()
  expect(await screen.findByText('1/9')).toBeInTheDocument()
  expect(deletePhoto).toHaveBeenCalledWith('back')
  expect(screen.getByAltText('')).toHaveAttribute('src', '/front.png')
})

it.each([
  { message: 'Failed to upload photo', mutation: uploadPhoto, change: () =>
    uploadFiles(new File(['image'], 'extra.png', { type: 'image/png' })) },
  { message: 'Failed to delete photo', mutation: deletePhoto, change: removeFirstPhoto },
  { message: 'Failed to reorder photos', mutation: reorderPhotos, change: moveFirstPhotoToSecond },
])('shows "$message" and preserves the displayed photos', async ({ message, mutation, change }) => {
  mutation.mockRejectedValueOnce({ status: 500, message: 'An unexpected error occurred.' })
  renderGrid([frontPhoto, backPhoto])

  await change()

  expect(await screen.findByText(message)).toBeInTheDocument()
  expect(screen.getByText('2/9')).toBeInTheDocument()
  expect(screen.getAllByAltText('').map(photo => photo.getAttribute('src'))).toEqual(['/front.png', '/back.png'])
})
