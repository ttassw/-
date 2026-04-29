import type { Edge, Node, Viewport } from 'reactflow'

export type StoredEditableNodeData = {
  title: string
  contentHtml: string
  tone?: 'mist' | 'stone' | 'slate' | 'smoke' | 'sage' | 'frost' | 'blush' | 'dusk'
}

export type StoredImageOverlayPoint = {
  x: number
  y: number
}

export type StoredImageOverlayStroke = {
  id: string
  mode: 'draw' | 'erase'
  color: string
  size: number
  points: StoredImageOverlayPoint[]
}

export type StoredImageNodeData = {
  title: string
  assetId?: string
  imageSrc?: string
  naturalWidth: number
  naturalHeight: number
  overlayStrokes: StoredImageOverlayStroke[]
}

export type StoredVideoNodeData = {
  title: string
  assetId?: string
  posterSrc?: string
  naturalWidth: number
  naturalHeight: number
  duration: number
}

export type StoredAudioNodeData = {
  title: string
  audioSrc?: string
  voiceId?: string
  voiceOrigin?: 'design' | 'clone' | 'synthesize'
  description?: string
  transcript?: string
  duration?: number
}

export type StoredBoardNodeData = {
  title: string
  boardId: string
  canvasColor?: string
}

export type StoredGroupNodeData = {
  title: string
  fill?: string
  collapsed?: boolean
  expandedWidth?: number
  expandedHeight?: number
}

export type StoredNodeData =
  | StoredEditableNodeData
  | StoredImageNodeData
  | StoredVideoNodeData
  | StoredAudioNodeData
  | StoredGroupNodeData
  | StoredBoardNodeData

export type StoredFlowDocument = {
  id: string
  title: string
  updatedAt: string
  canvasColor?: string
  nodes: Array<Node<StoredNodeData>>
  edges: Edge[]
  viewport: Viewport
}

export type StoredFlowSummary = {
  id: string
  title: string
  updatedAt: string
  pinned: boolean
  order: number
  folderId?: string
  canvasColor?: string
  nodeCount: number
  edgeCount: number
  previewNodes: Array<{
    x: number
    y: number
    width: number
    height: number
    kind: 'node' | 'group'
  }>
}

type StoredFlowMeta = {
  pinned?: boolean
  order?: number
  folderId?: string
}

export type StoredFlowFolder = {
  id: string
  name: string
  order: number
}

export type StoredFlowProjectBoardRecord = {
  summary: StoredFlowSummary
  document: StoredFlowDocument
}

export type StoredFlowProjectSnapshot = {
  id: string
  title: string
  updatedAt: string
  lastFlowId?: string
  folders: StoredFlowFolder[]
  boards: StoredFlowProjectBoardRecord[]
}

const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 }
const imageNodeHeaderHeight = 42

function fitStoredImageNodeSize(naturalWidth: number, naturalHeight: number) {
  if (!naturalWidth || !naturalHeight) {
    return { width: 320, height: 220 }
  }

  const aspectRatio = naturalWidth / naturalHeight
  let width = Math.min(Math.max(naturalWidth * 0.22, 220), 520)
  let height = width / aspectRatio

  if (height > 420) {
    height = 420
    width = height * aspectRatio
  }

  return {
    width: Math.round(width),
    height: Math.round(height + imageNodeHeaderHeight),
  }
}

const defaultFlowDocuments: Record<string, StoredFlowDocument> = {
  'blank-canvas': {
    id: 'blank-canvas',
    title: '空白画板',
    updatedAt: new Date().toISOString(),
    canvasColor: 'mist',
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: [],
  },
  'character-design-map': {
    id: 'character-design-map',
    title: '\u89d2\u8272\u6d41\u7a0b\u677f',
    updatedAt: new Date().toISOString(),
    canvasColor: 'mist',
    viewport: { x: 72, y: 104, zoom: 0.88 },
    nodes: [
      {
        id: 'brief',
        type: 'editableText',
        position: { x: 64, y: 140 },
        data: {
          title: '\u89d2\u8272\u6838\u5fc3\u8bbe\u5b9a',
          contentHtml: '<div>\u4e16\u754c\u89c2\u3001\u9635\u8425\u3001\u60c5\u7eea\u5173\u952e\u8bcd</div>',
          tone: 'mist',
        },
      },
      {
        id: 'visual',
        type: 'editableText',
        position: { x: 380, y: 140 },
        data: {
          title: '\u89c6\u89c9\u951a\u70b9',
          contentHtml: '<div>\u8f6e\u5ed3\u3001\u8272\u5f69\u3001\u6750\u8d28\u3001\u7b26\u53f7</div>',
          tone: 'smoke',
        },
      },
      {
        id: 'details',
        type: 'editableText',
        position: { x: 700, y: 140 },
        data: {
          title: '\u7ec6\u8282\u62c6\u5206',
          contentHtml: '<div>\u53d1\u578b\u3001\u670d\u88c5\u3001\u6b66\u5668\u3001\u914d\u4ef6</div>',
          tone: 'stone',
        },
      },
      {
        id: 'review',
        type: 'editableText',
        position: { x: 380, y: 360 },
        data: {
          title: '\u8fed\u4ee3\u53cd\u9988',
          contentHtml: '<div>\u8bb0\u5f55\u4fee\u6539\u70b9\u5e76\u56de\u6d41\u5230\u8bbe\u8ba1\u7a3f</div>',
          tone: 'slate',
        },
      },
    ],
    edges: [
      {
        id: 'brief-visual',
        source: 'brief',
        target: 'visual',
        type: 'smoothstep',
      },
      {
        id: 'visual-details',
        source: 'visual',
        target: 'details',
        type: 'smoothstep',
      },
      {
        id: 'details-review',
        source: 'details',
        target: 'review',
        type: 'smoothstep',
      },
      {
        id: 'review-brief',
        source: 'review',
        target: 'brief',
        type: 'smoothstep',
      },
    ],
  },
}

