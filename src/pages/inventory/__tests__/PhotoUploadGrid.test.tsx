import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PhotoUploadGrid } from '../PhotoUploadGrid'

vi.mock('../../../hooks/api/inventory', () => ({
  useUploadProductPhoto: vi.fn(),
  useDeleteProductPhoto: vi.fn(),
  useReorderProductPhotos: vi.fn(),
}))

it('holds one preview URL per file and releases it on removal or unmount', () => {
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(file => `blob:${(file as File).name}`)
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const front = new File(['front'], 'front.jpg')
  const back = new File(['back'], 'back.jpg')
  const props = { productId: null, photos: [], onPhotosChange: vi.fn(), onPendingFilesChange: vi.fn(), runProductWrite: vi.fn() }
  const { rerender, unmount } = render(<PhotoUploadGrid {...props} pendingFiles={[front, back]} />)

  try {
    rerender(<PhotoUploadGrid {...props} pendingFiles={[back, front]} />)
    expect(create.mock.calls).toEqual([[front], [back]])
    expect(revoke).not.toHaveBeenCalled()

    rerender(<PhotoUploadGrid {...props} pendingFiles={[back]} />)
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:front.jpg')

    unmount()
    expect(revoke.mock.calls).toEqual([['blob:front.jpg'], ['blob:back.jpg']])
  } finally {
    create.mockRestore()
    revoke.mockRestore()
  }
})
