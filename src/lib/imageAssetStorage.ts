export type ImageAssetVariant = 'thumb' | 'medium' | 'full'

export type StoredImageAssetRecord = {
  id: string
  mimeType: string
  naturalWidth: number
  naturalHeight: number
  createdAt: string
  updatedAt: string
  variants: Record<ImageAssetVariant, string>
}

const imageAssetDbName = 'role-flow-image-assets'
const imageAssetStoreName = 'image-assets'
const imageAssetDbVersion = 1

const variantMaxSizes: Record<ImageAssetVariant, number> = {
  thumb: 480,
  medium: 2048,
  full: 4096,
}

function canUseIndexedDb() {
  return typeof window !== 'undefined' && 'indexedDB' in window
}

function openImageAssetDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!canUseIndexedDb()) {
      reject(new Error('当前环境不支持 IndexedDB'))
      return
    }

    const request = window.indexedDB.open(imageAssetDbName, imageAssetDbVersion)

    request.onerror = () => {
      reject(request.error ?? new Error('打开图片资产数据库失败'))
    }

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(imageAssetStoreName)) {
        database.createObjectStore(imageAssetStoreName, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => {
      resolve(request.result)
    }
  })
}

function withStore<T>(mode: IDBTransactionMode, handler: (store: IDBObjectStore) => Promise<T> | T) {
  return openImageAssetDb().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(imageAssetStoreName, mode)
        const store = transaction.objectStore(imageAssetStoreName)

        Promise.resolve(handler(store))
          .then((value) => {
            transaction.oncomplete = () => {
              database.close()
              resolve(value)
            }
            transaction.onerror = () => {
              database.close()
              reject(transaction.error ?? new Error('图片资产数据库事务失败'))
            }
            transaction.onabort = () => {
              database.close()
              reject(transaction.error ?? new Error('图片资产数据库事务被中止'))
            }
          })
          .catch((error) => {
            database.close()
            reject(error)
          })
      }),
  )
}

function readFileAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onerror = () => {
      reject(reader.error ?? new Error('读取图片失败'))
    }

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
        return
      }

      reject(new Error('图片读取结果无效'))
    }

    reader.readAsDataURL(file)
  })
}

function loadImageElement(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'

    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片加载失败'))
    image.src = src
  })
}

function normalizeMimeType(mimeType?: string) {
  if (!mimeType) {
    return 'image/jpeg'
  }

  if (mimeType === 'image/png' || mimeType === 'image/webp' || mimeType === 'image/jpeg') {
    return mimeType
  }

  return 'image/jpeg'
}

function getCanvasTargetSize(width: number, height: number, maxSize: number) {
  const longestEdge = Math.max(width, height)

  if (!Number.isFinite(longestEdge) || longestEdge <= 0) {
    return { width: 1, height: 1 }
  }

  if (longestEdge <= maxSize) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    }
  }

  const scale = maxSize / longestEdge

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function renderVariantDataUrl(image: HTMLImageElement, mimeType: string, variant: ImageAssetVariant) {
  const targetSize = getCanvasTargetSize(image.naturalWidth, image.naturalHeight, variantMaxSizes[variant])
  const canvas = document.createElement('canvas')
  canvas.width = targetSize.width
  canvas.height = targetSize.height

  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('无法创建图片画布')
  }

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = variant === 'thumb' ? 'medium' : 'high'
  context.drawImage(image, 0, 0, targetSize.width, targetSize.height)

  const quality =
    mimeType === 'image/jpeg'
      ? variant === 'thumb'
        ? 0.72
        : variant === 'medium'
          ? 0.86
          : 0.94
      : undefined

  return canvas.toDataURL(mimeType, quality)
}

async function buildImageAssetRecord(sourceDataUrl: string, mimeType: string, preferredId?: string): Promise<StoredImageAssetRecord> {
  const normalizedMimeType = normalizeMimeType(mimeType)
  const image = await loadImageElement(sourceDataUrl)
  const now = new Date().toISOString()

  return {
    id: preferredId ?? `asset-${crypto.randomUUID()}`,
    mimeType: normalizedMimeType,
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
    createdAt: now,
    updatedAt: now,
    variants: {
      thumb: renderVariantDataUrl(image, normalizedMimeType, 'thumb'),
      medium: renderVariantDataUrl(image, normalizedMimeType, 'medium'),
      full: sourceDataUrl,
    },
  }
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('图片资产请求失败'))
  })
}

export async function saveImageAsset(record: StoredImageAssetRecord) {
  await withStore('readwrite', async (store) => {
    await requestToPromise(store.put(record))
  })

  return record
}

export async function createImageAssetFromFile(file: Blob, options?: { assetId?: string; mimeType?: string }) {
  const sourceDataUrl = await readFileAsDataUrl(file)
  const record = await buildImageAssetRecord(sourceDataUrl, options?.mimeType ?? file.type, options?.assetId)
  await saveImageAsset(record)
  return record
}

export async function createImageAssetFromDataUrl(dataUrl: string, options?: { assetId?: string; mimeType?: string }) {
  const mimeTypeMatch = /^data:([^;,]+)[;,]/.exec(dataUrl)
  const record = await buildImageAssetRecord(dataUrl, options?.mimeType ?? mimeTypeMatch?.[1] ?? 'image/png', options?.assetId)
  await saveImageAsset(record)
  return record
}

export async function getImageAsset(assetId: string) {
  return withStore('readonly', async (store) => requestToPromise(store.get(assetId) as IDBRequest<StoredImageAssetRecord | undefined>))
}

export async function getImageAssets(assetIds: string[]) {
  const uniqueIds = Array.from(new Set(assetIds.filter((assetId) => assetId.trim().length > 0)))

  if (uniqueIds.length === 0) {
    return {} as Record<string, StoredImageAssetRecord>
  }

  const entries = await Promise.all(
    uniqueIds.map(async (assetId) => {
      const asset = await getImageAsset(assetId)
      return asset ? ([assetId, asset] as const) : null
    }),
  )

  return Object.fromEntries(entries.filter((entry): entry is readonly [string, StoredImageAssetRecord] => !!entry))
}

export async function importImageAssetBundle(records: StoredImageAssetRecord[]) {
  if (records.length === 0) {
    return
  }

  await withStore('readwrite', async (store) => {
    await Promise.all(records.map((record) => requestToPromise(store.put(record))))
  })
}

export async function exportImageAssetBundle(assetIds: string[]) {
  const assetMap = await getImageAssets(assetIds)
  return assetIds
    .map((assetId) => assetMap[assetId])
    .filter((record): record is StoredImageAssetRecord => !!record)
}