function getStorageKey(id: string) {
  return `role-flow:${id}`
}

function getMetaStorageKey(id: string) {
  return `role-flow-meta:${id}`
}

const flowFoldersStorageKey = 'role-flow-folders'
const currentProjectSnapshotStorageKey = 'role-flow-current-project'
const reservedFlowDocumentIds = new Set(['project-info'])

export function sanitizeStoredNodeHierarchy<T extends StoredNodeData | { label?: string; tone?: StoredEditableNodeData['tone'] }>(
  nodes: Array<Node<T>>,
): Array<Node<T>> {
  const clonedNodes = nodes.map((node) => ({ ...node }))
  const nodeMap = new Map(clonedNodes.map((node) => [node.id, node] as const))
  const validParentCache = new Map<string, string | null>()
  const depthCache = new Map<string, number>()

  function resolveValidParentId(nodeId: string, trail = new Set<string>()): string | null {
    if (validParentCache.has(nodeId)) {
      return validParentCache.get(nodeId) ?? null
    }

    const node = nodeMap.get(nodeId)
    const parentId = node?.parentNode

    if (!node || !parentId || parentId === nodeId || trail.has(nodeId)) {
      validParentCache.set(nodeId, null)
      return null
    }

    const parentNode = nodeMap.get(parentId)

    if (!parentNode || parentNode.type !== 'groupFrame') {
      validParentCache.set(nodeId, null)
      return null
    }

    const nextTrail = new Set(trail)
    nextTrail.add(nodeId)

    if (parentNode.parentNode) {
      const resolvedAncestorParentId = resolveValidParentId(parentNode.id, nextTrail)

      if (!resolvedAncestorParentId && parentNode.parentNode) {
        validParentCache.set(nodeId, null)
        return null
      }
    }

    validParentCache.set(nodeId, parentId)
    return parentId
  }

  function getNodeDepth(nodeId: string): number {
    if (depthCache.has(nodeId)) {
      return depthCache.get(nodeId) ?? 0
    }

    const parentId = resolveValidParentId(nodeId)
    const depth = parentId ? getNodeDepth(parentId) + 1 : 0
    depthCache.set(nodeId, depth)
    return depth
  }

  const sanitizedNodes = clonedNodes.map((node) => {
    const validParentId = resolveValidParentId(node.id)

    if (node.parentNode && !validParentId) {
      return {
        ...node,
        parentNode: undefined,
        extent: undefined,
        expandParent: undefined,
        zIndex: undefined,
      }
    }

    return node
  })

  return sanitizedNodes
    .map((node, index) => ({
      node,
      index,
      depth: getNodeDepth(node.id),
    }))
    .sort((left, right) => left.depth - right.depth || left.index - right.index)
    .map((entry) => entry.node)
}

function getFlowIdFromStorageKey(storageKey: string) {
  return storageKey.startsWith('role-flow:') ? storageKey.slice('role-flow:'.length) : null
}

function isStoredFlowDocumentRecord(rawValue: string | null) {
  if (!rawValue) {
    return false
  }

  try {
    const parsedValue = JSON.parse(rawValue) as Partial<StoredFlowDocument> | null
    return !!parsedValue && Array.isArray(parsedValue.nodes) && Array.isArray(parsedValue.edges)
  } catch {
    return false
  }
}

function readFlowMeta(id: string): StoredFlowMeta {
  const rawMeta = localStorage.getItem(getMetaStorageKey(id))

  if (!rawMeta) {
    return {}
  }

  try {
    return JSON.parse(rawMeta) as StoredFlowMeta
  } catch {
    return {}
  }
}

