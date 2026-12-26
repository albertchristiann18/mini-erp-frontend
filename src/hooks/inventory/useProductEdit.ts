/**
 * useProductEdit — state machine for ProductEditPage.
 *
 * Owns: RHF form setup + submit logic, variant-rows state, dimension state,
 * suppliers edit logic, photo state, derived values.
 * Components receive a view-model slice + callbacks; they never touch api/ directly.
 */
import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  useProduct,
  useCreateProduct,
  useUpdateProduct,
  useSaveVariants,
  useCategories,
  useProductSuppliers,
  useCreateProductSupplier,
  useDeleteProductSupplier,
  useSuppliers,
  useSaveAnyVariants,
  useUploadAnyVariantPhoto,
  useUploadDimensionImage,
  useDeleteDimensionImage,
} from '../api/inventory'
import { toast } from '../../lib/toast'
import type { ProductPhoto, DimensionImage } from '../../types/inventory'
import type { SaveVariantsPayload } from '../../api/inventory'
import { serverMessage, type ApiError } from '../../lib/errors'
import type { VariantRow } from './types'
import {
  productSchema,
  initializeRows,
  initializeDimState,
  toDimensions,
} from './productEditHelpers'
import {
  hasDimStructureChanged,
  buildUpdatePayload,
  buildCreatePayload,
  buildVariantItems,
  makeNewRowsForDim1,
  makeNewRowsForDim2,
  dropRowsWithoutDim2,
  restoreRowsDroppedForDim2,
  makeDimImageUploadHandler,
  makeDimImageDeleteHandler,
} from './productEditPayload'
import type { ProductFormValues, UseProductEditResult } from './productEditHelpers'