function writeFlowMeta(id: string, meta: StoredFlowMeta) {
  localStorage.setItem(getMetaStorageKey(id), JSON.stringify(meta))
}

function readFlowFoldersFromStorage(): StoredFlowFolder[] {
  const rawFolders = localStorage.getItem(flowFoldersStorageKey)

  if (!rawFolders) {
    return []
  }

  try {
    const parsedFolders = JSON.parse(rawFolders) as Array<Partial<StoredFlowFolder>>

    if (!Array.isArray(parsedFolders)) {
      return []
    }

    return parsedFolders
      .map((folder, index) => ({
        id: typeof folder.id === 'string' && folder.id.trim().length > 0 ? folder.id.trim() : `folder-${index}`,
        name: typeof folder.name === 'string' && folder.name.trim().length > 0 ? folder.name.trim() : `闂佸搫鍊稿ú锝呪枎閵忊€崇窞?${index + 1}`,
        order: typeof folder.order === 'number' ? folder.order : index,
      }))
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN'))
  } catch {
    return []
  }
}

function writeFlowFoldersToStorage(folders: StoredFlowFolder[]) {
  localStorage.setItem(flowFoldersStorageKey, JSON.stringify(folders))
}

function normalizeFlowFolderOrders() {
  const folders = readFlowFoldersFromStorage()
  const normalizedFolders = folders.map((folder, index) => ({
    ...folder,
    order: index,
  }))

  if (JSON.stringify(normalizedFolders) !== JSON.stringify(folders)) {
    writeFlowFoldersToStorage(normalizedFolders)
  }
}

function getAllKnownFlowIds() {
  const flowIds = new Set<string>(Object.keys(defaultFlowDocuments))

  for (let index = 0; index < localStorage.length; index += 1) {
    const storageKey = localStorage.key(index)

    if (!storageKey) {
      continue
    }

    const flowId = getFlowIdFromStorageKey(storageKey)

    if (
      flowId &&
      !reservedFlowDocumentIds.has(flowId) &&
      isStoredFlowDocumentRecord(localStorage.getItem(storageKey))
    ) {
      flowIds.add(flowId)
    }
  }

  return Array.from(flowIds)
}

function getNextFlowOrder() {
  const maxOrder = getAllKnownFlowIds().reduce((currentMax, id) => {
    const meta = readFlowMeta(id)
    return Math.max(currentMax, meta.order ?? -1)
  }, -1)

  return maxOrder + 1
}

function compareFlowSummaryOrder(
  left: Pick<StoredFlowSummary, 'id' | 'title' | 'pinned' | 'order'>,
  right: Pick<StoredFlowSummary, 'id' | 'title' | 'pinned' | 'order'>,
) {
  if (left.pinned !== right.pinned) {
    return left.pinned ? -1 : 1
  }

  if (left.order !== right.order) {
    return left.order - right.order
  }

  return left.title.localeCompare(right.title, 'zh-Hans-CN') || left.id.localeCompare(right.id)
}

function normalizeFlowOrders() {
  const entries = getAllKnownFlowIds().map((id) => {
    const document = readFlowDocument(id)
    const meta = readFlowMeta(id)

    return {
      id,
      title: document.title,
      pinned: !!meta.pinned,
      order: typeof meta.order === 'number' ? meta.order : Number.MAX_SAFE_INTEGER,
      meta,
    }
  })

  const normalizedEntries = [...entries].sort(compareFlowSummaryOrder)

  normalizedEntries.forEach((entry, index) => {
    if (entry.meta.order !== index) {
      writeFlowMeta(entry.id, {
        ...entry.meta,
        order: index,
      })
    }
  })
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function labelToNodeData(label: string): StoredEditableNodeData {
  const lines = label.split('\n')
  const [titleLine, ...bodyLines] = lines
  const title = titleLine?.trim() || '\u672a\u547d\u540d\u8282\u70b9'
  const content = bodyLines.length > 0 ? bodyLines.join('\n') : ''
  const contentHtml = content
    ? content
        .split('\n')
        .map((line) => `<div>${escapeHtml(line)}</div>`)
        .join('')
    : '<div><br></div>'

  return {
    title,
    contentHtml,
    tone: 'mist',
  }
}

function normalizeEditableData(data: Partial<StoredEditableNodeData> & { label?: string }): StoredEditableNodeData {
  if (typeof data.label === 'string') {
    return {
      ...labelToNodeData(data.label),
      tone: data.tone ?? 'mist',
    }
  }

  return {
    title: data.title || '\u672a\u547d\u540d\u8282\u70b9',
    contentHtml: data.contentHtml || '<div><br></div>',
    tone: data.tone ?? 'mist',
  }
}

function normalizeImageStroke(stroke: Partial<StoredImageOverlayStroke> | null | undefined, index: number): StoredImageOverlayStroke {
  return {
    id: stroke?.id || `stroke-${index}`,
    mode: stroke?.mode === 'erase' ? 'erase' : 'draw',
    color: stroke?.color || '#eb6b2c',
    size: typeof stroke?.size === 'number' ? stroke.size : 0.018,
    points: Array.isArray(stroke?.points)
      ? stroke.points
          .map((point) => ({
            x: typeof point?.x === 'number' ? point.x : 0,
            y: typeof point?.y === 'number' ? point.y : 0,
          }))
          .filter((point, pointIndex, array) => array.length === 1 || pointIndex === 0 || point.x !== array[pointIndex - 1].x || point.y !== array[pointIndex - 1].y)
      : [],
  }
}

function normalizeImageNodeData(data: Partial<StoredImageNodeData>): StoredImageNodeData {
  return {
    title: data.title || '\u56fe\u7247\u8282\u70b9',
    assetId: typeof data.assetId === 'string' && data.assetId.trim().length > 0 ? data.assetId.trim() : undefined,
    imageSrc: data.imageSrc || undefined,
    naturalWidth: typeof data.naturalWidth === 'number' && data.naturalWidth > 0 ? data.naturalWidth : 1600,
    naturalHeight: typeof data.naturalHeight === 'number' && data.naturalHeight > 0 ? data.naturalHeight : 900,
    overlayStrokes: Array.isArray(data.overlayStrokes)
      ? data.overlayStrokes.map((stroke, index) => normalizeImageStroke(stroke, index))
      : [],
  }
}

function normalizeVideoNodeData(data: Partial<StoredVideoNodeData>): StoredVideoNodeData {
  return {
    title: data.title || '\u89c6\u9891\u8282\u70b9',
    assetId: typeof data.assetId === 'string' && data.assetId.trim().length > 0 ? data.assetId.trim() : undefined,
    posterSrc: data.posterSrc || undefined,
    naturalWidth: typeof data.naturalWidth === 'number' && data.naturalWidth > 0 ? data.naturalWidth : 1920,
    naturalHeight: typeof data.naturalHeight === 'number' && data.naturalHeight > 0 ? data.naturalHeight : 1080,
    duration: typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration >= 0 ? data.duration : 0,
  }
}

function normalizeBoardNodeData(data: Partial<StoredBoardNodeData>): StoredBoardNodeData {
  return {
    title: data.title || '\u767d\u677f\u8282\u70b9',
    boardId: typeof data.boardId === 'string' && data.boardId.trim().length > 0 ? data.boardId.trim() : 'character-design-map',
    canvasColor: typeof data.canvasColor === 'string' ? data.canvasColor : undefined,
  }
}

export function getDefaultFlowDocument(id: string): StoredFlowDocument {
  const existingDefault = defaultFlowDocuments[id]

  if (existingDefault) {
    return existingDefault
  }

  return {
    id,
    title: '\u65b0\u5efa\u6d41\u7a0b\u767d\u677f',
    updatedAt: new Date().toISOString(),
    canvasColor: 'mist',
    viewport: DEFAULT_VIEWPORT,
    nodes: [
      {
        id: 'seed-node',
        type: 'editableText',
        position: { x: 220, y: 180 },
        data: {
          title: '\u65b0\u5efa\u89d2\u8272\u6d41\u7a0b\u56fe',
          contentHtml: '<div>\u53cc\u51fb\u6807\u9898\u6216\u6b63\u6587\u5f00\u59cb\u7f16\u8f91</div>',
          tone: 'mist',
        },
      },
    ],
    edges: [],
  }
}

export function readFlowDocument(id: string): StoredFlowDocument {
  const rawDocument = localStorage.getItem(getStorageKey(id))

  if (!rawDocument) {
    return getDefaultFlowDocument(id)
  }

  try {
    const parsedDocument = JSON.parse(rawDocument) as Partial<StoredFlowDocument> & {
      nodes?: Array<Node<StoredNodeData | { label?: string; tone?: StoredEditableNodeData['tone'] }>>
    }

    if (!Array.isArray(parsedDocument.nodes) || !Array.isArray(parsedDocument.edges)) {
      return getDefaultFlowDocument(id)
    }

      const normalizedNodes: Array<Node<StoredNodeData>> = parsedDocument.nodes.map((node): Node<StoredNodeData> => {
        if (node.type === 'groupFrame') {
          const groupData = node.data as Partial<StoredGroupNodeData>

          return {
            ...node,
            data: {
              title: groupData.title || '\u65b0\u5efa\u5206\u7ec4',
              fill: groupData.fill,
              collapsed: groupData.collapsed ?? false,
              expandedWidth: typeof groupData.expandedWidth === 'number' ? groupData.expandedWidth : undefined,
              expandedHeight: typeof groupData.expandedHeight === 'number' ? groupData.expandedHeight : undefined,
            },
          } as Node<StoredNodeData>
        }

        if (node.type === 'imageNode') {
          return normalizeStoredImageNode(node) as Node<StoredNodeData>
        }

        if (node.type === 'videoNode') {
          return {
            ...node,
            data: normalizeVideoNodeData(node.data as Partial<StoredVideoNodeData>),
          } as Node<StoredNodeData>
        }

        if (node.type === 'boardReference') {
          return {
            ...node,
            data: normalizeBoardNodeData(node.data as Partial<StoredBoardNodeData>),
          } as Node<StoredNodeData>
        }

        return {
          ...node,
          data: normalizeEditableData(node.data as Partial<StoredEditableNodeData> & { label?: string }),
        } as Node<StoredNodeData>
      })

      return {
        id,
        title: parsedDocument.title ?? getDefaultFlowDocument(id).title,
        updatedAt: parsedDocument.updatedAt ?? new Date().toISOString(),
        canvasColor: parsedDocument.canvasColor ?? getDefaultFlowDocument(id).canvasColor,
        nodes: sanitizeStoredNodeHierarchy(normalizedNodes),
        edges: parsedDocument.edges as Edge[],
        viewport: parsedDocument.viewport ?? DEFAULT_VIEWPORT,
      }
  } catch {
    return getDefaultFlowDocument(id)
  }
}

export function parseFlowDocumentInput(id: string, input: unknown): StoredFlowDocument | null {
  if (!input || typeof input !== 'object') {
    return null
  }

  const parsedDocument = input as Partial<StoredFlowDocument> & {
    nodes?: Array<Node<StoredNodeData | { label?: string; tone?: StoredEditableNodeData['tone'] }>>
  }

  if (!Array.isArray(parsedDocument.nodes) || !Array.isArray(parsedDocument.edges)) {
    return null
  }

  const normalizedNodes: Array<Node<StoredNodeData>> = parsedDocument.nodes.map((node): Node<StoredNodeData> => {
    if (node.type === 'groupFrame') {
      const groupData = node.data as Partial<StoredGroupNodeData>

      return {
        ...node,
        data: {
          title: groupData.title || '\u65b0\u5efa\u5206\u7ec4',
          fill: groupData.fill,
          collapsed: groupData.collapsed ?? false,
          expandedWidth: typeof groupData.expandedWidth === 'number' ? groupData.expandedWidth : undefined,
          expandedHeight: typeof groupData.expandedHeight === 'number' ? groupData.expandedHeight : undefined,
        },
      } as Node<StoredNodeData>
    }

    if (node.type === 'imageNode') {
      return normalizeStoredImageNode(node) as Node<StoredNodeData>
    }

    if (node.type === 'videoNode') {
      return {
        ...node,
        data: normalizeVideoNodeData(node.data as Partial<StoredVideoNodeData>),
      } as Node<StoredNodeData>
    }

    if (node.type === 'boardReference') {
      return {
        ...node,
        data: normalizeBoardNodeData(node.data as Partial<StoredBoardNodeData>),
      } as Node<StoredNodeData>
    }

    return {
      ...node,
      data: normalizeEditableData(node.data as Partial<StoredEditableNodeData> & { label?: string }),
    } as Node<StoredNodeData>
  })

  return {
    id,
    title: parsedDocument.title ?? getDefaultFlowDocument(id).title,
    updatedAt: parsedDocument.updatedAt ?? new Date().toISOString(),
    canvasColor: parsedDocument.canvasColor ?? getDefaultFlowDocument(id).canvasColor,
    nodes: sanitizeStoredNodeHierarchy(normalizedNodes),
    edges: parsedDocument.edges as Edge[],
    viewport: parsedDocument.viewport ?? DEFAULT_VIEWPORT,
  }
}

export function writeFlowDocument(document: StoredFlowDocument) {
  localStorage.setItem(getStorageKey(document.id), JSON.stringify(document))
}

export function deleteFlowDocument(id: string) {
  localStorage.removeItem(getStorageKey(id))
  localStorage.removeItem(getMetaStorageKey(id))
}

export function setFlowPinned(id: string, pinned: boolean) {
  writeFlowMeta(id, {
    ...readFlowMeta(id),
    pinned,
  })
}

export function setFlowOrder(id: string, order: number) {
  writeFlowMeta(id, {
    ...readFlowMeta(id),
    order,
  })
}

export function setFlowOrders(ids: string[]) {
  ids.forEach((id, index) => {
    setFlowOrder(id, index)
  })
}

export function listFlowFolders(): StoredFlowFolder[] {
  normalizeFlowFolderOrders()
  return readFlowFoldersFromStorage()
}

export function createFlowFolder(name: string) {
  const folders = listFlowFolders()
  const nextFolder: StoredFlowFolder = {
    id: `folder-${Math.random().toString(36).slice(2, 10)}`,
    name: name.trim() || '\u65b0\u5efa\u6587\u4ef6\u5939 ' + (folders.length + 1),
    order: folders.length,
  }

  writeFlowFoldersToStorage([...folders, nextFolder])
  return nextFolder
}

export function renameFlowFolder(folderId: string, name: string) {
  const nextName = name.trim()

  if (!nextName) {
    return
  }

  writeFlowFoldersToStorage(
    listFlowFolders().map((folder) =>
      folder.id === folderId
        ? {
            ...folder,
            name: nextName,
          }
        : folder,
    ),
  )
}

export function deleteFlowFolder(folderId: string) {
  writeFlowFoldersToStorage(listFlowFolders().filter((folder) => folder.id !== folderId))

  getAllKnownFlowIds().forEach((flowId) => {
    const meta = readFlowMeta(flowId)

    if (meta.folderId === folderId) {
      writeFlowMeta(flowId, {
        ...meta,
        folderId: undefined,
      })
    }
  })
}

export function setFlowFolder(id: string, folderId?: string) {
  writeFlowMeta(id, {
    ...readFlowMeta(id),
    folderId,
  })
}

export function setFlowFolderOrders(ids: string[]) {
  const folderMap = new Map(listFlowFolders().map((folder) => [folder.id, folder]))

  writeFlowFoldersToStorage(
    ids
      .map((id, index) => {
        const folder = folderMap.get(id)

        if (!folder) {
          return null
        }

        return {
          ...folder,
          order: index,
        }
      })
      .filter((folder): folder is StoredFlowFolder => !!folder),
  )
}

export function listFlowDocuments(): StoredFlowSummary[] {
  normalizeFlowOrders()

  return getAllKnownFlowIds()
    .map((id) => {
      const document = readFlowDocument(id)
      const meta = readFlowMeta(id)

      return {
        id: document.id,
        title: document.title,
        updatedAt: document.updatedAt,
        pinned: !!meta.pinned,
        order: meta.order ?? Number.MAX_SAFE_INTEGER,
        folderId: meta.folderId,
        canvasColor: document.canvasColor,
        nodeCount: document.nodes.length,
        edgeCount: document.edges.length,
        previewNodes: [],
      }
    })
    .sort(compareFlowSummaryOrder)
}

export function createFlowDocument(id: string, title?: string) {
  const document = {
    ...getDefaultFlowDocument(id),
    title: title ?? getDefaultFlowDocument(id).title,
    updatedAt: new Date().toISOString(),
  }

  writeFlowDocument(document)
  writeFlowMeta(id, {
    ...readFlowMeta(id),
    order: getNextFlowOrder(),
  })
  return document
}

export function buildFlowProjectSnapshot(options?: {
  projectId?: string
  projectTitle?: string
  lastFlowId?: string
  currentDocument?: StoredFlowDocument
  folders?: StoredFlowFolder[]
  summaries?: StoredFlowSummary[]
}): StoredFlowProjectSnapshot {
  const folders = options?.folders ? [...options.folders] : listFlowFolders()
  const summaries = options?.summaries ? [...options.summaries] : listFlowDocuments()
  const boards = summaries.map((summary) => {
    const document =
      options?.currentDocument && options.currentDocument.id === summary.id
        ? options.currentDocument
        : readFlowDocument(summary.id)

    return {
      summary: {
        ...summary,
        title: document.title,
        updatedAt: document.updatedAt,
        canvasColor: document.canvasColor,
        nodeCount: document.nodes.length,
        edgeCount: document.edges.length,
      },
      document,
    }
  })

  return {
    id: options?.projectId?.trim() || 'role-flow-project',
    title: options?.projectTitle?.trim() || '白板项目',
    updatedAt: new Date().toISOString(),
    lastFlowId: options?.lastFlowId,
    folders,
    boards,
  }
}

function normalizeStoredImageNode(node: Node<StoredNodeData | { label?: string; tone?: StoredEditableNodeData['tone'] }>): Node<StoredImageNodeData> {
  const data = normalizeImageNodeData(node.data as Partial<StoredImageNodeData>)
  const fittedSize = fitStoredImageNodeSize(data.naturalWidth, data.naturalHeight)

  return {
    ...node,
    width: fittedSize.width,
    height: fittedSize.height,
    style: {
      ...node.style,
      width: fittedSize.width,
      height: fittedSize.height,
    },
    data,
  } as Node<StoredImageNodeData>
}

export function parseFlowProjectSnapshotInput(input: unknown): StoredFlowProjectSnapshot | null {
  if (!input || typeof input !== 'object') {
    return null
  }

  const parsedSnapshot = input as Partial<StoredFlowProjectSnapshot>

  if (!Array.isArray(parsedSnapshot.boards) || !Array.isArray(parsedSnapshot.folders)) {
    return null
  }

  return {
    id: typeof parsedSnapshot.id === 'string' && parsedSnapshot.id.trim().length > 0
      ? parsedSnapshot.id.trim()
      : 'role-flow-project',
    title: typeof parsedSnapshot.title === 'string' && parsedSnapshot.title.trim().length > 0
      ? parsedSnapshot.title.trim()
      : '鐧芥澘椤圭洰',
    updatedAt:
      typeof parsedSnapshot.updatedAt === 'string' && parsedSnapshot.updatedAt.trim().length > 0
        ? parsedSnapshot.updatedAt
        : new Date().toISOString(),
    lastFlowId:
      typeof parsedSnapshot.lastFlowId === 'string' && parsedSnapshot.lastFlowId.trim().length > 0
        ? parsedSnapshot.lastFlowId.trim()
        : undefined,
    folders: parsedSnapshot.folders
      .map((folder, index) => ({
        id: typeof folder?.id === 'string' && folder.id.trim().length > 0 ? folder.id.trim() : `folder-${index}`,
        name:
          typeof folder?.name === 'string' && folder.name.trim().length > 0
            ? folder.name.trim()
            : `鏂板缓鏂囦欢澶?${index + 1}`,
        order: typeof folder?.order === 'number' ? folder.order : index,
      }))
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN')),
    boards: parsedSnapshot.boards
      .filter((board): board is StoredFlowProjectBoardRecord => {
        return !!board && typeof board === 'object' && !!board.summary && !!board.document
      })
      .map((board, index) => {
        const flowId =
          typeof board.document.id === 'string' && board.document.id.trim().length > 0
            ? board.document.id.trim()
            : typeof board.summary.id === 'string' && board.summary.id.trim().length > 0
              ? board.summary.id.trim()
              : `flow-${index}`
        const document = parseFlowDocumentInput(flowId, board.document) ?? getDefaultFlowDocument(flowId)

        return {
          summary: {
            id: flowId,
            title: board.summary.title?.trim() || document.title,
            updatedAt: board.summary.updatedAt || document.updatedAt,
            pinned: !!board.summary.pinned,
            order: typeof board.summary.order === 'number' ? board.summary.order : index,
            folderId:
              typeof board.summary.folderId === 'string' && board.summary.folderId.trim().length > 0
                ? board.summary.folderId.trim()
                : undefined,
            canvasColor: board.summary.canvasColor ?? document.canvasColor,
            nodeCount:
              typeof board.summary.nodeCount === 'number' ? board.summary.nodeCount : document.nodes.length,
            edgeCount:
              typeof board.summary.edgeCount === 'number' ? board.summary.edgeCount : document.edges.length,
            previewNodes: Array.isArray(board.summary.previewNodes) ? board.summary.previewNodes : [],
          },
          document,
        }
      })
      .filter((board) => !reservedFlowDocumentIds.has(board.document.id))
      .sort((left, right) => compareFlowSummaryOrder(left.summary, right.summary)),
  }
}

function buildCompactCurrentProjectSnapshot(snapshot: StoredFlowProjectSnapshot): StoredFlowProjectSnapshot {
  return {
    ...snapshot,
    boards: snapshot.boards.map((board) => ({
      summary: {
        ...board.summary,
      },
      document: {
        id: board.summary.id,
        title: board.summary.title,
        updatedAt: board.summary.updatedAt || snapshot.updatedAt,
        canvasColor: board.summary.canvasColor ?? board.document.canvasColor ?? 'mist',
        nodes: [],
        edges: [],
        viewport: DEFAULT_VIEWPORT,
      },
    })),
  }
}

export function readCurrentFlowProjectSnapshot(): StoredFlowProjectSnapshot | null {
  const rawSnapshot = localStorage.getItem(currentProjectSnapshotStorageKey)

  if (!rawSnapshot) {
    return null
  }

  try {
    return parseFlowProjectSnapshotInput(JSON.parse(rawSnapshot))
    /*

    return {
      id: typeof parsedSnapshot.id === 'string' && parsedSnapshot.id.trim().length > 0
        ? parsedSnapshot.id.trim()
        : 'role-flow-project',
      title: typeof parsedSnapshot.title === 'string' && parsedSnapshot.title.trim().length > 0
        ? parsedSnapshot.title.trim()
        : '白板项目',
      updatedAt:
        typeof parsedSnapshot.updatedAt === 'string' && parsedSnapshot.updatedAt.trim().length > 0
          ? parsedSnapshot.updatedAt
          : new Date().toISOString(),
      lastFlowId:
        typeof parsedSnapshot.lastFlowId === 'string' && parsedSnapshot.lastFlowId.trim().length > 0
          ? parsedSnapshot.lastFlowId.trim()
          : undefined,
      folders: parsedSnapshot.folders
        .map((folder, index) => ({
          id: typeof folder?.id === 'string' && folder.id.trim().length > 0 ? folder.id.trim() : `folder-${index}`,
          name:
            typeof folder?.name === 'string' && folder.name.trim().length > 0
              ? folder.name.trim()
              : `新建文件夹 ${index + 1}`,
          order: typeof folder?.order === 'number' ? folder.order : index,
        }))
        .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN')),
      boards: parsedSnapshot.boards
        .filter((board): board is StoredFlowProjectBoardRecord => {
          return !!board && typeof board === 'object' && !!board.summary && !!board.document
        })
        .map((board, index) => {
          const flowId =
            typeof board.document.id === 'string' && board.document.id.trim().length > 0
              ? board.document.id.trim()
              : typeof board.summary.id === 'string' && board.summary.id.trim().length > 0
                ? board.summary.id.trim()
                : `flow-${index}`
          const document = parseFlowDocumentInput(flowId, board.document) ?? getDefaultFlowDocument(flowId)

          return {
            summary: {
              id: flowId,
              title: board.summary.title?.trim() || document.title,
              updatedAt: board.summary.updatedAt || document.updatedAt,
              pinned: !!board.summary.pinned,
              order: typeof board.summary.order === 'number' ? board.summary.order : index,
              folderId:
                typeof board.summary.folderId === 'string' && board.summary.folderId.trim().length > 0
                  ? board.summary.folderId.trim()
                  : undefined,
              canvasColor: board.summary.canvasColor ?? document.canvasColor,
              nodeCount:
                typeof board.summary.nodeCount === 'number' ? board.summary.nodeCount : document.nodes.length,
              edgeCount:
                typeof board.summary.edgeCount === 'number' ? board.summary.edgeCount : document.edges.length,
              previewNodes: Array.isArray(board.summary.previewNodes) ? board.summary.previewNodes : [],
            },
            document,
          }
        })
        .sort((left, right) => compareFlowSummaryOrder(left.summary, right.summary)),
    }
    */
  } catch {
    return null
  }
}

export function writeCurrentFlowProjectSnapshot(snapshot: StoredFlowProjectSnapshot) {
  try {
    localStorage.setItem(currentProjectSnapshotStorageKey, JSON.stringify(snapshot))
    return
  } catch (error) {
    const isQuotaExceeded =
      error instanceof DOMException &&
      (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')

    if (!isQuotaExceeded) {
      return
    }
  }

  try {
    const compactSnapshot = buildCompactCurrentProjectSnapshot(snapshot)
    localStorage.removeItem(currentProjectSnapshotStorageKey)
    localStorage.setItem(currentProjectSnapshotStorageKey, JSON.stringify(compactSnapshot))
  } catch {
    localStorage.removeItem(currentProjectSnapshotStorageKey)
  }
}

export function replaceFlowProjectSnapshot(snapshot: StoredFlowProjectSnapshot) {
  const nextBoardIds = new Set(snapshot.boards.map((board) => board.document.id))

  getAllKnownFlowIds().forEach((flowId) => {
    if (!nextBoardIds.has(flowId)) {
      deleteFlowDocument(flowId)
    }
  })

  writeFlowFoldersToStorage(
    [...snapshot.folders]
      .map((folder, index) => ({
        id: folder.id,
        name: folder.name.trim() || `新建文件夹 ${index + 1}`,
        order: typeof folder.order === 'number' ? folder.order : index,
      }))
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN')),
  )

  snapshot.boards.forEach((board, index) => {
    writeFlowDocument({
      ...board.document,
      updatedAt: board.document.updatedAt || snapshot.updatedAt || new Date().toISOString(),
    })

    writeFlowMeta(board.document.id, {
      pinned: !!board.summary.pinned,
      order: typeof board.summary.order === 'number' ? board.summary.order : index,
      folderId: board.summary.folderId,
    })
  })

  normalizeFlowOrders()
  normalizeFlowFolderOrders()
  writeCurrentFlowProjectSnapshot(
    buildFlowProjectSnapshot({
      projectId: snapshot.id,
      projectTitle: snapshot.title,
      lastFlowId: snapshot.lastFlowId,
      folders: snapshot.folders,
      summaries: snapshot.boards.map((board) => ({
        ...board.summary,
        title: board.document.title,
        updatedAt: board.document.updatedAt || snapshot.updatedAt || new Date().toISOString(),
        canvasColor: board.document.canvasColor,
        nodeCount: board.document.nodes.length,
        edgeCount: board.document.edges.length,
      })),
    }),
  )
}