export type { ProductFormValues, UseProductEditResult }

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useProductEdit(): UseProductEditResult {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const isEditing = !!id

  const { data: product, isLoading: productLoading, isError: isProductError, error: productQueryError, refetch: refetchProduct } = useProduct(id ?? '')
  const productError = isProductError ? (productQueryError as unknown as ApiError) : null
  const { data: categoriesData } = useCategories()
  const createMutation = useCreateProduct()
  const updateMutation = useUpdateProduct()
  const saveMutation = useSaveVariants(id ?? '')
  const saveAnyVariantsMutation = useSaveAnyVariants()
  const uploadAnyVariantPhotoMutation = useUploadAnyVariantPhoto()
  const uploadDimensionImageMutation = useUploadDimensionImage(id ?? '')
  const deleteDimensionImageMutation = useDeleteDimensionImage(id ?? '')

  const form = useForm<ProductFormValues>({ resolver: zodResolver(productSchema), defaultValues: { category: '' } })
  const { reset, watch } = form

  const [photos, setPhotos] = useState<ProductPhoto[]>([])
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [rows, setRows] = useState<VariantRow[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [brand, setBrand] = useState('')
  const [dim1Key, setDim1Key] = useState('')
  const [dim1Options, setDim1Options] = useState<string[]>([])
  const [dim2Key, setDim2Key] = useState('')
  const [dim2Options, setDim2Options] = useState<string[]>([])
  const [showDim1, setShowDim1] = useState(false)
  const [showDim2, setShowDim2] = useState(false)
  const [dimensionImages, setDimensionImages] = useState<DimensionImage[]>([])
  const [pendingDimImageDeletions, setPendingDimImageDeletions] = useState<
    Array<{ dimKey: string; dimValue: string }>
  >([])
  const [removeDimConfirm, setRemoveDimConfirm] = useState<1 | 2 | null>(null)
  const [newSupplierSelectedId, setNewSupplierSelectedId] = useState('')
  const [newSupplierLink, setNewSupplierLink] = useState('')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [showAttachSupplierModal, setShowAttachSupplierModal] = useState(false)

  const { data: productSuppliersData, isLoading: suppliersLoading } = useProductSuppliers(id ?? '')
  const createProductSupplierMutation = useCreateProductSupplier(id ?? '')
  const deleteProductSupplierMutation = useDeleteProductSupplier(id ?? '')
  const { data: suppliersData } = useSuppliers(supplierSearch ? { search: supplierSearch } : undefined)

  useEffect(() => {
    if (product && isEditing) {
      reset({
        name: product.name,
        category: product.category_id,
        description: product.description,
        is_active: product.is_active,
        weight: product.weight ?? 0,
        length: product.length ?? 0,
        width: product.width ?? 0,
        height: product.height ?? 0,
      })
      setBrand(product.specifications?.Merek ?? product.specifications?.Brand ?? '')
      setPhotos(product.photos ?? [])
      const dimState = initializeDimState(product)
      setDim1Key(dimState.dim1Key)
      setDim1Options(dimState.dim1Options)
      setDim2Key(dimState.dim2Key)
      setDim2Options(dimState.dim2Options)
      setShowDim1(!!dimState.dim1Key || dimState.dim1Options.length > 0)
      setShowDim2(!!dimState.dim2Key || dimState.dim2Options.length > 0)
      setDimensionImages(product.dimension_images ?? [])
      const dims = toDimensions(dimState.dim1Key, dimState.dim1Options, dimState.dim2Key, dimState.dim2Options)
      setRows(initializeRows(product, dims))
      setPendingDimImageDeletions([])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, isEditing])

  const categories = categoriesData?.results ?? []
  const selectedCategoryCode = categories.find(c => c.id === watch('category'))?.category_code ?? ''

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleAddProductSupplier = async () => {
    if (!newSupplierSelectedId) return
    try {
      await createProductSupplierMutation.mutateAsync({
        supplier_id: newSupplierSelectedId,
        supplier_link: newSupplierLink || null,
      })
      setNewSupplierSelectedId('')
      setNewSupplierLink('')
      setSupplierSearch('')
      toast.success('Supplier linked')
    } catch (err) {
      toast.error(serverMessage(err as ApiError, 'Failed to link supplier'))
    }
  }

  const handleRemoveRow = (idx: number) => {
    if (rows[idx].hasStock) {
      toast.error('Cannot remove - this variant has stock history')
      return
    }
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, removed: true } : r)))
  }

  const handleRowChange = (
    idx: number,
    field: 'sku_variant_code' | 'base_price',
    value: string | number,
  ) => {
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, [field]: value, ...(field === 'sku_variant_code' ? { skuTyped: true } : {}) } : r)))
  }

  const handleDim1OptionsChange = (newOptions: string[]) => {
    if (!dim1Key) return
    const removed = dim1Options.filter(o => !newOptions.includes(o))
    if (removed.length > 0) {
      const hasRemovedStock = removed.some(v => rows.some(r => !r.removed && r.variantValues[dim1Key] === v && r.hasStock))
      if (hasRemovedStock) { toast.error('Tidak dapat menghapus opsi: ada varian dengan stok'); return }
      setRows(prev => prev.map(r => !r.removed && removed.includes(r.variantValues[dim1Key] ?? '') ? { ...r, removed: true } : r))
    }
    const added = newOptions.filter(o => !dim1Options.includes(o))
    setDim1Options(newOptions)
    if (added.length > 0) {
      const kept = rows.filter(r => !removed.includes(r.variantValues[dim1Key] ?? ''))
      const newRows = makeNewRowsForDim1(added, kept, dim1Key, dim2Key, newOptions, dim2Options, product?.sku_code ?? '', selectedCategoryCode)
      if (newRows.length > 0) setRows(prev => [...prev, ...newRows])
    }
  }

  const handleDim2OptionsChange = (newOptions: string[]) => {
    if (!dim2Key) return
    const removed = dim2Options.filter(o => !newOptions.includes(o))
    if (removed.length > 0) {
      const hasRemovedStock = removed.some(v => rows.some(r => !r.removed && r.variantValues[dim2Key] === v && r.hasStock))
      if (hasRemovedStock) { toast.error('Tidak dapat menghapus opsi: ada varian dengan stok'); return }
      setRows(prev => prev.map(r => !r.removed && removed.includes(r.variantValues[dim2Key] ?? '') ? { ...r, removed: true } : r))
    }
    const added = newOptions.filter(o => !dim2Options.includes(o))
    setDim2Options(newOptions)
    if (added.length > 0) {
      const kept = rows.filter(r => !removed.includes(r.variantValues[dim2Key] ?? ''))
      const newRows = makeNewRowsForDim2(added, kept, dim1Key, dim2Key, dim1Options, newOptions, product?.sku_code ?? '', selectedCategoryCode)
      if (newRows.length > 0) setRows(prev => [...prev, ...newRows])
      if (dim2Options.length === 0 && dim1Options.length > 0) setRows(prev => dropRowsWithoutDim2(prev, dim2Key))
    }
    if (newOptions.length === 0) setRows(prev => restoreRowsDroppedForDim2(prev, dim1Key, dim1Options))
  }

  const handleAddVariasi = (slot: 1 | 2) => { if (slot === 1) setShowDim1(true); else setShowDim2(true) }
  const handleRemoveDim1 = () => setRemoveDimConfirm(1)
  const handleRemoveDim2 = () => setRemoveDimConfirm(2)

  const confirmRemoveDim = () => {
    if (removeDimConfirm === 1) {
      if (dim1Key) setRows(prev => prev.map(r => dim1Key && r.variantValues[dim1Key] ? { ...r, removed: true, droppedForDim2: false } : r))
      setShowDim1(false); setShowDim2(false); setDim1Key(''); setDim1Options([]); setDim2Key(''); setDim2Options([])
    } else if (removeDimConfirm === 2) {
      if (dim2Key) setRows(prev => prev.map(r => dim2Key && r.variantValues[dim2Key] ? { ...r, removed: true } : r))
      setRows(prev => restoreRowsDroppedForDim2(prev, dim1Key, dim1Options))
      setShowDim2(false); setDim2Key(''); setDim2Options([])
    }
    setRemoveDimConfirm(null)
  }

  const handleSwapConfirmed = () => {
    const imagesToDelete = dimensionImages.filter(di => di.dim_key === dim1Key).map(di => ({ dimKey: di.dim_key, dimValue: di.dim_value }))
    if (imagesToDelete.length > 0) {
      setPendingDimImageDeletions(prev => [...prev, ...imagesToDelete])
      setDimensionImages(prev => prev.filter(di => di.dim_key !== dim1Key))
    }
    const oldDim1Key = dim1Key; const oldDim1Opts = dim1Options
    setDim1Key(dim2Key); setDim1Options(dim2Options); setDim2Key(oldDim1Key); setDim2Options(oldDim1Opts)
  }

  const handleBulkFillPrice = (price: number) =>
    setRows(prev => prev.map(r => !r.removed ? { ...r, base_price: price } : r))

  const handleDimensionImageUpload = makeDimImageUploadHandler(id, uploadDimensionImageMutation, setDimensionImages)
  const handleDimensionImageDelete = makeDimImageDeleteHandler(id, deleteDimensionImageMutation, setDimensionImages)

  const onSubmit = async (values: ProductFormValues) => {
    if (showDim1 && showDim2 && dim1Key && dim2Key && dim1Key === dim2Key) {
      toast.error('Variasi 1 dan Variasi 2 tidak boleh memiliki nama yang sama'); return
    }
    const dimStructureChanged = isEditing && product
      ? hasDimStructureChanged(product, dim1Key, dim2Key, dim1Options, dim2Options)
      : false
    setIsSaving(true)
    let productId = id ?? ''
    let newProductSku: string | undefined
    try {
      if (isEditing) {
        await updateMutation.mutateAsync({ id: productId, data: buildUpdatePayload(values, brand, product?.specifications as Record<string, string> | undefined, dim1Key, dim2Key, dim1Options, dim2Options, !!product?.mirror_of) })
      } else {
        const created = await createMutation.mutateAsync(buildCreatePayload(values, brand, dim1Key, dim2Key, dim1Options, dim2Options))
        productId = created.id
        newProductSku = created.sku_code
      }
    } catch (err) { toast.error(serverMessage(err as ApiError, isEditing ? 'Failed to save product' : 'Failed to create product')); setIsSaving(false); return }
    try {
      if (pendingDimImageDeletions.length > 0 && id) {
        await Promise.allSettled(pendingDimImageDeletions.map(({ dimKey, dimValue }) => deleteDimensionImageMutation.mutateAsync({ dimKey, dimValue })))
        setPendingDimImageDeletions([])
      }
      const variantOptionsForSave: Record<string, string[]> = {}
      if (dim1Key) variantOptionsForSave[dim1Key] = dim1Options
      if (dim2Key) variantOptionsForSave[dim2Key] = dim2Options
      const activeRows = rows.filter(r => !r.removed)
      const variantsPayload: SaveVariantsPayload = { variant_options: variantOptionsForSave, variants: buildVariantItems(activeRows, newProductSku, dim1Key, dim2Key) }
      // Saving an empty list on a new product would deactivate the server's Default variant.
      if (isEditing) await saveMutation.mutateAsync(variantsPayload)
      else if (activeRows.length > 0) await saveAnyVariantsMutation.mutateAsync({ productId, data: variantsPayload })
      const activeRowsWithPhotos = rows.filter(r => !r.removed && r.id && r.pendingPhoto)
      await Promise.allSettled(activeRowsWithPhotos.map(r => uploadAnyVariantPhotoMutation.mutateAsync({ productId, variantId: r.id!, image: r.pendingPhoto! }).catch(() => {})))
      if (dimStructureChanged) toast.warning('Struktur variasi berubah — listing Shopee mungkin perlu disinkronkan ulang')
      toast.success(isEditing ? 'Product saved' : 'Product created')
      navigate(`/inventory/products/${productId}`)
    } catch (err) { toast.error(`Info produk tersimpan. Gagal menyimpan varian — ${serverMessage(err as ApiError, 'coba lagi.')}`) }
    finally { setIsSaving(false) }
  }

  return {
    isEditing, id, form, isSaving, product, productLoading, productError, isProductError, refetchProduct,
    categories, selectedCategoryCode,
    photos, pendingFiles, setPhotos, setPendingFiles, brand, setBrand,
    dim1Key, dim1Options, dim2Key, dim2Options, showDim1, showDim2,
    dimensionImages, removeDimConfirm, setRemoveDimConfirm, setDim1Key, setDim2Key, rows,
    productSuppliersData, suppliersLoading, suppliersData,
    newSupplierSelectedId, newSupplierLink, supplierSearch, showAttachSupplierModal,
    setNewSupplierSelectedId, setNewSupplierLink, setSupplierSearch, setShowAttachSupplierModal,
    createProductSupplierMutation, deleteProductSupplierMutation,
    handleAddProductSupplier, handleRemoveRow, handleRowChange,
    handleDim1OptionsChange, handleDim2OptionsChange, handleAddVariasi,
    handleRemoveDim1, handleRemoveDim2, confirmRemoveDim, handleSwapConfirmed,
    handleBulkFillPrice, handleDimensionImageUpload, handleDimensionImageDelete, onSubmit,
  }
}
