import { toPng } from 'html-to-image'
import { nanoid } from 'nanoid'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ReactFlow, {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  reconnectEdge,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlowProvider,
  SelectionMode,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type OnConnectStartParams,
  type OnSelectionChangeParams,
  type Viewport,
  type XYPosition,
  useReactFlow,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { EditableTextNode, type EditableTextNodeData, type NodeTone } from '../components/EditableTextNode'
import { GroupFrameNode, type GroupFrameNodeData } from '../components/GroupFrameNode'
import { ImageNode, type ImageNodeData, type ImageToolMode } from '../components/ImageNode'
import { BoardReferenceNode, type BoardReferenceNodeData } from '../components/BoardReferenceNode'
import {
  BoardViewerOverlay,
  ImageViewerOverlay,
  type ImageViewerState,
  type VideoViewerState,
  VideoViewerOverlay,
  type BoardViewerState,
} from '../components/MediaViewerOverlays'
import { VideoNode, type VideoNodeData } from '../components/VideoNode'
import {
  createImageAssetFromDataUrl,
  createImageAssetFromFile,
  exportImageAssetBundle,
  getImageAssets,
  importImageAssetBundle,
  type ImageAssetVariant,
  type StoredImageAssetRecord,
} from '../lib/imageAssetStorage'
import {
  createVideoAssetFromFile,
  exportVideoAssetBundle,
  getVideoAssets,
  importVideoAssetBundle,
  type PortableVideoAssetRecord,
  type StoredVideoAssetRecord,
} from '../lib/videoAssetStorage'
import {
  completeAnytypeAuth,
  getAnytypeBridgeBaseUrl,
  getAnytypeStatus,
  listAnytypeSpaces,
  startAnytypeAuth,
  syncFlowToAnytype,
  type AnytypeBridgeStatus,
  type AnytypeSpace,
} from '../lib/anytypeBridgeClient'
import {
  readAnytypeFlowBinding,
  writeAnytypeFlowBinding,
  type AnytypeFlowBinding,
} from '../lib/anytypeSyncStorage'
import {
  createFlowDocument,
  createFlowFolder,
  deleteFlowDocument,
  deleteFlowFolder,
  listFlowDocuments,
  listFlowFolders,
  parseFlowDocumentInput,
  readFlowDocument,
  renameFlowFolder,
  setFlowFolder,
  setFlowOrders,
  setFlowPinned,
  writeFlowDocument,
  type StoredFlowDocument,
  type StoredFlowFolder,
  type StoredEditableNodeData,
  type StoredFlowSummary,
  type StoredBoardNodeData,
  type StoredImageNodeData,
  type StoredImageOverlayStroke,
  type StoredGroupNodeData,
  type StoredNodeData,
  type StoredVideoNodeData,
} from '../lib/flowStorage'
import {
  deleteWorkspaceDirectoryHandle,
  deleteLocalFlowFileHandle,
  getLocalFlowFileHandle,
  getWorkspaceDirectoryHandle,
  setLocalFlowFileHandle,
  setWorkspaceDirectoryHandle,
} from '../lib/localFileHandleStorage'

const defaultQueryId = 'character-design-map'
const maxHistorySteps = 50
const defaultNodeWidth = 280
const defaultNodeHeight = 150
const defaultImageNodeWidth = 320
const defaultImageNodeHeight = 220
const defaultVideoNodeWidth = 360
const defaultVideoNodeHeight = 236
const defaultGroupWidth = 360
const defaultGroupHeight = 260
const collapsedGroupMinWidth = 320
const collapsedGroupMaxWidth = 420
const collapsedGroupMinHeight = 112
const collapsedGroupMaxHeight = 148
const expandedGroupCollapseAnchorOffsetX = 158
const collapsedGroupCollapseAnchorOffsetX = 108
const expandedGroupCollapseAnchorCenterY = 36
const autosaveDelayMs = 10 * 60 * 1000
const groupFrameZIndex = 1
const groupedEdgeZIndex = 1200
const groupedChildZIndex = 2000
const nodeCreationGap = 88
const nodeConnectionSnapPadding = 72
const groupPaddingX = 28
const groupPaddingTop = 108
const groupPaddingBottom = 28
const videoPreviewConcurrencyLimit = 2
const boardDragMimeType = 'application/x-role-flow-board'

function getGroupCollapseAnchorXRatio(width: number, collapsed: boolean) {
  const offset = collapsed ? collapsedGroupCollapseAnchorOffsetX : expandedGroupCollapseAnchorOffsetX
  return Math.min(1, Math.max(0, 0.5 + offset / Math.max(width, 1)))
}

function getGroupCollapseAnchorYRatio(height: number, collapsed: boolean) {
  if (collapsed) {
    return 0.5
  }

  return Math.min(1, Math.max(0, expandedGroupCollapseAnchorCenterY / Math.max(height, 1)))
}

const nodeTypes = {
  editableText: EditableTextNode,
  imageNode: ImageNode,
  videoNode: VideoNode,
  boardReference: BoardReferenceNode,
  groupFrame: GroupFrameNode,
}

const defaultEdgeOptions = {
  markerEnd: {
    type: MarkerType.ArrowClosed,
    color: '#434a54',
    width: 22,
    height: 22,
    strokeWidth: 1.8,
  },
  style: {
    stroke: '#434a54',
    strokeWidth: 2.4,
  },
  type: 'default' as const,
}

const proOptions = { hideAttribution: true }

const toneOptions: Array<{ tone: NodeTone; label: string; preview: string }> = [
  { tone: 'mist', label: '雾灰', preview: 'linear-gradient(180deg, rgba(255, 255, 255, 0.97), rgba(243, 244, 246, 0.95))' },
  { tone: 'stone', label: '岩灰', preview: 'linear-gradient(180deg, rgba(247, 246, 243, 0.97), rgba(232, 228, 222, 0.95))' },
  { tone: 'slate', label: '深灰', preview: 'linear-gradient(180deg, rgba(231, 235, 239, 0.97), rgba(213, 219, 225, 0.95))' },
  { tone: 'smoke', label: '银灰', preview: 'linear-gradient(180deg, rgba(244, 246, 248, 0.97), rgba(223, 227, 231, 0.95))' },
  { tone: 'sage', label: '鼠尾草', preview: 'linear-gradient(180deg, rgba(238, 243, 236, 0.97), rgba(218, 228, 217, 0.95))' },
  { tone: 'frost', label: '霜蓝', preview: 'linear-gradient(180deg, rgba(238, 243, 249, 0.97), rgba(216, 225, 236, 0.95))' },
  { tone: 'blush', label: '雾粉', preview: 'linear-gradient(180deg, rgba(248, 241, 242, 0.97), rgba(234, 221, 224, 0.95))' },
  { tone: 'dusk', label: '暮蓝', preview: 'linear-gradient(180deg, rgba(235, 238, 244, 0.97), rgba(214, 219, 230, 0.95))' },
]

const canvasColorOptions = [
  {
    id: 'mist',
    label: '雾白',
    background:
      'radial-gradient(circle at top left, rgba(255, 255, 255, 0.88), transparent 36%), linear-gradient(180deg, rgba(249, 250, 251, 0.9), rgba(231, 233, 236, 0.95))',
    dotColor: '#b7bcc4',
    exportColor: '#d9dcdf',
  },
  {
    id: 'sand',
    label: '砂灰',
    background:
      'radial-gradient(circle at top left, rgba(255, 252, 247, 0.84), transparent 34%), linear-gradient(180deg, rgba(245, 240, 233, 0.92), rgba(227, 220, 210, 0.96))',
    dotColor: '#b8b0a6',
    exportColor: '#d9d1c7',
  },
  {
    id: 'sage',
    label: '鼠尾草',
    background:
      'radial-gradient(circle at top left, rgba(248, 251, 247, 0.84), transparent 34%), linear-gradient(180deg, rgba(234, 240, 234, 0.92), rgba(214, 223, 215, 0.96))',
    dotColor: '#aab5aa',
    exportColor: '#cfd8d0',
  },
  {
    id: 'frost',
    label: '霜蓝',
    background:
      'radial-gradient(circle at top left, rgba(248, 250, 252, 0.84), transparent 34%), linear-gradient(180deg, rgba(234, 239, 245, 0.92), rgba(214, 221, 230, 0.96))',
    dotColor: '#a8b3c1',
    exportColor: '#cfd7e0',
  },
  {
    id: 'blush',
    label: '雾粉',
    background:
      'radial-gradient(circle at top left, rgba(252, 247, 248, 0.84), transparent 34%), linear-gradient(180deg, rgba(245, 234, 237, 0.92), rgba(231, 215, 220, 0.96))',
    dotColor: '#bca8b0',
    exportColor: '#deccd1',
  },
  {
    id: 'dusk',
    label: '暮蓝',
    background:
      'radial-gradient(circle at top left, rgba(246, 248, 251, 0.84), transparent 34%), linear-gradient(180deg, rgba(227, 232, 239, 0.92), rgba(204, 212, 224, 0.96))',
    dotColor: '#9ba8bb',
    exportColor: '#c8d0dc',
  },
  {
    id: 'moss',
    label: '青苔',
    background:
      'radial-gradient(circle at top left, rgba(247, 250, 245, 0.84), transparent 34%), linear-gradient(180deg, rgba(229, 236, 226, 0.92), rgba(208, 219, 205, 0.96))',
    dotColor: '#9fae9f',
    exportColor: '#c8d3c7',
  },
  {
    id: 'pearl',
    label: '珠灰',
    background:
      'radial-gradient(circle at top left, rgba(251, 251, 250, 0.84), transparent 34%), linear-gradient(180deg, rgba(239, 239, 236, 0.92), rgba(223, 223, 218, 0.96))',
    dotColor: '#b1b1ab',
    exportColor: '#d8d8d2',
  },
] as const

type CanvasColorId = (typeof canvasColorOptions)[number]['id']

type FlowSnapshot = {
  title: string
  canvasColor: CanvasColorId
  nodes: Array<Node<StoredNodeData>>
  edges: Edge[]
  viewport: Viewport
}

type FlowNodeData = EditableTextNodeData | ImageNodeData | VideoNodeData | BoardReferenceNodeData | GroupFrameNodeData

type ClipboardImagePayload = {
  assetId?: string
  imageSrc?: string
  naturalWidth: number
  naturalHeight: number
  title: string
}

type ClipboardVideoPayload = {
  assetId: string
  posterSrc: string
  naturalWidth: number
  naturalHeight: number
  duration: number
  title: string
}

type PortableFlowFile = {
  format: 'role-flow-file-v2'
  document: StoredFlowDocument
  assets?: StoredImageAssetRecord[]
  videoAssets?: PortableVideoAssetRecord[]
}

type EdgeToolbarState = {
  edgeId: string
  left: number
  top: number
} | null

function getDocumentSignature(document: Pick<StoredFlowDocument, 'title' | 'canvasColor' | 'nodes' | 'edges' | 'viewport'>) {
  return JSON.stringify({
    title: document.title,
    canvasColor: document.canvasColor,
    nodes: document.nodes,
    edges: document.edges,
    viewport: document.viewport,
  })
}

function downloadFile(url: string, filename: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
}

function isLikelyVideoFilename(name: string) {
  return /\.(mp4|mov|webm|mkv|avi|m4v|wmv|mpeg|mpg)$/i.test(name)
}

function inferVideoMimeType(name: string) {
  const extension = name.split('.').pop()?.toLowerCase()

  switch (extension) {
    case 'mp4':
    case 'm4v':
      return 'video/mp4'
    case 'mov':
      return 'video/quicktime'
    case 'webm':
      return 'video/webm'
    case 'mkv':
      return 'video/x-matroska'
    case 'avi':
      return 'video/x-msvideo'
    case 'wmv':
      return 'video/x-ms-wmv'
    case 'mpeg':
    case 'mpg':
      return 'video/mpeg'
    default:
      return ''
  }
}

function isVideoFileLike(file: File | null | undefined) {
  if (!file) {
    return false
  }

  return file.type.startsWith('video/') || isLikelyVideoFilename(file.name)
}

function getDroppedFiles(items: DataTransferItemList, files: FileList) {
  const directFiles = Array.from(files)

  if (directFiles.length > 0) {
    return directFiles
  }

  return Array.from(items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => file instanceof File)
}

function getVideoDragPayload(items: DataTransferItemList, files: FileList) {
  const directFiles = getDroppedFiles(items, files).filter((file) => isVideoFileLike(file))

  if (directFiles.length > 0) {
    return directFiles
  }

  return []
}

function pickImportableVideoFiles(files: File[]) {
  const seen = new Set<string>()

  return files.filter((file) => {
    if (!isVideoFileLike(file)) {
      return false
    }

    const signature = `${file.name}:${file.size}:${file.lastModified}`

    if (seen.has(signature)) {
      return false
    }

    seen.add(signature)
    return true
  })
}

const videoFileAccept = '.mp4,.mov,.webm,.mkv,.avi,.m4v,.wmv,.mpeg,.mpg,video/*'

function downloadJson(document: StoredFlowDocument) {
  const blob = new Blob([JSON.stringify(document, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)

  downloadFile(url, `${document.id}.json`)
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function sanitizeFilename(value: string) {
  const invalidCharacters = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*'])

  return Array.from(value)
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0

      if (invalidCharacters.has(character) || codePoint <= 31) {
        return '-'
      }

      return character
    })
    .join('')
    .trim() || 'flow-board'
}

function buildLinkedFileLabel(fileName: string, directoryName?: string) {
  if (!fileName) {
    return ''
  }

  return directoryName ? `${directoryName}\\${fileName}` : fileName
}

type FilePickerWindow = Window & {
  showSaveFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandle[]>
  showDirectoryPicker?: (options?: Record<string, unknown>) => Promise<FileSystemDirectoryHandle>
}

type LocalFileActionHandle = {
  open: () => void | Promise<void>
  importVideo: () => void | Promise<void>
  save: () => void | Promise<void>
  saveAs: () => void | Promise<void>
  chooseDirectory: () => void | Promise<void>
}

type LinkedFileSource = 'linked' | 'workspace' | 'picker' | null

type RecentLocalFileEntry = {
  flowId: string
  fileName: string
  updatedAt: string
}

const recentLocalFilesStorageKey = 'role-flow:recent-local-files'
const mediaNodeHeaderHeight = 42

function isTypingTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

function readRecentLocalFiles() {
  if (typeof window === 'undefined') {
    return [] as RecentLocalFileEntry[]
  }

  try {
    const parsed = JSON.parse(window.localStorage.getItem(recentLocalFilesStorageKey) ?? '[]')

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.filter(
      (entry): entry is RecentLocalFileEntry =>
        !!entry &&
        typeof entry === 'object' &&
        typeof (entry as RecentLocalFileEntry).flowId === 'string' &&
        typeof (entry as RecentLocalFileEntry).fileName === 'string' &&
        typeof (entry as RecentLocalFileEntry).updatedAt === 'string',
    )
  } catch {
    return []
  }
}

function writeRecentLocalFiles(entries: RecentLocalFileEntry[]) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(recentLocalFilesStorageKey, JSON.stringify(entries.slice(0, 8)))
}

function upsertRecentLocalFile(entry: RecentLocalFileEntry) {
  const deduped = readRecentLocalFiles().filter((item) => item.flowId !== entry.flowId && item.fileName !== entry.fileName)
  writeRecentLocalFiles([entry, ...deduped])
  return [entry, ...deduped].slice(0, 8)
}

function fitImageNodeSize(naturalWidth: number, naturalHeight: number) {
  if (!naturalWidth || !naturalHeight) {
    return { width: defaultImageNodeWidth, height: defaultImageNodeHeight }
  }

  const aspectRatio = naturalWidth / naturalHeight
  let width = Math.min(Math.max(naturalWidth, 220), 420)
  let height = width / aspectRatio

  if (height > 320) {
    height = 320
    width = height * aspectRatio
  }

  if (height < 160) {
    height = 160
    width = height * aspectRatio
  }

  if (width > 420) {
    width = 420
    height = width / aspectRatio
  }

  if (width < 220) {
    width = 220
    height = width / aspectRatio
  }

  return {
    width: Math.round(width),
    height: Math.round(height + mediaNodeHeaderHeight),
  }
}

function fitVideoNodeSize(naturalWidth: number, naturalHeight: number) {
  if (!naturalWidth || !naturalHeight) {
    return { width: defaultVideoNodeWidth, height: defaultVideoNodeHeight }
  }

  const aspectRatio = naturalWidth / naturalHeight
  let width = Math.min(Math.max(naturalWidth * 0.28, 260), 460)
  let height = width / aspectRatio

  if (height > 300) {
    height = 300
    width = height * aspectRatio
  }

  if (height < 180) {
    height = 180
    width = height * aspectRatio
  }

  if (width > 520) {
    width = 520
    height = width / aspectRatio
  }

  if (width < 260) {
    width = 260
    height = width / aspectRatio
  }

  return {
    width: Math.round(width),
    height: Math.round(height + mediaNodeHeaderHeight),
  }
}

function chooseImageVariant(
  nodeWidth: number,
  nodeHeight: number,
  viewportZoom: number,
  options?: { interactive?: boolean; viewer?: boolean },
): ImageAssetVariant {
  if (options?.viewer) {
    return 'full'
  }

  if (options?.interactive) {
    return 'thumb'
  }

  const longestVisibleEdge = Math.max(nodeWidth * viewportZoom, nodeHeight * viewportZoom)

  if (longestVisibleEdge >= 360) {
    return 'full'
  }

  if (longestVisibleEdge >= 120) {
    return 'medium'
  }

  return 'thumb'
}

function collectDocumentImageAssetIds(document: Pick<StoredFlowDocument, 'nodes'>) {
  return document.nodes
    .filter((node) => node.type === 'imageNode')
    .map((node) => (node.data as StoredImageNodeData).assetId)
    .filter((assetId): assetId is string => typeof assetId === 'string' && assetId.trim().length > 0)
}

function collectDocumentVideoAssetIds(document: Pick<StoredFlowDocument, 'nodes'>) {
  return document.nodes
    .filter((node) => node.type === 'videoNode')
    .map((node) => (node.data as StoredVideoNodeData).assetId)
    .filter((assetId): assetId is string => typeof assetId === 'string' && assetId.trim().length > 0)
}

async function createClipboardImageAsset(item: DataTransferItem, index: number): Promise<ClipboardImagePayload | null> {
  const file = item.getAsFile()

  if (!file) {
    return null
  }

  const asset = await createImageAssetFromFile(file)
  const extension = item.type.split('/')[1] || 'image'

  return {
    assetId: asset.id,
    naturalWidth: asset.naturalWidth,
    naturalHeight: asset.naturalHeight,
    title: `图片 ${index + 1}.${extension}`,
  }
}

async function createDroppedVideoAsset(file: File, index: number): Promise<ClipboardVideoPayload> {
  const normalizedFile =
    file.type.trim().length > 0
      ? file
      : new File([file], file.name, { type: inferVideoMimeType(file.name) || 'video/mp4' })
  const asset = await createVideoAssetFromFile(normalizedFile)
  const extension = file.name.split('.').pop() || 'video'

  return {
    assetId: asset.id,
    posterSrc: asset.posterSrc,
    naturalWidth: asset.naturalWidth,
    naturalHeight: asset.naturalHeight,
    duration: asset.duration,
    title: file.name || `视频 ${index + 1}.${extension}`,
  }
}

function createStoredImageNodeData(
  assetId: string,
  naturalWidth: number,
  naturalHeight: number,
  title = '图片节点',
): StoredImageNodeData {
  return {
    title,
    assetId,
    naturalWidth,
    naturalHeight,
    overlayStrokes: [],
  }
}

function createStoredVideoNodeData(
  assetId: string,
  posterSrc: string,
  naturalWidth: number,
  naturalHeight: number,
  duration: number,
  title = '视频节点',
): StoredVideoNodeData {
  return {
    title,
    assetId,
    posterSrc,
    naturalWidth,
    naturalHeight,
    duration,
  }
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

function readImageNaturalSize(imageSrc: string) {
  return new Promise<{ naturalWidth: number; naturalHeight: number }>((resolve, reject) => {
    const image = new Image()

    image.onload = () => {
      resolve({
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
      })
    }

    image.onerror = () => {
      reject(new Error('图片加载失败'))
    }

    image.src = imageSrc
  })
}

async function parseClipboardImage(item: DataTransferItem, index: number): Promise<ClipboardImagePayload | null> {
  const file = item.getAsFile()

  if (!file) {
    return null
  }

  const imageSrc = await readFileAsDataUrl(file)
  const { naturalWidth, naturalHeight } = await readImageNaturalSize(imageSrc)
  const extension = item.type.split('/')[1] || 'image'

  return {
    imageSrc,
    naturalWidth,
    naturalHeight,
    title: `图片 ${index + 1}.${extension}`,
  }
}

function createNodeData(title = '新节点', contentHtml = '<div>输入新的角色设计步骤</div>', tone: NodeTone = 'mist'): StoredNodeData {
  return {
    title,
    contentHtml,
    tone,
  }
}

function createImageNodeData(
  imageSrc: string,
  naturalWidth: number,
  naturalHeight: number,
  title = '图片节点',
): StoredImageNodeData {
  return {
    title,
    imageSrc,
    naturalWidth,
    naturalHeight,
    overlayStrokes: [],
  }
}

function createStoredBoardNodeData(boardId: string, title: string, canvasColor?: string): StoredBoardNodeData {
  return {
    boardId,
    title,
    canvasColor,
  }
}

function createGroupData(title = '新建分组'): StoredGroupNodeData {
  return {
    title,
    fill: '#dfe5ea',
    collapsed: false,
    expandedWidth: defaultGroupWidth,
    expandedHeight: defaultGroupHeight,
  }
}

void [parseClipboardImage, createImageNodeData]

function isGroupNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'groupFrame'
}

function isEditableNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return !!node && node.type !== 'groupFrame'
}

function isImageNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'imageNode'
}

function isVideoNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'videoNode'
}

function isBoardNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'boardReference'
}

function isTextNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'editableText'
}

function isCollapsedGroupNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  if (!node || !isGroupNode(node)) {
    return false
  }

  return !!(node.data as StoredGroupNodeData | GroupFrameNodeData).collapsed
}

function getEventClientPosition(event: MouseEvent | TouchEvent) {
  if ('changedTouches' in event && event.changedTouches.length > 0) {
    return {
      x: event.changedTouches[0].clientX,
      y: event.changedTouches[0].clientY,
    }
  }

  if ('clientX' in event) {
    return {
      x: event.clientX,
      y: event.clientY,
    }
  }

  return null
}

function getOppositeTargetHandle(handleId?: string | null) {
  switch (handleId) {
    case 'top-source':
      return 'bottom-target'
    case 'bottom-source':
      return 'top-target'
    case 'left-source':
      return 'right-target'
    default:
      return 'left-target'
  }
}

function getTargetHandleFromHandleId(handleId?: string | null) {
  if (!handleId) {
    return undefined
  }

  if (handleId.endsWith('-target')) {
    return handleId
  }

  if (handleId.endsWith('-source')) {
    return handleId.replace('-source', '-target')
  }

  return undefined
}

function getNodeSize(node?: Node<StoredNodeData> | Node<FlowNodeData>) {
  if (node?.type === 'groupFrame') {
    const groupData = node.data as StoredGroupNodeData | GroupFrameNodeData | undefined
    const collapsed = !!groupData?.collapsed
    const expandedWidth = typeof groupData?.expandedWidth === 'number' ? groupData.expandedWidth : defaultGroupWidth
    const expandedHeight = typeof groupData?.expandedHeight === 'number' ? groupData.expandedHeight : defaultGroupHeight
    const fallbackCollapsedWidth = Math.max(
      collapsedGroupMinWidth,
      Math.min(collapsedGroupMaxWidth, Math.round(expandedWidth * 0.44)),
    )
    const fallbackCollapsedHeight = Math.max(
      collapsedGroupMinHeight,
      Math.min(collapsedGroupMaxHeight, Math.round(expandedHeight * 0.28)),
    )
    const styleWidth = typeof node.style?.width === 'number' ? node.style.width : defaultGroupWidth
    const styleHeight = typeof node.style?.height === 'number' ? node.style.height : defaultGroupHeight

    return {
      width: node.width ?? (collapsed ? fallbackCollapsedWidth : styleWidth),
      height: node.height ?? (collapsed ? fallbackCollapsedHeight : styleHeight),
    }
  }

  if (node?.type === 'imageNode') {
    const fittedSize = fitImageNodeSize(
      (node.data as StoredImageNodeData | ImageNodeData | undefined)?.naturalWidth ?? defaultImageNodeWidth,
      (node.data as StoredImageNodeData | ImageNodeData | undefined)?.naturalHeight ?? defaultImageNodeHeight,
    )

    return {
      width: fittedSize.width,
      height: fittedSize.height,
    }
  }

  if (node?.type === 'videoNode') {
    const fittedSize = fitVideoNodeSize(
      (node.data as StoredVideoNodeData | VideoNodeData | undefined)?.naturalWidth ?? defaultVideoNodeWidth,
      (node.data as StoredVideoNodeData | VideoNodeData | undefined)?.naturalHeight ?? defaultVideoNodeHeight,
    )

    return {
      width: fittedSize.width,
      height: fittedSize.height,
    }
  }

  if (node?.type === 'boardReference') {
    return {
      width: node.width ?? (typeof node.style?.width === 'number' ? node.style.width : 264),
      height: node.height ?? (typeof node.style?.height === 'number' ? node.style.height : 186),
    }
  }

  return {
    width: node?.width ?? (typeof node?.style?.width === 'number' ? node.style.width : defaultNodeWidth),
    height: node?.height ?? (typeof node?.style?.height === 'number' ? node.style.height : defaultNodeHeight),
  }
}

function getNodeAbsolutePosition(
  node: Node<StoredNodeData> | Node<FlowNodeData>,
  nodeMap: Map<string, Node<StoredNodeData> | Node<FlowNodeData>>,
): XYPosition {
  if (node.positionAbsolute) {
    return node.positionAbsolute
  }

  let x = node.position.x
  let y = node.position.y
  let parentId = node.parentNode

  while (parentId) {
    const parentNode = nodeMap.get(parentId)

    if (!parentNode) {
      break
    }

    x += parentNode.position.x
    y += parentNode.position.y
    parentId = parentNode.parentNode
  }

  return { x, y }
}

function getClosestTargetHandleForPoint(
  point: XYPosition,
  node: Node<StoredNodeData> | Node<FlowNodeData>,
) {
  const { width, height } = getNodeSize(node)
  const left = node.position.x
  const right = node.position.x + width
  const top = node.position.y
  const bottom = node.position.y + height
  const distances = [
    { handleId: 'left-target', distance: Math.abs(point.x - left) },
    { handleId: 'right-target', distance: Math.abs(point.x - right) },
    { handleId: 'top-target', distance: Math.abs(point.y - top) },
    { handleId: 'bottom-target', distance: Math.abs(point.y - bottom) },
  ]

  return distances.sort((a, b) => a.distance - b.distance)[0]?.handleId
}

function getNearbyConnectionTarget({
  point,
  nodes,
  sourceNodeId,
}: {
  point: XYPosition
  nodes: Array<Node<StoredNodeData> | Node<FlowNodeData>>
  sourceNodeId: string
}) {
  let bestMatch:
    | {
        nodeId: string
        targetHandle: string | undefined
        distance: number
      }
    | null = null

  for (const node of nodes) {
    if (node.id === sourceNodeId) {
      continue
    }

    const { width, height } = getNodeSize(node)
    const left = node.position.x
    const right = node.position.x + width
    const top = node.position.y
    const bottom = node.position.y + height
    const expandedLeft = left - nodeConnectionSnapPadding
    const expandedRight = right + nodeConnectionSnapPadding
    const expandedTop = top - nodeConnectionSnapPadding
    const expandedBottom = bottom + nodeConnectionSnapPadding

    if (
      point.x < expandedLeft ||
      point.x > expandedRight ||
      point.y < expandedTop ||
      point.y > expandedBottom
    ) {
      continue
    }

    const deltaX =
      point.x < left ? left - point.x : point.x > right ? point.x - right : 0
    const deltaY =
      point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0
    const distance = Math.hypot(deltaX, deltaY)

    if (!bestMatch || distance < bestMatch.distance) {
      bestMatch = {
        nodeId: node.id,
        targetHandle: getClosestTargetHandleForPoint(point, node),
        distance,
      }
    }
  }

  return bestMatch
}

function getAbsoluteNodePosition(node: Node<StoredNodeData> | Node<FlowNodeData>, nodeMap: Map<string, Node<StoredNodeData> | Node<FlowNodeData>>) {
  let x = node.position.x
  let y = node.position.y
  let currentParentId = node.parentNode

  while (currentParentId) {
    const parentNode = nodeMap.get(currentParentId)

    if (!parentNode) {
      break
    }

    x += parentNode.position.x
    y += parentNode.position.y
    currentParentId = parentNode.parentNode
  }

  return { x, y }
}

function collectDescendantNodeIds(nodeIds: string[], allNodes: Array<Node<FlowNodeData>>) {
  const idSet = new Set(nodeIds)
  let changed = true

  while (changed) {
    changed = false

    for (const node of allNodes) {
      if (node.parentNode && idSet.has(node.parentNode) && !idSet.has(node.id)) {
        idSet.add(node.id)
        changed = true
      }
    }
  }

  return idSet
}

function getCollapsedDescendantNodeIds(allNodes: Array<Node<FlowNodeData>>) {
  const nodeMap = new Map(allNodes.map((node) => [node.id, node]))
  const hiddenNodeIds = new Set<string>()

  for (const node of allNodes) {
    let currentParentId = node.parentNode

    while (currentParentId) {
      const parentNode = nodeMap.get(currentParentId)

      if (!parentNode) {
        break
      }

      if (isCollapsedGroupNode(parentNode)) {
        hiddenNodeIds.add(node.id)
        break
      }

      currentParentId = parentNode.parentNode
    }
  }

  return hiddenNodeIds
}

function getNewNodePositionFromConnection({
  handleId,
  sourceNode,
  pointerPosition,
}: {
  handleId?: string | null
  sourceNode?: Node<StoredNodeData> | Node<FlowNodeData>
  pointerPosition?: XYPosition | null
}) {
  const sourcePosition = sourceNode?.position ?? { x: 200, y: 180 }
  const sourceSize = getNodeSize(sourceNode)
  const nextNodeSize = isImageNode(sourceNode)
    ? { width: defaultNodeWidth, height: defaultNodeHeight }
    : sourceSize
  const fallbackPointer: XYPosition = (() => {
    switch (handleId) {
      case 'left-source':
        return {
          x: sourcePosition.x - nodeCreationGap,
          y: sourcePosition.y + sourceSize.height / 2,
        }
      case 'top-source':
        return {
          x: sourcePosition.x + sourceSize.width / 2,
          y: sourcePosition.y - nodeCreationGap,
        }
      case 'bottom-source':
        return {
          x: sourcePosition.x + sourceSize.width / 2,
          y: sourcePosition.y + sourceSize.height + nodeCreationGap,
        }
      default:
        return {
          x: sourcePosition.x + sourceSize.width + nodeCreationGap,
          y: sourcePosition.y + sourceSize.height / 2,
        }
    }
  })()

  const anchorPoint = pointerPosition ?? fallbackPointer

  switch (handleId) {
    case 'left-source':
      return {
        x: Math.min(anchorPoint.x - nextNodeSize.width, sourcePosition.x - nodeCreationGap - nextNodeSize.width),
        y: anchorPoint.y - nextNodeSize.height / 2,
      }
    case 'top-source':
      return {
        x: anchorPoint.x - nextNodeSize.width / 2,
        y: Math.min(anchorPoint.y - nextNodeSize.height, sourcePosition.y - nodeCreationGap - nextNodeSize.height),
      }
    case 'bottom-source':
      return {
        x: anchorPoint.x - nextNodeSize.width / 2,
        y: Math.max(anchorPoint.y, sourcePosition.y + sourceSize.height + nodeCreationGap),
      }
    default:
      return {
        x: Math.max(anchorPoint.x, sourcePosition.x + sourceSize.width + nodeCreationGap),
        y: anchorPoint.y - nextNodeSize.height / 2,
      }
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function getChildNodePlacement({
  parentNode,
  absolutePosition,
  nodeSize,
  nodeMap,
}: {
  parentNode: Node<StoredNodeData> | Node<FlowNodeData>
  absolutePosition: XYPosition
  nodeSize: { width: number; height: number }
  nodeMap: Map<string, Node<StoredNodeData> | Node<FlowNodeData>>
}) {
  const parentAbsolutePosition = getAbsoluteNodePosition(parentNode, nodeMap)
  const parentSize = getNodeSize(parentNode)
  const minX = 18
  const minY = groupPaddingTop
  const maxX = Math.max(minX, parentSize.width - nodeSize.width - 18)
  const maxY = Math.max(minY, parentSize.height - nodeSize.height - 18)

  return {
    x: clamp(absolutePosition.x - parentAbsolutePosition.x, minX, maxX),
    y: clamp(absolutePosition.y - parentAbsolutePosition.y, minY, maxY),
  }
}

function FlowEditor({
  flowId,
  isEmbedMode,
  isReadonly,
  boardSummaries,
  onDocumentPersist,
  onLocalFileStateChange,
  onFileActionHandleChange,
}: {
  flowId: string
  isEmbedMode: boolean
  isReadonly: boolean
  boardSummaries: StoredFlowSummary[]
  onDocumentPersist?: (document: StoredFlowDocument) => void
  onLocalFileStateChange?: (state: { flowId: string; fileName: string }) => void
  onFileActionHandleChange?: (handle: LocalFileActionHandle | null) => void
}) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const localFileInputRef = useRef<HTMLInputElement>(null)
  const videoFileInputRef = useRef<HTMLInputElement>(null)
  const canvasPaletteRef = useRef<HTMLDivElement>(null)
  const tonePaletteRef = useRef<HTMLDivElement>(null)
  const titleFocusSnapshotRef = useRef(false)
  const nodeEditSnapshotRef = useRef<string | null>(null)
  const hasDraggedRef = useRef(false)
  const connectStartRef = useRef<{ nodeId: string; handleType?: string | null; handleId?: string | null } | null>(null)
  const edgeToolbarClickAnchorRef = useRef<{ edgeId: string; flowPosition: XYPosition } | null>(null)
  const autosaveTimerRef = useRef<number | null>(null)
  const recentCanvasDropRef = useRef<{ signature: string; timestamp: number } | null>(null)
  const hasInitializedRef = useRef(false)
  const hasUnsavedChangesRef = useRef(false)
  const migratingLegacyImageNodeIdsRef = useRef<Set<string>>(new Set())
  const reactFlow = useReactFlow()
  const initialDocument = useMemo(() => readFlowDocument(flowId), [flowId])
  const [boardTitle, setBoardTitle] = useState(initialDocument.title)
  const [canvasColor, setCanvasColor] = useState<CanvasColorId>((initialDocument.canvasColor as CanvasColorId | undefined) ?? 'mist')
  const [nodes, setNodes] = useState<Array<Node<FlowNodeData>>>([])
  const [edges, setEdges] = useState(initialDocument.edges)
  const [viewportSnapshot, setViewportSnapshot] = useState(initialDocument.viewport)
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([])
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([])
  const [gridVisible, setGridVisible] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [pastSnapshots, setPastSnapshots] = useState<FlowSnapshot[]>([])
  const [futureSnapshots, setFutureSnapshots] = useState<FlowSnapshot[]>([])
  const [lastSavedAt, setLastSavedAt] = useState(initialDocument.updatedAt)
  const [lastSaveMode, setLastSaveMode] = useState<'manual' | 'auto'>('manual')
  const [edgeToolbar, setEdgeToolbar] = useState<EdgeToolbarState>(null)
  const [connectionPreviewTargetId, setConnectionPreviewTargetId] = useState<string | null>(null)
  const [activeImageTool, setActiveImageTool] = useState<{ nodeId: string; mode: Exclude<ImageToolMode, null> } | null>(null)
  const [imageAssetMap, setImageAssetMap] = useState<Record<string, StoredImageAssetRecord>>({})
  const [videoAssetMap, setVideoAssetMap] = useState<Record<string, StoredVideoAssetRecord>>({})
  const [videoObjectUrlMap, setVideoObjectUrlMap] = useState<Record<string, string>>({})
  const [activeImageInteractionNodeId, setActiveImageInteractionNodeId] = useState<string | null>(null)
  const [imageViewer, setImageViewer] = useState<ImageViewerState | null>(null)
  const [videoViewer, setVideoViewer] = useState<VideoViewerState | null>(null)
  const [boardViewer, setBoardViewer] = useState<BoardViewerState | null>(null)
  const [hoveredVideoNodeIds, setHoveredVideoNodeIds] = useState<string[]>([])
  const [canvasViewportSize, setCanvasViewportSize] = useState({ width: 0, height: 0 })
  const [canvasPaletteOpen, setCanvasPaletteOpen] = useState(false)
  const [tonePaletteOpen, setTonePaletteOpen] = useState(false)
  const [isDockOpen, setIsDockOpen] = useState(false)
  const [anytypeBinding, setAnytypeBinding] = useState<AnytypeFlowBinding>(() => readAnytypeFlowBinding(flowId))
  const [anytypeStatus, setAnytypeStatus] = useState<AnytypeBridgeStatus | null>(null)
  const [anytypeSpaces, setAnytypeSpaces] = useState<AnytypeSpace[]>([])
  const [anytypeBusy, setAnytypeBusy] = useState(false)
  const [anytypeMessage, setAnytypeMessage] = useState<string>('')
  const [localFileMessage, setLocalFileMessage] = useState('')
  const [localFileHandle, setLocalFileHandleState] = useState<FileSystemFileHandle | null>(null)
  const [localFileName, setLocalFileName] = useState('')
  const [localFilePathLabel, setLocalFilePathLabel] = useState('')
  const [workspaceDirectoryHandle, setWorkspaceDirectoryHandleState] = useState<FileSystemDirectoryHandle | null>(null)
  const [workspaceDirectoryName, setWorkspaceDirectoryName] = useState('')
  const autoCreatedWorkspaceFileRef = useRef<string | null>(null)
  const recentVideoImportRef = useRef<{ signature: string; timestamp: number } | null>(null)
  const lastPersistedSignatureRef = useRef(getDocumentSignature(initialDocument))
  const videoObjectUrlCacheRef = useRef<Map<string, string>>(new Map())
  const boardSummaryMap = useMemo(
    () => Object.fromEntries(boardSummaries.map((summary) => [summary.id, summary])),
    [boardSummaries],
  )

  const directUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return `/flow?id=${flowId}`
    }

    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.set('id', flowId)
    nextUrl.searchParams.delete('embed')
    nextUrl.searchParams.delete('readonly')
    return nextUrl.toString()
  }, [flowId])

  const readonlyEmbedUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return `${directUrl}&embed=1&readonly=1`
    }

    const nextUrl = new URL(directUrl)
    nextUrl.searchParams.set('embed', '1')
    nextUrl.searchParams.set('readonly', '1')
    return nextUrl.toString()
  }, [directUrl])

  useEffect(() => {
    const canvasElement = canvasRef.current

    if (!canvasElement) {
      return
    }

    const updateCanvasSize = () => {
      setCanvasViewportSize({
        width: canvasElement.clientWidth,
        height: canvasElement.clientHeight,
      })
    }

    updateCanvasSize()

    const observer = new ResizeObserver(updateCanvasSize)
    observer.observe(canvasElement)

    return () => observer.disconnect()
  }, [])

  const visibleVideoNodeIds = useMemo(() => {
    if (canvasViewportSize.width <= 0 || canvasViewportSize.height <= 0) {
      return new Set<string>()
    }

    const minX = -viewportSnapshot.x / viewportSnapshot.zoom
    const minY = -viewportSnapshot.y / viewportSnapshot.zoom
    const maxX = (canvasViewportSize.width - viewportSnapshot.x) / viewportSnapshot.zoom
    const maxY = (canvasViewportSize.height - viewportSnapshot.y) / viewportSnapshot.zoom
    const nodeMap = new Map(nodes.map((node) => [node.id, node] as const))

    return new Set(
      nodes
        .filter((node) => isVideoNode(node))
        .filter((node) => {
          const absolutePosition = getNodeAbsolutePosition(node, nodeMap)
          const size = getNodeSize(node)
          const right = absolutePosition.x + size.width
          const bottom = absolutePosition.y + size.height

          return right >= minX && absolutePosition.x <= maxX && bottom >= minY && absolutePosition.y <= maxY
        })
        .map((node) => node.id),
    )
  }, [canvasViewportSize.height, canvasViewportSize.width, nodes, viewportSnapshot.x, viewportSnapshot.y, viewportSnapshot.zoom])

  const autoplayVideoNodeIds = useMemo(() => {
    const visibleHoveredIds = hoveredVideoNodeIds.filter((nodeId) => visibleVideoNodeIds.has(nodeId))
    return new Set(visibleHoveredIds.slice(-videoPreviewConcurrencyLimit))
  }, [hoveredVideoNodeIds, visibleVideoNodeIds])

  useEffect(() => {
    const activeVideoIds = new Set(nodes.filter((node) => isVideoNode(node)).map((node) => node.id))
    setHoveredVideoNodeIds((currentIds) => currentIds.filter((nodeId) => activeVideoIds.has(nodeId)))
  }, [nodes])

  useEffect(() => {
    let cancelled = false

    async function restoreLinkedFileHandle() {
      const nextHandle = await getLocalFlowFileHandle(flowId)

      if (cancelled) {
        return
      }

      if (!nextHandle) {
        setLocalFileHandleState(null)
        setLocalFileName('')
        setLocalFilePathLabel('')
        return
      }

      try {
        const file = await nextHandle.getFile()

        if (cancelled) {
          return
        }

        setLocalFileHandleState(nextHandle)
        setLocalFileName(file.name)
        setLocalFilePathLabel(file.name)
      } catch {
        await deleteLocalFlowFileHandle(flowId)

        if (!cancelled) {
          setLocalFileHandleState(null)
          setLocalFileName('')
          setLocalFilePathLabel('')
        }
      }
    }

    void restoreLinkedFileHandle()

    return () => {
      cancelled = true
    }
  }, [flowId])

  useEffect(() => {
    let cancelled = false

    async function restoreWorkspaceDirectoryHandle() {
      const nextHandle = await getWorkspaceDirectoryHandle()

      if (cancelled) {
        return
      }

      if (!nextHandle) {
        setWorkspaceDirectoryHandleState(null)
        setWorkspaceDirectoryName('')
        return
      }

      try {
        const permissionHandle = nextHandle as FileSystemDirectoryHandle & {
          queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
        }
        const permissionState = await permissionHandle.queryPermission?.({ mode: 'readwrite' })

        if (permissionState === 'denied') {
          await deleteWorkspaceDirectoryHandle()

          if (!cancelled) {
            setWorkspaceDirectoryHandleState(null)
            setWorkspaceDirectoryName('')
          }
          return
        }

        if (!cancelled) {
          setWorkspaceDirectoryHandleState(nextHandle)
          setWorkspaceDirectoryName(nextHandle.name)
        }
      } catch {
        await deleteWorkspaceDirectoryHandle()

        if (!cancelled) {
          setWorkspaceDirectoryHandleState(null)
          setWorkspaceDirectoryName('')
        }
      }
    }

    void restoreWorkspaceDirectoryHandle()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    onLocalFileStateChange?.({
      flowId,
      fileName: localFileName,
    })
  }, [flowId, localFileName, onLocalFileStateChange])

  useEffect(() => {
    setIsDockOpen(false)
    setCanvasPaletteOpen(false)
    setTonePaletteOpen(false)
  }, [flowId])

  const editableEmbedUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return `${directUrl}&embed=1`
    }

    const nextUrl = new URL(directUrl)
    nextUrl.searchParams.set('embed', '1')
    nextUrl.searchParams.delete('readonly')
    return nextUrl.toString()
  }, [directUrl])

  const attachNodeHandlers = useCallback(
    (
      sourceNodes: Array<Node<StoredNodeData>>,
      options: {
        readOnly: boolean
        connectionPreviewTargetId?: string | null
        onTitleChange: (nodeId: string, nextValue: string) => void
        onContentChange: (nodeId: string, nextValue: string) => void
        onImageTitleChange: (nodeId: string, nextValue: string) => void
        onImageOverlayChange: (nodeId: string, nextValue: StoredImageOverlayStroke[]) => void
        onImageToolChange: (nodeId: string, nextValue: ImageToolMode) => void
        activeImageTool: { nodeId: string; mode: Exclude<ImageToolMode, null> } | null
        imageAssetMap: Record<string, StoredImageAssetRecord>
        videoAssetMap: Record<string, StoredVideoAssetRecord>
        videoObjectUrlMap: Record<string, string>
        activeImageInteractionNodeId: string | null
        imageViewerNodeId: string | null
        viewportZoom: number
        onImageViewerOpen: (nodeId: string) => void
        onVideoTitleChange: (nodeId: string, nextValue: string) => void
        onVideoViewerOpen: (nodeId: string) => void
        onVideoHoverChange: (nodeId: string, hovered: boolean) => void
        autoplayVideoNodeIds: Set<string>
        onVideoResizeStateChange: (nodeId: string, nextValue: boolean) => void
        onImageResizeStateChange: (nodeId: string, nextValue: boolean) => void
        onBoardPreview: (boardId: string) => void
        onBoardOpen: (boardId: string) => void
        onEditStart: (nodeId: string) => void
        onEditEnd: () => void
        onGroupTitleChange: (nodeId: string, nextValue: string) => void
        onGroupFillChange: (nodeId: string, nextValue: string) => void
        onGroupCollapseToggle: (nodeId: string, anchor?: { xRatio: number, yRatio: number }) => void
      },
    ): Array<Node<FlowNodeData>> =>
      sourceNodes.map((node) => {
        if (isGroupNode(node)) {
          const groupData = node.data as StoredGroupNodeData

          return {
            ...node,
            dragHandle: '.group-frame__drag-handle',
            zIndex: groupFrameZIndex,
            data: {
              title: groupData.title,
              fill: groupData.fill,
              collapsed: groupData.collapsed ?? false,
              expandedWidth: groupData.expandedWidth,
              expandedHeight: groupData.expandedHeight,
              onTitleChange: (nextValue: string) => options.onGroupTitleChange(node.id, nextValue),
              onFillChange: (nextValue: string) => options.onGroupFillChange(node.id, nextValue),
              onToggleCollapse: (anchor) => options.onGroupCollapseToggle(node.id, anchor),
              readOnly: options.readOnly,
            },
          }
        }

        if (node.type === 'imageNode') {
          const imageData = node.data as StoredImageNodeData
          const imageAsset = imageData.assetId ? options.imageAssetMap[imageData.assetId] : null
          const fittedSize = fitImageNodeSize(imageData.naturalWidth, imageData.naturalHeight)
          const nodeSize = fittedSize
          const renderVariant = chooseImageVariant(nodeSize.width, nodeSize.height, options.viewportZoom, {
            interactive: options.activeImageInteractionNodeId === node.id,
            viewer: options.imageViewerNodeId === node.id,
          })
          const resolvedImageSrc = imageAsset?.variants[renderVariant] ?? imageData.imageSrc

          return {
            ...node,
            style: {
              ...node.style,
              width: fittedSize.width,
              height: fittedSize.height,
            },
            zIndex: node.parentNode ? groupedChildZIndex : node.zIndex,
            data: {
              title: imageData.title,
              assetId: imageData.assetId,
              imageSrc: imageData.imageSrc,
              resolvedImageSrc,
              naturalWidth: imageData.naturalWidth,
              naturalHeight: imageData.naturalHeight,
              overlayStrokes: imageData.overlayStrokes ?? [],
              assetStatus: imageData.assetId ? (imageAsset ? 'ready' : 'loading') : imageData.imageSrc ? 'ready' : 'missing',
              renderVariant,
              connectionHint: node.id === options.connectionPreviewTargetId,
              activeTool: options.activeImageTool?.nodeId === node.id ? options.activeImageTool.mode : null,
              onTitleChange: (nextValue: string) => options.onImageTitleChange(node.id, nextValue),
              onOverlayChange: (nextValue: StoredImageOverlayStroke[]) => options.onImageOverlayChange(node.id, nextValue),
              onToolChange: (nextValue: ImageToolMode) => options.onImageToolChange(node.id, nextValue),
              onOpenViewer: () => options.onImageViewerOpen(node.id),
              onResizeStateChange: (nextValue: boolean) => options.onImageResizeStateChange(node.id, nextValue),
              onEditStart: () => options.onEditStart(node.id),
              onEditEnd: options.onEditEnd,
              readOnly: options.readOnly,
            },
          }
        }

        if (node.type === 'videoNode') {
          const videoData = node.data as StoredVideoNodeData
          const videoAsset = videoData.assetId ? options.videoAssetMap[videoData.assetId] : null
          const fittedSize = fitVideoNodeSize(videoData.naturalWidth, videoData.naturalHeight)

          return {
            ...node,
            style: {
              ...node.style,
              width: fittedSize.width,
              height: fittedSize.height,
            },
            zIndex: node.parentNode ? groupedChildZIndex : node.zIndex,
            data: {
              title: videoData.title,
              assetId: videoData.assetId,
              posterSrc: videoAsset?.posterSrc ?? videoData.posterSrc,
              resolvedVideoSrc: videoData.assetId ? options.videoObjectUrlMap[videoData.assetId] : undefined,
              naturalWidth: videoData.naturalWidth,
              naturalHeight: videoData.naturalHeight,
              duration: videoData.duration,
              connectionHint: node.id === options.connectionPreviewTargetId,
              autoplayEnabled: options.autoplayVideoNodeIds.has(node.id),
              onTitleChange: (nextValue: string) => options.onVideoTitleChange(node.id, nextValue),
              onOpenViewer: () => options.onVideoViewerOpen(node.id),
              onHoverChange: (hovered: boolean) => options.onVideoHoverChange(node.id, hovered),
              onResizeStateChange: (nextValue: boolean) => options.onVideoResizeStateChange(node.id, nextValue),
              onEditStart: () => options.onEditStart(node.id),
              onEditEnd: options.onEditEnd,
              readOnly: options.readOnly,
            },
          }
        }

        if (isBoardNode(node)) {
          const boardData = node.data as StoredBoardNodeData

          return {
            ...node,
            zIndex: node.parentNode ? groupedChildZIndex : node.zIndex,
            data: {
              title: boardData.title,
              boardId: boardData.boardId,
              canvasColor: boardData.canvasColor,
              connectionHint: node.id === options.connectionPreviewTargetId,
              onPreviewBoard: () => options.onBoardPreview(boardData.boardId),
              onOpenBoard: () => options.onBoardOpen(boardData.boardId),
              readOnly: options.readOnly,
            },
          }
        }

        const editableData = node.data as StoredEditableNodeData

        return {
          ...node,
          zIndex: node.parentNode ? groupedChildZIndex : node.zIndex,
          data: {
            title: editableData.title,
            contentHtml: editableData.contentHtml,
            tone: editableData.tone,
            connectionHint: node.id === options.connectionPreviewTargetId,
            onTitleChange: (nextValue: string) => options.onTitleChange(node.id, nextValue),
            onContentChange: (nextValue: string) => options.onContentChange(node.id, nextValue),
            onEditStart: () => options.onEditStart(node.id),
            onEditEnd: options.onEditEnd,
            readOnly: options.readOnly,
          },
        }
      }),
    [],
  )

  const toStoredNodes = useCallback(
    (sourceNodes: Array<Node<FlowNodeData>>): Array<Node<StoredNodeData>> =>
      sourceNodes.map((node) => {
        if (isGroupNode(node)) {
          const groupData = node.data as GroupFrameNodeData

          return {
            ...node,
            data: {
              title: groupData.title,
              fill: groupData.fill,
              collapsed: groupData.collapsed,
              expandedWidth: groupData.expandedWidth,
              expandedHeight: groupData.expandedHeight,
            },
          }
        }

        if (isImageNode(node)) {
          const imageData = node.data as ImageNodeData
          const fittedSize = fitImageNodeSize(imageData.naturalWidth, imageData.naturalHeight)

          return {
            ...node,
            style: {
              ...node.style,
              width: fittedSize.width,
              height: fittedSize.height,
            },
            data: {
              title: imageData.title,
              assetId: imageData.assetId,
              imageSrc: imageData.imageSrc,
              naturalWidth: imageData.naturalWidth,
              naturalHeight: imageData.naturalHeight,
              overlayStrokes: imageData.overlayStrokes,
            },
          }
        }

        if (isVideoNode(node)) {
          const videoData = node.data as VideoNodeData
          const fittedSize = fitVideoNodeSize(videoData.naturalWidth, videoData.naturalHeight)

          return {
            ...node,
            style: {
              ...node.style,
              width: fittedSize.width,
              height: fittedSize.height,
            },
            data: {
              title: videoData.title,
              assetId: videoData.assetId,
              posterSrc: videoData.posterSrc,
              naturalWidth: videoData.naturalWidth,
              naturalHeight: videoData.naturalHeight,
              duration: videoData.duration,
            },
          }
        }

        if (isBoardNode(node)) {
          const boardData = node.data as BoardReferenceNodeData

          return {
            ...node,
            data: {
              title: boardData.title,
              boardId: boardData.boardId,
              canvasColor: boardData.canvasColor,
            },
          }
        }

        const editableData = node.data as EditableTextNodeData

        return {
          ...node,
          data: {
            title: editableData.title,
            contentHtml: editableData.contentHtml,
            tone: editableData.tone,
          },
        }
      }),
    [],
  )

  const handleNodeTitleChange = useCallback((nodeId: string, nextTitle: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                title: nextTitle,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleImageTitleChange = useCallback((nodeId: string, nextTitle: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isImageNode(node)
          ? {
              ...node,
              data: {
                ...node.data,
                title: nextTitle,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleVideoTitleChange = useCallback((nodeId: string, nextTitle: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isVideoNode(node)
          ? {
              ...node,
              data: {
                ...node.data,
                title: nextTitle,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleGroupTitleChange = useCallback((nodeId: string, nextTitle: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isGroupNode(node)
          ? {
              ...node,
              data: {
                ...(node.data as GroupFrameNodeData),
                title: nextTitle,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleGroupFillChange = useCallback((nodeId: string, nextFill: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isGroupNode(node)
          ? {
              ...node,
              data: {
                ...(node.data as GroupFrameNodeData),
                fill: nextFill,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleNodeContentChange = useCallback((nodeId: string, nextContentHtml: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                contentHtml: nextContentHtml,
              },
            }
          : node,
      ),
    )
  }, [isReadonly])

  const handleImageOverlayChange = useCallback((nodeId: string, nextOverlayStrokes: StoredImageOverlayStroke[]) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isImageNode(node)
          ? {
              ...node,
              data: {
                ...node.data,
                overlayStrokes: nextOverlayStrokes,
              },
        }
          : node,
      ),
    )
  }, [isReadonly])

  const handleImageToolChange = useCallback((nodeId: string, nextValue: ImageToolMode) => {
    if (isReadonly) {
      return
    }

    setActiveImageTool(nextValue ? { nodeId, mode: nextValue } : null)
  }, [isReadonly])

  const handleImageResizeStateChange = useCallback((nodeId: string, nextValue: boolean) => {
    setActiveImageInteractionNodeId((currentValue) => {
      if (nextValue) {
        return nodeId
      }

      return currentValue === nodeId ? null : currentValue
    })
  }, [])

  const handleVideoResizeStateChange = useCallback((nodeId: string, nextValue: boolean) => {
    setActiveImageInteractionNodeId((currentValue) => {
      if (nextValue) {
        return nodeId
      }

      return currentValue === nodeId ? null : currentValue
    })
  }, [])

  const handleOpenImageViewer = useCallback((nodeId: string) => {
    const activeNode = nodes.find((node) => node.id === nodeId)

    if (!activeNode || !isImageNode(activeNode)) {
      return
    }

    const imageData = activeNode.data as ImageNodeData
    const src = imageData.assetId
      ? imageAssetMap[imageData.assetId]?.variants.full ?? imageData.resolvedImageSrc ?? imageData.imageSrc ?? ''
      : imageData.resolvedImageSrc ?? imageData.imageSrc ?? ''

    if (!src) {
      return
    }

    setImageViewer({
      nodeId,
      assetId: imageData.assetId,
      src,
      title: imageData.title,
    })
  }, [imageAssetMap, nodes])

  const handleOpenVideoViewer = useCallback((nodeId: string) => {
    const activeNode = nodes.find((node) => node.id === nodeId)

    if (!activeNode || !isVideoNode(activeNode)) {
      return
    }

    const videoData = activeNode.data as VideoNodeData
    const src = videoData.assetId ? videoObjectUrlMap[videoData.assetId] ?? '' : ''

    if (!src) {
      return
    }

    setVideoViewer({
      nodeId,
      assetId: videoData.assetId,
      src,
      title: videoData.title,
      posterSrc: videoAssetMap[videoData.assetId ?? '']?.posterSrc ?? videoData.posterSrc,
      duration: videoData.duration,
    })
  }, [nodes, videoAssetMap, videoObjectUrlMap])

  const handleVideoHoverChange = useCallback((nodeId: string, hovered: boolean) => {
    setHoveredVideoNodeIds((currentIds) => {
      const nextIds = currentIds.filter((currentNodeId) => currentNodeId !== nodeId)

      if (!hovered) {
        return nextIds
      }

      nextIds.push(nodeId)
      return nextIds
    })
  }, [])

  const handlePreviewBoardReference = useCallback((boardId: string) => {
    if (typeof window === 'undefined') {
      return
    }

    const summary = boardSummaryMap[boardId]
    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.set('id', boardId)
    nextUrl.searchParams.set('embed', '1')
    nextUrl.searchParams.set('readonly', '1')

    setBoardViewer({
      boardId,
      title: summary?.title ?? boardId,
      src: nextUrl.toString(),
    })
  }, [boardSummaryMap])

  const handleOpenBoardReference = useCallback((boardId: string) => {
    if (typeof window === 'undefined') {
      return
    }

    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.set('id', boardId)
    nextUrl.searchParams.delete('embed')
    nextUrl.searchParams.delete('readonly')
    window.open(nextUrl.toString(), '_blank', 'noopener,noreferrer')
  }, [])

  const snapshotFromCurrentState = useCallback((): FlowSnapshot => ({
    title: boardTitle,
    canvasColor,
    nodes: toStoredNodes(nodes),
    edges: edges.map((edge) => ({ ...edge })),
    viewport: viewportSnapshot,
  }), [boardTitle, canvasColor, edges, nodes, toStoredNodes, viewportSnapshot])

  const pushHistory = useCallback((snapshot = snapshotFromCurrentState()) => {
    setPastSnapshots((currentHistory) => [...currentHistory.slice(-maxHistorySteps + 1), snapshot])
    setFutureSnapshots([])
  }, [snapshotFromCurrentState])

  const handleGroupCollapseToggle = useCallback((nodeId: string, anchor?: { xRatio: number, yRatio: number }) => {
    if (isReadonly) {
      return
    }

    pushHistory()
    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isGroupNode(node)
          ? {
              ...node,
              position: (() => {
                const groupData = node.data as GroupFrameNodeData
                const isCollapsed = !!groupData.collapsed
                const currentWidth =
                  typeof node.style?.width === 'number' ? node.style.width : node.width ?? defaultGroupWidth
                const currentHeight =
                  typeof node.style?.height === 'number' ? node.style.height : node.height ?? defaultGroupHeight
                const expandedWidth =
                  typeof groupData.expandedWidth === 'number' ? groupData.expandedWidth : currentWidth
                const expandedHeight =
                  typeof groupData.expandedHeight === 'number' ? groupData.expandedHeight : currentHeight
                const nextWidth = isCollapsed
                  ? expandedWidth
                  : Math.max(
                      collapsedGroupMinWidth,
                      Math.min(collapsedGroupMaxWidth, Math.round(currentWidth * 0.76)),
                    )
                const nextHeight = isCollapsed
                  ? expandedHeight
                  : Math.max(
                      collapsedGroupMinHeight,
                      Math.min(collapsedGroupMaxHeight, Math.round(currentHeight * 0.5)),
                    )
                const currentAnchorX = anchor?.xRatio ?? getGroupCollapseAnchorXRatio(currentWidth, isCollapsed)
                const currentAnchorY = anchor?.yRatio ?? getGroupCollapseAnchorYRatio(currentHeight, isCollapsed)
                const nextAnchorX = getGroupCollapseAnchorXRatio(nextWidth, !isCollapsed)
                const nextAnchorY = getGroupCollapseAnchorYRatio(nextHeight, !isCollapsed)
                return {
                  x: node.position.x + currentWidth * currentAnchorX - nextWidth * nextAnchorX,
                  y: node.position.y + currentHeight * currentAnchorY - nextHeight * nextAnchorY,
                }
              })(),
              style: (() => {
                const groupData = node.data as GroupFrameNodeData
                const isCollapsed = !!groupData.collapsed
                const currentWidth =
                  typeof node.style?.width === 'number' ? node.style.width : node.width ?? defaultGroupWidth
                const currentHeight =
                  typeof node.style?.height === 'number' ? node.style.height : node.height ?? defaultGroupHeight
                const expandedWidth =
                  typeof groupData.expandedWidth === 'number' ? groupData.expandedWidth : currentWidth
                const expandedHeight =
                  typeof groupData.expandedHeight === 'number' ? groupData.expandedHeight : currentHeight

                if (isCollapsed) {
                  return {
                    ...node.style,
                    width: expandedWidth,
                    height: expandedHeight,
                  }
                }

                return {
                  ...node.style,
                  width: Math.max(
                    collapsedGroupMinWidth,
                    Math.min(collapsedGroupMaxWidth, Math.round(currentWidth * 0.76)),
                  ),
                  height: Math.max(
                    collapsedGroupMinHeight,
                    Math.min(collapsedGroupMaxHeight, Math.round(currentHeight * 0.5)),
                  ),
                }
              })(),
              data: {
                ...(node.data as GroupFrameNodeData),
                collapsed: !(node.data as GroupFrameNodeData).collapsed,
                expandedWidth: (() => {
                  const groupData = node.data as GroupFrameNodeData
                  const currentWidth =
                    typeof node.style?.width === 'number' ? node.style.width : node.width ?? defaultGroupWidth

                  return groupData.collapsed ? groupData.expandedWidth ?? defaultGroupWidth : currentWidth
                })(),
                expandedHeight: (() => {
                  const groupData = node.data as GroupFrameNodeData
                  const currentHeight =
                    typeof node.style?.height === 'number' ? node.style.height : node.height ?? defaultGroupHeight

                  return groupData.collapsed ? groupData.expandedHeight ?? defaultGroupHeight : currentHeight
                })(),
              },
            }
          : node,
      ),
    )
  }, [isReadonly, pushHistory])

  const handleNodeEditStart = useCallback((nodeId: string) => {
    if (isReadonly || nodeEditSnapshotRef.current === nodeId) {
      return
    }

    nodeEditSnapshotRef.current = nodeId
    pushHistory()
  }, [isReadonly, pushHistory])

  const handleNodeEditEnd = useCallback(() => {
    nodeEditSnapshotRef.current = null
  }, [])

  const editorHandlers = useMemo(
    () => ({
      readOnly: isReadonly,
      connectionPreviewTargetId,
      onTitleChange: handleNodeTitleChange,
      onContentChange: handleNodeContentChange,
      onImageTitleChange: handleImageTitleChange,
      onImageOverlayChange: handleImageOverlayChange,
      onImageToolChange: handleImageToolChange,
      activeImageTool,
      imageAssetMap,
      videoAssetMap,
      videoObjectUrlMap,
      activeImageInteractionNodeId,
      imageViewerNodeId: imageViewer?.nodeId ?? null,
      viewportZoom: viewportSnapshot.zoom,
      onImageViewerOpen: handleOpenImageViewer,
      onVideoTitleChange: handleVideoTitleChange,
      onVideoViewerOpen: handleOpenVideoViewer,
      onVideoHoverChange: handleVideoHoverChange,
      autoplayVideoNodeIds,
      onVideoResizeStateChange: handleVideoResizeStateChange,
      onImageResizeStateChange: handleImageResizeStateChange,
      onBoardPreview: handlePreviewBoardReference,
      onBoardOpen: handleOpenBoardReference,
      onEditStart: handleNodeEditStart,
      onEditEnd: handleNodeEditEnd,
      onGroupTitleChange: handleGroupTitleChange,
      onGroupFillChange: handleGroupFillChange,
      onGroupCollapseToggle: handleGroupCollapseToggle,
    }),
    [activeImageInteractionNodeId, activeImageTool, autoplayVideoNodeIds, connectionPreviewTargetId, handleGroupCollapseToggle, handleGroupFillChange, handleGroupTitleChange, handleImageOverlayChange, handleImageResizeStateChange, handleImageTitleChange, handleImageToolChange, handleNodeContentChange, handleNodeEditEnd, handleNodeEditStart, handleNodeTitleChange, handleOpenBoardReference, handleOpenImageViewer, handleOpenVideoViewer, handlePreviewBoardReference, handleVideoHoverChange, handleVideoResizeStateChange, handleVideoTitleChange, imageAssetMap, imageViewer?.nodeId, isReadonly, videoAssetMap, videoObjectUrlMap, viewportSnapshot.zoom],
  )

  useEffect(() => {
    hasInitializedRef.current = false
    hasUnsavedChangesRef.current = false
    edgeToolbarClickAnchorRef.current = null
    lastPersistedSignatureRef.current = getDocumentSignature(initialDocument)
    setBoardTitle(initialDocument.title)
    setCanvasColor((initialDocument.canvasColor as CanvasColorId | undefined) ?? 'mist')
    setEdges(initialDocument.edges)
    setViewportSnapshot(initialDocument.viewport)
    setLastSavedAt(initialDocument.updatedAt)
    setLastSaveMode('manual')
    setSelectedNodeIds([])
    setSelectedEdgeIds([])
    setActiveImageTool(null)
    setActiveImageInteractionNodeId(null)
    setImageViewer(null)
    setVideoViewer(null)
    setBoardViewer(null)
    setHoveredVideoNodeIds([])
    setPastSnapshots([])
    setFutureSnapshots([])
    setNodes(attachNodeHandlers(initialDocument.nodes, editorHandlers))
    window.requestAnimationFrame(() => {
      hasInitializedRef.current = true
    })
    // The editor remounts when flowId changes, so initialization only needs the new document snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDocument])

  useEffect(() => {
    setAnytypeBinding(readAnytypeFlowBinding(flowId))
  }, [flowId])

  useEffect(() => {
    let cancelled = false
    const assetIds = Array.from(
      new Set(
        nodes
          .filter((node) => isImageNode(node))
          .map((node) => (node.data as ImageNodeData).assetId)
          .filter((assetId): assetId is string => typeof assetId === 'string' && assetId.trim().length > 0),
      ),
    )
    const missingAssetIds = assetIds.filter((assetId) => !imageAssetMap[assetId])

    if (missingAssetIds.length === 0) {
      return () => {
        cancelled = true
      }
    }

    void getImageAssets(missingAssetIds).then((records) => {
      if (cancelled || Object.keys(records).length === 0) {
        return
      }

      setImageAssetMap((currentMap) => ({
        ...currentMap,
        ...records,
      }))
    })

    return () => {
      cancelled = true
    }
  }, [imageAssetMap, nodes])

  useEffect(() => {
    let cancelled = false
    const assetIds = Array.from(
      new Set(
        nodes
          .filter((node) => isVideoNode(node))
          .map((node) => (node.data as VideoNodeData).assetId)
          .filter((assetId): assetId is string => typeof assetId === 'string' && assetId.trim().length > 0),
      ),
    )
    const missingAssetIds = assetIds.filter((assetId) => !videoAssetMap[assetId])

    if (missingAssetIds.length === 0) {
      return () => {
        cancelled = true
      }
    }

    void getVideoAssets(missingAssetIds).then((records) => {
      if (cancelled || Object.keys(records).length === 0) {
        return
      }

      setVideoAssetMap((currentMap) => ({
        ...currentMap,
        ...records,
      }))
    })

    return () => {
      cancelled = true
    }
  }, [nodes, videoAssetMap])

  useEffect(() => {
    const cache = videoObjectUrlCacheRef.current
    const nextObjectUrlMap: Record<string, string> = {}

    Object.values(videoAssetMap).forEach((asset) => {
      const currentUrl = cache.get(asset.id) ?? URL.createObjectURL(asset.blob)
      cache.set(asset.id, currentUrl)
      nextObjectUrlMap[asset.id] = currentUrl
    })

    for (const [assetId, objectUrl] of cache.entries()) {
      if (videoAssetMap[assetId]) {
        continue
      }

      URL.revokeObjectURL(objectUrl)
      cache.delete(assetId)
    }

    setVideoObjectUrlMap((currentMap) => {
      const currentKeys = Object.keys(currentMap)
      const nextKeys = Object.keys(nextObjectUrlMap)

      if (
        currentKeys.length === nextKeys.length &&
        nextKeys.every((key) => currentMap[key] === nextObjectUrlMap[key])
      ) {
        return currentMap
      }

      return nextObjectUrlMap
    })
  }, [videoAssetMap])

  useEffect(() => () => {
    for (const objectUrl of videoObjectUrlCacheRef.current.values()) {
      URL.revokeObjectURL(objectUrl)
    }

    videoObjectUrlCacheRef.current.clear()
  }, [])

  useEffect(() => {
    const legacyImageNodes = nodes.filter((node) => {
      if (!isImageNode(node)) {
        return false
      }

      const imageData = node.data as ImageNodeData
      return !imageData.assetId && typeof imageData.imageSrc === 'string' && imageData.imageSrc.length > 0
    })

    if (legacyImageNodes.length === 0) {
      return
    }

    for (const legacyNode of legacyImageNodes) {
      if (migratingLegacyImageNodeIdsRef.current.has(legacyNode.id)) {
        continue
      }

      migratingLegacyImageNodeIdsRef.current.add(legacyNode.id)
      const imageData = legacyNode.data as ImageNodeData

      void createImageAssetFromDataUrl(imageData.imageSrc as string)
        .then((asset) => {
          setImageAssetMap((currentMap) => ({
            ...currentMap,
            [asset.id]: asset,
          }))
          hasUnsavedChangesRef.current = true
          setNodes((currentNodes) =>
            currentNodes.map((node) =>
              node.id === legacyNode.id && isImageNode(node)
                ? {
                    ...node,
                    data: {
                      ...node.data,
                      assetId: asset.id,
                      imageSrc: undefined,
                      resolvedImageSrc: asset.variants.medium,
                    },
                  }
                : node,
            ),
          )
        })
        .finally(() => {
          migratingLegacyImageNodeIdsRef.current.delete(legacyNode.id)
        })
    }
  }, [nodes])

  useEffect(() => {
    if (!imageViewer) {
      return
    }

    const activeNode = nodes.find((node) => node.id === imageViewer.nodeId)

    if (!activeNode || !isImageNode(activeNode)) {
      setImageViewer(null)
      return
    }

    const imageData = activeNode.data as ImageNodeData
    const nextSrc = imageData.assetId ? imageAssetMap[imageData.assetId]?.variants.full ?? imageData.resolvedImageSrc ?? imageData.imageSrc ?? '' : imageData.resolvedImageSrc ?? imageData.imageSrc ?? ''

    if (!nextSrc) {
      return
    }

    if (imageViewer.src !== nextSrc || imageViewer.title !== imageData.title || imageViewer.assetId !== imageData.assetId) {
      setImageViewer({
        nodeId: activeNode.id,
        assetId: imageData.assetId,
        src: nextSrc,
        title: imageData.title,
      })
    }
  }, [imageAssetMap, imageViewer, nodes])

  useEffect(() => {
    if (!videoViewer) {
      return
    }

    const activeNode = nodes.find((node) => node.id === videoViewer.nodeId)

    if (!activeNode || !isVideoNode(activeNode)) {
      setVideoViewer(null)
      return
    }

    const videoData = activeNode.data as VideoNodeData
    const nextSrc = videoData.assetId ? videoObjectUrlMap[videoData.assetId] ?? '' : videoData.resolvedVideoSrc ?? ''

    if (!nextSrc) {
      setVideoViewer(null)
      return
    }

    const nextPosterSrc = videoAssetMap[videoData.assetId ?? '']?.posterSrc ?? videoData.posterSrc

    if (
      videoViewer.src !== nextSrc ||
      videoViewer.title !== videoData.title ||
      videoViewer.assetId !== videoData.assetId ||
      videoViewer.posterSrc !== nextPosterSrc ||
      videoViewer.duration !== videoData.duration
    ) {
      setVideoViewer({
        nodeId: activeNode.id,
        assetId: videoData.assetId,
        src: nextSrc,
        title: videoData.title,
        posterSrc: nextPosterSrc,
        duration: videoData.duration,
      })
    }
  }, [nodes, videoAssetMap, videoObjectUrlMap, videoViewer])

  useEffect(() => {
    if (!boardViewer) {
      return
    }

    const summary = boardSummaryMap[boardViewer.boardId]

    if (!summary) {
      setBoardViewer(null)
      return
    }

    if (typeof window === 'undefined') {
      return
    }

    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.set('id', boardViewer.boardId)
    nextUrl.searchParams.set('embed', '1')
    nextUrl.searchParams.set('readonly', '1')

    if (boardViewer.title !== summary.title || boardViewer.src !== nextUrl.toString()) {
      setBoardViewer({
        boardId: boardViewer.boardId,
        title: summary.title,
        src: nextUrl.toString(),
      })
    }
  }, [boardSummaryMap, boardViewer])

  const refreshAnytypeStatus = useCallback(async () => {
    try {
      const status = await getAnytypeStatus()
      setAnytypeStatus(status)

      if (status.connected) {
        const spaces = await listAnytypeSpaces()
        setAnytypeSpaces(spaces)
      } else {
        setAnytypeSpaces([])
      }
    } catch (error) {
      setAnytypeStatus(null)
      setAnytypeSpaces([])
      setAnytypeMessage(error instanceof Error ? error.message : 'Anytype bridge 不可用')
    }
  }, [])

  useEffect(() => {
    if (isEmbedMode || isReadonly) {
      return
    }

    void refreshAnytypeStatus()
  }, [isEmbedMode, isReadonly, refreshAnytypeStatus])

  useEffect(() => {
    setNodes((currentNodes) => {
      let changed = false

      const nextNodes = currentNodes.map((node) => {
        if (isGroupNode(node)) {
          return node
        }

        const connectionHint = node.id === connectionPreviewTargetId
        const editableData = node.data as EditableTextNodeData

        if (editableData.connectionHint === connectionHint) {
          return node
        }

        changed = true
        return {
          ...node,
          data: {
            ...editableData,
            connectionHint,
          },
        }
      })

      return changed ? nextNodes : currentNodes
    })
  }, [connectionPreviewTargetId])

  useEffect(() => {
    setNodes((currentNodes) => {
      let changed = false

      const nextNodes = currentNodes.map((node) => {
        if (!isImageNode(node)) {
          return node
        }

        const imageData = node.data as ImageNodeData
        const imageAsset = imageData.assetId ? imageAssetMap[imageData.assetId] : null
        const nodeSize = getNodeSize(node)
        const nextRenderVariant = chooseImageVariant(nodeSize.width, nodeSize.height, viewportSnapshot.zoom, {
          interactive: activeImageInteractionNodeId === node.id,
          viewer: imageViewer?.nodeId === node.id,
        })
        const nextResolvedImageSrc = imageAsset?.variants[nextRenderVariant] ?? imageData.imageSrc
        const nextAssetStatus = imageData.assetId ? (imageAsset ? 'ready' : 'loading') : imageData.imageSrc ? 'ready' : 'missing'
        const nextActiveTool = activeImageTool?.nodeId === node.id ? activeImageTool.mode : null
        const nextConnectionHint = node.id === connectionPreviewTargetId

        if (
          imageData.resolvedImageSrc === nextResolvedImageSrc &&
          imageData.renderVariant === nextRenderVariant &&
          imageData.assetStatus === nextAssetStatus &&
          imageData.activeTool === nextActiveTool &&
          imageData.connectionHint === nextConnectionHint
        ) {
          return node
        }

        changed = true

        return {
          ...node,
          data: {
            ...imageData,
            resolvedImageSrc: nextResolvedImageSrc,
            renderVariant: nextRenderVariant,
            assetStatus: nextAssetStatus,
            activeTool: nextActiveTool,
            connectionHint: nextConnectionHint,
          },
        }
      })

      return changed ? nextNodes : currentNodes
    })
  }, [activeImageInteractionNodeId, activeImageTool, connectionPreviewTargetId, imageAssetMap, imageViewer?.nodeId, viewportSnapshot.zoom])

  useEffect(() => {
    setNodes((currentNodes) => {
      let changed = false

      const nextNodes = currentNodes.map((node) => {
        if (!isVideoNode(node)) {
          return node
        }

        const videoData = node.data as VideoNodeData
        const videoAsset = videoData.assetId ? videoAssetMap[videoData.assetId] : null
        const nextPosterSrc = videoAsset?.posterSrc ?? videoData.posterSrc
        const nextResolvedVideoSrc = videoData.assetId ? videoObjectUrlMap[videoData.assetId] : videoData.resolvedVideoSrc
        const nextConnectionHint = node.id === connectionPreviewTargetId
        const nextAutoplayEnabled = autoplayVideoNodeIds.has(node.id)

        if (
          videoData.posterSrc === nextPosterSrc &&
          videoData.resolvedVideoSrc === nextResolvedVideoSrc &&
          videoData.connectionHint === nextConnectionHint &&
          videoData.autoplayEnabled === nextAutoplayEnabled
        ) {
          return node
        }

        changed = true

        return {
          ...node,
          data: {
            ...videoData,
            posterSrc: nextPosterSrc,
            resolvedVideoSrc: nextResolvedVideoSrc,
            connectionHint: nextConnectionHint,
            autoplayEnabled: nextAutoplayEnabled,
          },
        }
      })

      return changed ? nextNodes : currentNodes
    })
  }, [autoplayVideoNodeIds, connectionPreviewTargetId, videoAssetMap, videoObjectUrlMap])

  const collapsedDescendantNodeIds = useMemo(() => getCollapsedDescendantNodeIds(nodes), [nodes])

  const renderedNodes = useMemo(
    () =>
      nodes.map((node) =>
        collapsedDescendantNodeIds.has(node.id)
          ? {
              ...node,
              hidden: true,
              selected: false,
            }
          : node.hidden
            ? {
                ...node,
                hidden: false,
              }
            : node,
      ),
    [collapsedDescendantNodeIds, nodes],
  )

  const renderedEdges = useMemo(
      () =>
        edges.map((edge) =>
          collapsedDescendantNodeIds.has(edge.source) || collapsedDescendantNodeIds.has(edge.target)
            ? {
                ...edge,
                hidden: true,
                selected: false,
                interactionWidth: 24,
                zIndex: groupedEdgeZIndex,
              }
            : edge.hidden
              ? {
                  ...edge,
                  hidden: false,
                  interactionWidth: 24,
                  zIndex: groupedEdgeZIndex,
                }
              : {
                  ...edge,
                  interactionWidth: 24,
                  zIndex: groupedEdgeZIndex,
                },
        ),
    [collapsedDescendantNodeIds, edges],
  )

  useEffect(() => {
    if (!activeImageTool) {
      return
    }

    const activeNode = nodes.find((node) => node.id === activeImageTool.nodeId)

    if (!activeNode || !isImageNode(activeNode) || !selectedNodeIds.includes(activeImageTool.nodeId)) {
      setActiveImageTool(null)
    }
  }, [activeImageTool, nodes, selectedNodeIds])

  function restoreSnapshot(snapshot: FlowSnapshot) {
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    setBoardTitle(snapshot.title)
    setCanvasColor(snapshot.canvasColor)
    setNodes(attachNodeHandlers(snapshot.nodes, editorHandlers))
    setEdges(snapshot.edges)
    setViewportSnapshot(snapshot.viewport)
    setSelectedNodeIds([])
    setSelectedEdgeIds([])
    setActiveImageTool(null)
    setImageViewer(null)
    setVideoViewer(null)
    window.requestAnimationFrame(() => {
      void reactFlow.setViewport(snapshot.viewport, { duration: 0 })
    })
  }

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((currentNodes) =>
      attachNodeHandlers(
        applyNodeChanges(changes, toStoredNodes(currentNodes)) as Array<Node<StoredNodeData>>,
        editorHandlers,
      ),
    )
  }, [attachNodeHandlers, editorHandlers, toStoredNodes])

  const handleEdgesChange = useCallback((changes: EdgeChange[]) => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    setEdges((currentEdges) => applyEdgeChanges(changes, currentEdges))
  }, [isReadonly])

  const handleSelectionChange = useCallback((params: OnSelectionChangeParams) => {
    setSelectedNodeIds(params.nodes.map((node) => node.id))
    setSelectedEdgeIds(params.edges.map((edge) => edge.id))
  }, [])

  const handleConnect = useCallback((connection: Connection) => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    pushHistory()
    setEdges((currentEdges) => addEdge({ ...defaultEdgeOptions, ...connection }, currentEdges))
  }, [isReadonly, pushHistory])

  const handleReconnect = useCallback((oldEdge: Edge, newConnection: Connection) => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    pushHistory()
    setEdges((currentEdges) => reconnectEdge(oldEdge, { ...defaultEdgeOptions, ...newConnection }, currentEdges))
  }, [isReadonly, pushHistory])

  const handleEdgeClick = useCallback((event: ReactMouseEvent, edge: Edge) => {
    if (isReadonly) {
      return
    }

    event.stopPropagation()
    edgeToolbarClickAnchorRef.current = {
      edgeId: edge.id,
      flowPosition: reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      }),
    }
    setEdgeToolbar({
      edgeId: edge.id,
      left: event.clientX,
      top: event.clientY - 14,
    })
  }, [isReadonly, reactFlow])

  const handleEdgeTypeChange = useCallback((edgeId: string, nextType: 'default' | 'smoothstep' | 'straight') => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    pushHistory()
    setEdges((currentEdges) =>
      currentEdges.map((edge) =>
        edge.id === edgeId
          ? {
              ...edge,
              type: nextType,
            }
          : edge,
      ),
    )
  }, [isReadonly, pushHistory])

  const handleDeleteEdge = useCallback((edgeId: string) => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    pushHistory()
    setEdges((currentEdges) => currentEdges.filter((edge) => edge.id !== edgeId))
    setSelectedEdgeIds((currentIds) => currentIds.filter((currentId) => currentId !== edgeId))
    setEdgeToolbar(null)
  }, [isReadonly, pushHistory])

  const handleConnectStart = useCallback((_: React.MouseEvent | React.TouchEvent, params: OnConnectStartParams) => {
    connectStartRef.current = {
      nodeId: params.nodeId ?? '',
      handleType: params.handleType,
      handleId: params.handleId,
    }
    setConnectionPreviewTargetId(null)
  }, [])

  const onConnectionPointerMove = useEffectEvent((event: MouseEvent | TouchEvent) => {
    const startConfig = connectStartRef.current

    if (
      !startConfig ||
      startConfig.handleType !== 'source' ||
      !reactFlow.viewportInitialized
    ) {
      setConnectionPreviewTargetId((currentId) => (currentId ? null : currentId))
      return
    }

    const clientPosition = getEventClientPosition(event)

    if (!clientPosition) {
      return
    }

    const pointerPosition = reactFlow.screenToFlowPosition(clientPosition)
    const nearbyTarget = getNearbyConnectionTarget({
      point: pointerPosition,
      nodes: renderedNodes,
      sourceNodeId: startConfig.nodeId,
    })

    setConnectionPreviewTargetId((currentId) => {
      const nextId = nearbyTarget?.nodeId ?? null
      return currentId === nextId ? currentId : nextId
    })
  })

  useEffect(() => {
    if (isReadonly) {
      return
    }

    function handleMouseMove(event: MouseEvent) {
      onConnectionPointerMove(event)
    }

    function handleTouchMove(event: TouchEvent) {
      onConnectionPointerMove(event)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('touchmove', handleTouchMove)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('touchmove', handleTouchMove)
    }
  }, [isReadonly])

  const handleConnectEnd = useCallback((event: MouseEvent | TouchEvent) => {
    if (isReadonly) {
      connectStartRef.current = null
      setConnectionPreviewTargetId(null)
      return
    }

    const startConfig = connectStartRef.current
    connectStartRef.current = null
    setConnectionPreviewTargetId(null)

    if (!startConfig || startConfig.handleType !== 'source') {
      return
    }

    const targetElement = event.target instanceof Element ? event.target : null
    const droppedHandle = targetElement?.closest('.react-flow__handle')
    const droppedHandleId = droppedHandle instanceof HTMLElement ? droppedHandle.dataset.handleid : undefined
    const droppedNodeId = droppedHandle instanceof HTMLElement ? droppedHandle.dataset.nodeid : undefined
    const clientPosition = getEventClientPosition(event)
    const sourceNode = renderedNodes.find((node) => node.id === startConfig.nodeId) ?? nodes.find((node) => node.id === startConfig.nodeId)
    const pointerPosition =
      clientPosition && reactFlow.viewportInitialized
        ? reactFlow.screenToFlowPosition(clientPosition)
        : null

    if (
      droppedHandle instanceof HTMLElement &&
      droppedHandle.classList.contains('source') &&
      droppedNodeId &&
      droppedNodeId !== startConfig.nodeId
    ) {
      pushHistory()
      setEdges((currentEdges) =>
        addEdge(
          {
            ...defaultEdgeOptions,
            id: `${startConfig.nodeId}-${droppedNodeId}-${nanoid(4)}`,
            source: startConfig.nodeId,
            sourceHandle: startConfig.handleId ?? undefined,
            target: droppedNodeId,
            targetHandle: getTargetHandleFromHandleId(droppedHandleId),
          },
          currentEdges,
        ),
      )
      setSelectedEdgeIds([])
      return
    }

    const nearbyTarget =
      pointerPosition
        ? getNearbyConnectionTarget({
            point: pointerPosition,
            nodes: renderedNodes,
            sourceNodeId: startConfig.nodeId,
          })
        : null

    if (nearbyTarget) {
      pushHistory()
      setEdges((currentEdges) =>
        addEdge(
          {
            ...defaultEdgeOptions,
            id: `${startConfig.nodeId}-${nearbyTarget.nodeId}-${nanoid(4)}`,
            source: startConfig.nodeId,
            sourceHandle: startConfig.handleId ?? undefined,
            target: nearbyTarget.nodeId,
            targetHandle: nearbyTarget.targetHandle,
          },
          currentEdges,
        ),
      )
      setSelectedNodeIds([])
      setSelectedEdgeIds([])
      return
    }

    const droppedOnPane = targetElement?.closest('.react-flow__pane')

    if (!droppedOnPane) {
      return
    }

    const basePosition = getNewNodePositionFromConnection({
      handleId: startConfig.handleId,
      sourceNode,
      pointerPosition,
    })
    const nextNodeId = nanoid(8)
    const targetHandle = getOppositeTargetHandle(startConfig.handleId)
    const sourceParentNode =
      sourceNode?.parentNode
        ? nodes.find((node) => node.id === sourceNode.parentNode && isGroupNode(node))
        : undefined
    const nextNodeSize = { width: defaultNodeWidth, height: defaultNodeHeight }
    const nodeMap = new Map(nodes.map((node) => [node.id, node]))
    const nextNodeParentId = sourceParentNode?.id
    const nextNodePosition =
      sourceParentNode
        ? getChildNodePlacement({
            parentNode: sourceParentNode,
            absolutePosition: basePosition,
            nodeSize: nextNodeSize,
            nodeMap,
          })
        : basePosition

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          {
            id: nextNodeId,
            type: 'editableText',
            position: nextNodePosition,
            parentNode: nextNodeParentId,
            extent: nextNodeParentId ? ('parent' as const) : undefined,
            expandParent: nextNodeParentId ? true : undefined,
            zIndex: nextNodeParentId ? groupedChildZIndex : undefined,
            selected: true,
            data: createNodeData(),
          },
        ],
        editorHandlers,
      ),
    )

    setEdges((currentEdges) =>
      addEdge(
        {
          ...defaultEdgeOptions,
          id: `${startConfig.nodeId}-${nextNodeId}`,
          source: startConfig.nodeId,
          sourceHandle: startConfig.handleId ?? undefined,
          target: nextNodeId,
          targetHandle,
        },
        currentEdges,
      ),
    )
    setSelectedNodeIds([nextNodeId])
    setSelectedEdgeIds([])
  }, [attachNodeHandlers, editorHandlers, isReadonly, nodes, pushHistory, reactFlow, renderedNodes, toStoredNodes])

  function handleAddNode() {
    if (isReadonly) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const bounds = canvasRef.current?.getBoundingClientRect()
    const fallbackPosition = {
      x: 200 + nodes.length * 26,
      y: 160 + nodes.length * 22,
    }
    const centeredPosition =
      bounds && reactFlow.viewportInitialized
        ? reactFlow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
          })
        : fallbackPosition
    const nodeId = nanoid(8)

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes),
          {
            id: nodeId,
            type: 'editableText',
            position: centeredPosition,
            selected: true,
            data: createNodeData(),
          },
        ],
        editorHandlers,
      ),
    )
    setSelectedNodeIds([nodeId])
    setSelectedEdgeIds([])
  }

  const insertBoardReferenceNode = useCallback((summary: StoredFlowSummary, position: XYPosition) => {
    if (isReadonly || summary.id === flowId) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const nodeId = nanoid(8)

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          {
            id: nodeId,
            type: 'boardReference',
            position,
            selected: true,
            data: createStoredBoardNodeData(summary.id, summary.title, summary.canvasColor),
            style: {
              width: 264,
              height: 186,
            },
          },
        ],
        editorHandlers,
      ),
    )

    setSelectedNodeIds([nodeId])
    setSelectedEdgeIds([])
  }, [attachNodeHandlers, editorHandlers, flowId, isReadonly, pushHistory, toStoredNodes])

  const insertImageNodes = useCallback((images: ClipboardImagePayload[]) => {
    if (isReadonly || images.length === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const bounds = canvasRef.current?.getBoundingClientRect()
    const viewportCenter =
      bounds && reactFlow.viewportInitialized
        ? reactFlow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
          })
        : { x: 240, y: 180 }

    const createdNodeIds: string[] = []

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          ...images.map((image, index) => {
            const nodeId = nanoid(8)
            const size = fitImageNodeSize(image.naturalWidth, image.naturalHeight)
            createdNodeIds.push(nodeId)

            return {
              id: nodeId,
              type: 'imageNode',
              position: {
                x: viewportCenter.x + index * 36,
                y: viewportCenter.y + index * 30,
              },
              style: {
                width: size.width,
                height: size.height,
              },
              selected: true,
              data: image.assetId
                ? createStoredImageNodeData(image.assetId, image.naturalWidth, image.naturalHeight, image.title)
                : {
                    title: image.title,
                    imageSrc: image.imageSrc,
                    naturalWidth: image.naturalWidth,
                    naturalHeight: image.naturalHeight,
                    overlayStrokes: [],
                  },
            }
          }),
        ],
        editorHandlers,
      ),
    )

    setSelectedNodeIds(createdNodeIds)
    setSelectedEdgeIds([])
  }, [attachNodeHandlers, editorHandlers, isReadonly, pushHistory, reactFlow, toStoredNodes])

  const insertVideoNodes = useCallback((videos: ClipboardVideoPayload[], basePosition?: XYPosition) => {
    if (isReadonly || videos.length === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const bounds = canvasRef.current?.getBoundingClientRect()
    const viewportCenter =
      basePosition ??
      (bounds && reactFlow.viewportInitialized
        ? reactFlow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
          })
        : { x: 320, y: 220 })

    const createdNodeIds: string[] = []

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          ...videos.map((video, index) => {
            const nodeId = nanoid(8)
            const size = fitVideoNodeSize(video.naturalWidth, video.naturalHeight)
            createdNodeIds.push(nodeId)

            return {
              id: nodeId,
              type: 'videoNode',
              position: {
                x: viewportCenter.x + index * 40,
                y: viewportCenter.y + index * 34,
              },
              style: {
                width: size.width,
                height: size.height,
              },
              selected: true,
              data: createStoredVideoNodeData(
                video.assetId,
                video.posterSrc,
                video.naturalWidth,
                video.naturalHeight,
                video.duration,
                video.title,
              ),
            }
          }),
        ],
        editorHandlers,
      ),
    )

    setSelectedNodeIds(createdNodeIds)
    setSelectedEdgeIds([])
  }, [attachNodeHandlers, editorHandlers, isReadonly, pushHistory, reactFlow, toStoredNodes])

  const importVideoFiles = useCallback(async (files: File[], basePosition?: XYPosition) => {
    if (isReadonly) {
      return
    }

    const candidateFiles = pickImportableVideoFiles(files)

    if (candidateFiles.length === 0) {
      setLocalFileMessage('没有检测到可导入的视频文件')
      return
    }

    const batchSignature = candidateFiles
      .map((file) => `${file.name}:${file.size}:${file.lastModified}`)
      .sort()
      .join('|')
    const now = Date.now()

    if (
      recentVideoImportRef.current &&
      recentVideoImportRef.current.signature === batchSignature &&
      now - recentVideoImportRef.current.timestamp < 1200
    ) {
      return
    }

    recentVideoImportRef.current = {
      signature: batchSignature,
      timestamp: now,
    }

    const settledResults = await Promise.allSettled(
      candidateFiles.map((file, index) => createDroppedVideoAsset(file, index)),
    )

    const successfulVideos = settledResults
      .filter((result): result is PromiseFulfilledResult<ClipboardVideoPayload> => result.status === 'fulfilled')
      .map((result) => result.value)

    if (successfulVideos.length > 0) {
      insertVideoNodes(successfulVideos, basePosition)
      setLocalFileMessage(`已导入 ${successfulVideos.length} 个视频节点`)
      return
    }

    const firstFailure = settledResults.find((result) => result.status === 'rejected')
    setLocalFileMessage(
      firstFailure && firstFailure.status === 'rejected' && firstFailure.reason instanceof Error
        ? firstFailure.reason.message
        : '视频导入失败',
    )
  }, [insertVideoNodes, isReadonly])

  const handleCanvasDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (isReadonly) {
      return
    }

    const hasBoardPayload = event.dataTransfer.types.includes(boardDragMimeType)
    const hasVideoPayload = getVideoDragPayload(event.dataTransfer.items, event.dataTransfer.files).length > 0

    if (!hasBoardPayload && !hasVideoPayload) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, [isReadonly])

  const handleCanvasDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (isReadonly) {
      return
    }

    const rawDroppedFiles = getDroppedFiles(event.dataTransfer.items, event.dataTransfer.files)
    const droppedFiles = getVideoDragPayload(event.dataTransfer.items, event.dataTransfer.files)
    const candidateFiles = droppedFiles.length > 0 ? droppedFiles : rawDroppedFiles
    const droppedBoardId = event.dataTransfer.getData(boardDragMimeType)

    if (!droppedBoardId && candidateFiles.length === 0) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (candidateFiles.length > 0) {
      const dropSignature = candidateFiles
        .map((file) => `${file.name}:${file.size}:${file.lastModified}`)
        .sort()
        .join('|')
      const now = Date.now()

      if (
        recentCanvasDropRef.current &&
        recentCanvasDropRef.current.signature === dropSignature &&
        now - recentCanvasDropRef.current.timestamp < 1200
      ) {
        return
      }

      recentCanvasDropRef.current = {
        signature: dropSignature,
        timestamp: now,
      }

      const dropPosition = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      })

      void importVideoFiles(candidateFiles, dropPosition)
    }

    if (!droppedBoardId) {
      return
    }

    const summary = boardSummaryMap[droppedBoardId]

    if (!summary || summary.id === flowId) {
      return
    }

    const nextPosition = reactFlow.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    })

    insertBoardReferenceNode(summary, nextPosition)
  }, [boardSummaryMap, flowId, importVideoFiles, insertBoardReferenceNode, isReadonly, reactFlow])

  const handleWindowFileDragOver = useEffectEvent((event: DragEvent) => {
    if (isReadonly) {
      return
    }

    const dataTransfer = event.dataTransfer
    const canvasBounds = canvasRef.current?.getBoundingClientRect()

    if (!dataTransfer || !canvasBounds || !Array.from(dataTransfer.types).includes('Files')) {
      return
    }

    const isInsideCanvas =
      event.clientX >= canvasBounds.left &&
      event.clientX <= canvasBounds.right &&
      event.clientY >= canvasBounds.top &&
      event.clientY <= canvasBounds.bottom

    if (!isInsideCanvas) {
      return
    }

    event.preventDefault()
    dataTransfer.dropEffect = 'copy'
  })

  const handleWindowFileDrop = useEffectEvent((event: DragEvent) => {
    if (isReadonly) {
      return
    }

    const dataTransfer = event.dataTransfer
    const canvasBounds = canvasRef.current?.getBoundingClientRect()

    if (!dataTransfer || !canvasBounds || !Array.from(dataTransfer.types).includes('Files')) {
      return
    }

    const isInsideCanvas =
      event.clientX >= canvasBounds.left &&
      event.clientX <= canvasBounds.right &&
      event.clientY >= canvasBounds.top &&
      event.clientY <= canvasBounds.bottom

    if (!isInsideCanvas) {
      return
    }

    event.preventDefault()
  })

  useEffect(() => {
    const handleDragOver = (event: DragEvent) => {
      handleWindowFileDragOver(event)
    }
    const handleDrop = (event: DragEvent) => {
      handleWindowFileDrop(event)
    }

    window.addEventListener('dragover', handleDragOver, true)
    window.addEventListener('drop', handleDrop, true)

    return () => {
      window.removeEventListener('dragover', handleDragOver, true)
      window.removeEventListener('drop', handleDrop, true)
    }
  }, [])

  function handleGroupSelection() {
    if (isReadonly || selectedNodeIds.length < 2) {
      return
    }

    const selectedSet = new Set(selectedNodeIds)
    const selectedNodes = nodes.filter((node) => selectedSet.has(node.id) && isEditableNode(node))

    if (selectedNodes.length < 2) {
      return
    }

    const parentNodeId = selectedNodes[0]?.parentNode ?? undefined

    if (!selectedNodes.every((node) => node.parentNode === parentNodeId)) {
      return
    }

    const selectedIdSet = new Set(selectedNodes.map((node) => node.id))

    if (selectedNodes.some((node) => node.parentNode && selectedIdSet.has(node.parentNode))) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const nodeMap = new Map(nodes.map((node) => [node.id, node]))
    const parentNode = parentNodeId ? nodeMap.get(parentNodeId) : null
    const parentAbsolutePosition = parentNode ? getAbsoluteNodePosition(parentNode, nodeMap) : { x: 0, y: 0 }
    const absoluteSelectedNodes = selectedNodes.map((node) => ({
      node,
      absolutePosition: getAbsoluteNodePosition(node, nodeMap),
      size: getNodeSize(node),
    }))
    const absoluteBounds = absoluteSelectedNodes.reduce(
      (bounds, entry) => ({
        minX: Math.min(bounds.minX, entry.absolutePosition.x),
        minY: Math.min(bounds.minY, entry.absolutePosition.y),
        maxX: Math.max(bounds.maxX, entry.absolutePosition.x + entry.size.width),
        maxY: Math.max(bounds.maxY, entry.absolutePosition.y + entry.size.height),
      }),
      {
        minX: Number.POSITIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      },
    )
    const groupAbsolutePosition = {
      x: absoluteBounds.minX - groupPaddingX,
      y: absoluteBounds.minY - groupPaddingTop,
    }
    const groupWidth = Math.max(220, absoluteBounds.maxX - absoluteBounds.minX + groupPaddingX * 2)
    const groupHeight = Math.max(180, absoluteBounds.maxY - absoluteBounds.minY + groupPaddingTop + groupPaddingBottom)
    const nextGroupId = nanoid(8)
    const nextGroupNode: Node<StoredNodeData> = {
      id: nextGroupId,
      type: 'groupFrame',
      position: {
        x: groupAbsolutePosition.x - parentAbsolutePosition.x,
        y: groupAbsolutePosition.y - parentAbsolutePosition.y,
      },
      parentNode: parentNodeId,
      data: createGroupData(),
      selected: true,
      draggable: true,
      selectable: true,
      connectable: false,
      zIndex: groupFrameZIndex,
      style: {
        width: groupWidth,
        height: groupHeight,
      },
    }

    const nextNodes = toStoredNodes(nodes).map((node) => {
      if (!selectedSet.has(node.id)) {
        return {
          ...node,
          selected: false,
        }
      }

      const absolutePosition = getAbsoluteNodePosition(node, nodeMap)

      return {
        ...node,
        parentNode: nextGroupId,
        extent: 'parent' as const,
        expandParent: true,
        zIndex: groupedChildZIndex,
        selected: false,
        position: {
          x: absolutePosition.x - groupAbsolutePosition.x,
          y: absolutePosition.y - groupAbsolutePosition.y,
        },
      }
    })

    setNodes(
      attachNodeHandlers(
        [...nextNodes, nextGroupNode],
        editorHandlers,
      ),
    )
    setSelectedNodeIds([nextGroupId])
    setSelectedEdgeIds([])
  }

  function handleUngroupSelection() {
    if (isReadonly || selectedNodeIds.length === 0) {
      return
    }

    const selectedSet = new Set(selectedNodeIds)
    const groupIds = new Set(
      nodes
        .filter((node) => selectedSet.has(node.id) && isGroupNode(node))
        .map((node) => node.id),
    )

    if (groupIds.size === 0) {
      const parentGroupIds = new Set(
        nodes
          .filter((node) => selectedSet.has(node.id) && node.parentNode)
          .map((node) => node.parentNode)
          .filter((value): value is string => !!value && nodes.some((node) => node.id === value && isGroupNode(node))),
      )

      parentGroupIds.forEach((groupId) => groupIds.add(groupId))
    }

    if (groupIds.size === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const nodeMap = new Map(nodes.map((node) => [node.id, node]))
    const groupIdSet = new Set(groupIds)
    const releasedNodeIds: string[] = []
    const nextNodes = toStoredNodes(nodes)
      .filter((node) => !groupIdSet.has(node.id))
      .map((node) => {
        if (!node.parentNode || !groupIdSet.has(node.parentNode)) {
          return {
            ...node,
            selected: false,
          }
        }

        const absolutePosition = getAbsoluteNodePosition(node, nodeMap)
        releasedNodeIds.push(node.id)

        return {
          ...node,
          parentNode: undefined,
          extent: undefined,
          expandParent: undefined,
          zIndex: undefined,
          selected: true,
          position: absolutePosition,
        }
      })

    setNodes(attachNodeHandlers(nextNodes, editorHandlers))
    setSelectedNodeIds(releasedNodeIds)
    setSelectedEdgeIds([])
  }

  function handleDuplicateSelection() {
    if (isReadonly || selectedNodeIds.length === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const selectedSet = new Set(selectedNodeIds)
    const duplicatedIds: string[] = []

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          ...toStoredNodes(currentNodes)
            .filter((node) => selectedSet.has(node.id) && isEditableNode(node) && !node.parentNode)
            .map((node) => {
              const nextId = nanoid(8)
              duplicatedIds.push(nextId)
              return {
                ...node,
                id: nextId,
                position: {
                  x: node.position.x + 48,
                  y: node.position.y + 48,
                },
                selected: true,
              }
            }),
        ],
        editorHandlers,
      ),
    )

    setSelectedNodeIds(duplicatedIds)
    setSelectedEdgeIds([])
  }

  function handleDeleteSelection() {
    if (isReadonly || (selectedNodeIds.length === 0 && selectedEdgeIds.length === 0)) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const selectedNodeSet = collectDescendantNodeIds(selectedNodeIds, nodes)
    const selectedEdgeSet = new Set(selectedEdgeIds)

    setNodes((currentNodes) => currentNodes.filter((node) => !selectedNodeSet.has(node.id)))
    setEdges((currentEdges) =>
      currentEdges.filter(
        (edge) =>
          !selectedEdgeSet.has(edge.id) &&
          !selectedNodeSet.has(edge.source) &&
          !selectedNodeSet.has(edge.target),
      ),
    )
    setSelectedNodeIds([])
    setSelectedEdgeIds([])
    setEdgeToolbar(null)
  }

  function handleApplyTone(tone: NodeTone) {
    if (isReadonly || selectedNodeIds.length === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    const selectedSet = new Set(selectedNodeIds)

    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        selectedSet.has(node.id) && isTextNode(node)
          ? {
              ...node,
              data: {
                ...node.data,
                tone,
              },
            }
          : node,
      ),
    )
  }

  function handleUndo() {
    if (pastSnapshots.length === 0) {
      return
    }

    const previousSnapshot = pastSnapshots[pastSnapshots.length - 1]
    const currentSnapshot = snapshotFromCurrentState()

    setPastSnapshots((currentHistory) => currentHistory.slice(0, -1))
    setFutureSnapshots((currentHistory) => [...currentHistory, currentSnapshot])
    restoreSnapshot(previousSnapshot)
    setEdgeToolbar(null)
  }

  function handleRedo() {
    if (futureSnapshots.length === 0) {
      return
    }

    const nextSnapshot = futureSnapshots[futureSnapshots.length - 1]
    const currentSnapshot = snapshotFromCurrentState()

    setFutureSnapshots((currentHistory) => currentHistory.slice(0, -1))
    setPastSnapshots((currentHistory) => [...currentHistory, currentSnapshot])
    restoreSnapshot(nextSnapshot)
    setEdgeToolbar(null)
  }

  const buildDocument = useCallback((updatedAt = new Date().toISOString()): StoredFlowDocument => ({
    id: flowId,
    title: boardTitle.trim() || initialDocument.title,
    updatedAt,
    canvasColor,
    nodes: toStoredNodes(nodes),
    edges,
    viewport: viewportSnapshot,
  }), [boardTitle, canvasColor, edges, flowId, initialDocument.title, nodes, toStoredNodes, viewportSnapshot])

  const buildPortableFlowFile = useCallback(async (document: StoredFlowDocument): Promise<PortableFlowFile> => ({
    format: 'role-flow-file-v2',
    document,
    assets: await exportImageAssetBundle(collectDocumentImageAssetIds(document)),
    videoAssets: await exportVideoAssetBundle(collectDocumentVideoAssetIds(document)),
  }), [])

  const resolveWorkspaceFileHandle = useCallback(async (
    directoryHandle: FileSystemDirectoryHandle,
    document: StoredFlowDocument,
  ) => {
    return directoryHandle.getFileHandle(getSuggestedFlowFileName(document), { create: true })
  }, [])

  useEffect(() => {
    if (isReadonly || localFileHandle || !workspaceDirectoryHandle || autoCreatedWorkspaceFileRef.current === flowId) {
      return
    }

    let cancelled = false
    const directoryHandle = workspaceDirectoryHandle

    async function ensureWorkspaceFileExists() {
      const document = buildDocument()

      try {
        if (!(await canWriteToDirectoryHandle(directoryHandle))) {
          return
        }

        const fileHandle = await resolveWorkspaceFileHandle(directoryHandle, document)

        if (cancelled) {
          return
        }

        const payload = JSON.stringify(await buildPortableFlowFile(document), null, 2)
        await writeDocumentToHandle(fileHandle, payload)
        await setLocalFlowFileHandle(flowId, fileHandle)

        if (cancelled) {
          return
        }

        autoCreatedWorkspaceFileRef.current = flowId
        setLocalFileHandleState(fileHandle)

        try {
          const file = await fileHandle.getFile()
          setLocalFileName(file.name)
          setLocalFilePathLabel(buildLinkedFileLabel(file.name, directoryHandle.name))
        } catch {
          const fallbackName = getSuggestedFlowFileName(document)
          setLocalFileName(fallbackName)
          setLocalFilePathLabel(buildLinkedFileLabel(fallbackName, directoryHandle.name))
        }
      } catch {
        autoCreatedWorkspaceFileRef.current = null
      }
    }

    void ensureWorkspaceFileExists()

    return () => {
      cancelled = true
    }
  }, [buildDocument, buildPortableFlowFile, flowId, isReadonly, localFileHandle, resolveWorkspaceFileHandle, workspaceDirectoryHandle])

  const persistDocument = useCallback((document: StoredFlowDocument) => {
    const saveMode: 'manual' | 'auto' = 'manual'
    writeFlowDocument(document)
    lastPersistedSignatureRef.current = getDocumentSignature(document)
    hasUnsavedChangesRef.current = false
    setLastSavedAt(document.updatedAt)
    setLastSaveMode(saveMode)
    onDocumentPersist?.(document)
  }, [onDocumentPersist])

  const persistDocumentWithMode = useCallback((document: StoredFlowDocument, saveMode: 'manual' | 'auto') => {
    writeFlowDocument(document)
    lastPersistedSignatureRef.current = getDocumentSignature(document)
    hasUnsavedChangesRef.current = false
    setLastSavedAt(document.updatedAt)
    setLastSaveMode(saveMode)
    onDocumentPersist?.(document)
  }, [onDocumentPersist])

  async function generatePngDataUrl() {
    if (!canvasRef.current) {
      return null
    }

    return toPng(canvasRef.current, {
      backgroundColor: activeCanvasColor.exportColor,
      cacheBust: true,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) {
          return true
        }

        return !(
          node.classList.contains('react-flow__controls') ||
          node.classList.contains('react-flow__minimap') ||
          node.classList.contains('flow-dock')
        )
      },
      pixelRatio: 2,
    })
  }

  async function exportPngFile(filename = `${flowId}.png`) {
    const pngUrl = await generatePngDataUrl()

    if (!pngUrl) {
      return null
    }

    downloadFile(pngUrl, filename)
    return pngUrl
  }

  async function copyToClipboard(value: string) {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Ignore clipboard errors to avoid blocking the editor.
    }
  }

  function updateAnytypeBinding(nextBinding: AnytypeFlowBinding) {
    setAnytypeBinding(nextBinding)
    writeAnytypeFlowBinding(flowId, nextBinding)
  }

  async function handleAnytypeConnect() {
    setAnytypeBusy(true)
    setAnytypeMessage('')

    try {
      const { challengeId } = await startAnytypeAuth()
      const code = window.prompt('请查看 Anytype 桌面端里的 4 位授权码，然后输入到这里。')

      if (!code) {
        setAnytypeMessage('已取消 Anytype 授权。')
        return
      }

      await completeAnytypeAuth(challengeId, code.trim())
      await refreshAnytypeStatus()
      setAnytypeMessage('Anytype 已连接，现在可以选择空间并开启自动同步。')
    } catch (error) {
      setAnytypeMessage(error instanceof Error ? error.message : 'Anytype 授权失败')
    } finally {
      setAnytypeBusy(false)
    }
  }

  async function handleAnytypeSync(document: StoredFlowDocument, previewImageDataUrl?: string | null) {
    if (!anytypeBinding.spaceId) {
      throw new Error('请先选择一个 Anytype space。')
    }

    const result = await syncFlowToAnytype({
      flowId,
      title: document.title,
      directUrl,
      embedUrl: editableEmbedUrl,
      previewImageDataUrl: previewImageDataUrl ?? undefined,
      spaceId: anytypeBinding.spaceId,
      objectId: anytypeBinding.objectId,
      document,
    })

    updateAnytypeBinding({
      ...anytypeBinding,
      syncEnabled: true,
      spaceId: result.spaceId,
      objectId: result.objectId,
      lastSyncedAt: result.syncedAt,
    })

    setAnytypeMessage('已同步到 Anytype，对象中包含继续编辑链接和最新 JSON。')
  }

  async function handleManualAnytypeSync() {
    setAnytypeBusy(true)
    setAnytypeMessage('')

    try {
      const document = buildDocument()
      persistDocument(document)
      const previewImageDataUrl = await generatePngDataUrl()
      await handleAnytypeSync(document, previewImageDataUrl)
    } catch (error) {
      setAnytypeMessage(error instanceof Error ? error.message : '同步到 Anytype 失败')
    } finally {
      setAnytypeBusy(false)
    }
  }

  async function handleSave() {
    if (isReadonly) {
      return
    }

    setIsSaving(true)

    try {
      const document = buildDocument()
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }
      await persistFlowToLinkedFile({
        mode: 'manual',
      })

      let previewImageDataUrl: string | null = null
      if (anytypeBinding.syncEnabled && anytypeStatus?.connected) {
        try {
          previewImageDataUrl = await generatePngDataUrl()
          await handleAnytypeSync(document, previewImageDataUrl)
        } catch (error) {
          setAnytypeMessage(error instanceof Error ? error.message : '同步到 Anytype 失败')
        }
      }
    } finally {
      setIsSaving(false)
    }
  }

  function handleExportJson() {
    downloadJson(buildDocument())
  }

  async function canWriteToFileHandle(handle: FileSystemFileHandle) {
    try {
      const permissionHandle = handle as FileSystemFileHandle & {
        queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
        requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
      }
      const permissionState = await permissionHandle.queryPermission?.({ mode: 'readwrite' })

      if (permissionState === 'granted') {
        return true
      }

      const nextPermissionState = await permissionHandle.requestPermission?.({ mode: 'readwrite' })
      return nextPermissionState === 'granted'
    } catch {
      return false
    }
  }

  async function canWriteToDirectoryHandle(handle: FileSystemDirectoryHandle) {
    try {
      const permissionHandle = handle as FileSystemDirectoryHandle & {
        queryPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
        requestPermission?: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
      }
      const permissionState = await permissionHandle.queryPermission?.({ mode: 'readwrite' })

      if (permissionState === 'granted') {
        return true
      }

      const nextPermissionState = await permissionHandle.requestPermission?.({ mode: 'readwrite' })
      return nextPermissionState === 'granted'
    } catch {
      return false
    }
  }

  async function writeDocumentToHandle(handle: FileSystemFileHandle, payload: string) {
    const writable = await handle.createWritable()
    await writable.write(payload)
    await writable.close()
  }

  function getSuggestedFlowFileName(document: StoredFlowDocument) {
    return `${sanitizeFilename(document.title || document.id)}-${document.id}.roleflow.json`
  }

  const ensureLocalFileHandle = useCallback(async (
    document: StoredFlowDocument,
    options?: {
      saveAs?: boolean
      preferWorkspaceDirectory?: boolean
    },
  ) => {
    const pickerWindow = window as FilePickerWindow
    let fileHandle = options?.saveAs ? null : localFileHandle
    let source: LinkedFileSource = fileHandle ? 'linked' : null

    if (fileHandle && !(await canWriteToFileHandle(fileHandle))) {
      fileHandle = null
      source = null
    }

    if (!fileHandle && options?.saveAs !== true && options?.preferWorkspaceDirectory !== false && workspaceDirectoryHandle) {
      if (await canWriteToDirectoryHandle(workspaceDirectoryHandle)) {
        fileHandle = await resolveWorkspaceFileHandle(workspaceDirectoryHandle, document)
        await setLocalFlowFileHandle(flowId, fileHandle)
        source = 'workspace'
      }
    }

    if (!fileHandle && pickerWindow.showSaveFilePicker) {
      fileHandle = await pickerWindow.showSaveFilePicker({
        suggestedName: getSuggestedFlowFileName(document),
        types: [
          {
            description: 'Flow Board JSON',
            accept: {
              'application/json': ['.json', '.roleflow.json'],
            },
          },
        ],
      })

      await setLocalFlowFileHandle(flowId, fileHandle)
      source = 'picker'
    }

    return {
      fileHandle,
      source,
    }
  }, [flowId, localFileHandle, resolveWorkspaceFileHandle, workspaceDirectoryHandle])

  async function handleSaveToLocalFile() {
    await persistFlowToLinkedFile({
      mode: 'manual',
    })
  }

  const persistFlowToLinkedFile = useCallback(async (options?: { saveAs?: boolean; mode?: 'manual' | 'auto' }) => {
    const document = buildDocument()
    const suggestedName = getSuggestedFlowFileName(document)

    try {
      persistDocument(document)
      const payload = JSON.stringify(await buildPortableFlowFile(document), null, 2)
      const { fileHandle, source } = await ensureLocalFileHandle(document, {
        saveAs: options?.saveAs,
        preferWorkspaceDirectory: options?.saveAs ? false : undefined,
      })

      if (fileHandle) {
        await writeDocumentToHandle(fileHandle, payload)
        setLocalFileHandleState(fileHandle)
        hasUnsavedChangesRef.current = false
        setLastSaveMode(options?.mode ?? 'manual')
        setLastSavedAt(document.updatedAt)

        try {
          const file = await fileHandle.getFile()
          setLocalFileName(file.name)
          const nextPathLabel = source === 'workspace'
            ? buildLinkedFileLabel(file.name, workspaceDirectoryName || undefined)
            : (source === 'linked' && localFilePathLabel ? localFilePathLabel : file.name)
          setLocalFilePathLabel(nextPathLabel)
          setLocalFileMessage(`已保存到：${nextPathLabel}`)
        } catch {
          const nextPathLabel = source === 'workspace'
            ? buildLinkedFileLabel(suggestedName, workspaceDirectoryName || undefined)
            : (source === 'linked' && localFilePathLabel ? localFilePathLabel : suggestedName)
          setLocalFilePathLabel(nextPathLabel)
          setLocalFileMessage(`已保存到：${nextPathLabel}`)
        }
      } else {
        const blob = new Blob([payload], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        downloadFile(url, suggestedName)
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
        setLocalFileHandleState(null)
        setLocalFileName('')
        setLocalFilePathLabel('')
        await deleteLocalFlowFileHandle(flowId)
        setLocalFileMessage(`已导出本地文件：${suggestedName}`)
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '保存本地文件失败')
    }
  }, [buildDocument, buildPortableFlowFile, ensureLocalFileHandle, flowId, localFilePathLabel, persistDocument, workspaceDirectoryName])

  async function handleChooseWorkspaceDirectory() {
    try {
      const pickerWindow = window as FilePickerWindow

      if (!pickerWindow.showDirectoryPicker) {
        setLocalFileMessage('当前浏览器不支持目录选择')
        return
      }

      const directoryHandle = await pickerWindow.showDirectoryPicker({
        mode: 'readwrite',
      })

      if (!(await canWriteToDirectoryHandle(directoryHandle))) {
        setLocalFileMessage('目录未授予写入权限')
        return
      }

      await setWorkspaceDirectoryHandle(directoryHandle)
      setWorkspaceDirectoryHandleState(directoryHandle)
      setWorkspaceDirectoryName(directoryHandle.name)
      setLocalFileMessage(`已设置工作目录：${directoryHandle.name}`)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '选择工作目录失败')
    }
  }

  async function importFlowFile(file: File, fileHandle?: FileSystemFileHandle | null) {
    try {
      const rawText = await file.text()
      const parsedJson = JSON.parse(rawText) as Partial<StoredFlowDocument> | PortableFlowFile
      const sourceDocument: Partial<StoredFlowDocument> =
        parsedJson &&
        typeof parsedJson === 'object' &&
        'format' in parsedJson &&
        parsedJson.format === 'role-flow-file-v2' &&
        'document' in parsedJson
          ? parsedJson.document
          : (parsedJson as Partial<StoredFlowDocument>)
      const importedId =
        typeof sourceDocument.id === 'string' && sourceDocument.id.trim().length > 0
          ? sourceDocument.id.trim()
          : `flow-${nanoid(8)}`
      const nextDocument = parseFlowDocumentInput(importedId, sourceDocument)

      if (!nextDocument) {
        setLocalFileMessage('文件格式无效，无法打开')
        return
      }

      if (
        parsedJson &&
        typeof parsedJson === 'object' &&
        'format' in parsedJson &&
        parsedJson.format === 'role-flow-file-v2' &&
        Array.isArray(parsedJson.assets) &&
        parsedJson.assets.length > 0
      ) {
        const embeddedAssets = parsedJson.assets

        await importImageAssetBundle(embeddedAssets)
        setImageAssetMap((currentMap) => ({
          ...currentMap,
          ...Object.fromEntries(embeddedAssets.map((asset) => [asset.id, asset])),
        }))
      }

      if (
        parsedJson &&
        typeof parsedJson === 'object' &&
        'format' in parsedJson &&
        parsedJson.format === 'role-flow-file-v2' &&
        Array.isArray(parsedJson.videoAssets) &&
        parsedJson.videoAssets.length > 0
      ) {
        const embeddedVideoAssets = parsedJson.videoAssets

        await importVideoAssetBundle(embeddedVideoAssets)
        const storedVideoAssets = await getVideoAssets(embeddedVideoAssets.map((asset) => asset.id))

        setVideoAssetMap((currentMap) => ({
          ...currentMap,
          ...storedVideoAssets,
        }))
      }

      if (!listFlowDocuments().some((summary) => summary.id === importedId)) {
        createFlowDocument(importedId, nextDocument.title)
      }

      writeFlowDocument({
        ...nextDocument,
        updatedAt: new Date().toISOString(),
      })
      if (fileHandle) {
        await setLocalFlowFileHandle(importedId, fileHandle)
      }
      setLocalFilePathLabel(file.name)
      onDocumentPersist?.({
        ...nextDocument,
        updatedAt: new Date().toISOString(),
      })
      setLocalFileMessage(`已打开本地文件：${file.name}`)
      const nextUrl = new URL(window.location.href)
      nextUrl.searchParams.set('id', importedId)
      nextUrl.searchParams.delete('embed')
      nextUrl.searchParams.delete('readonly')
      window.location.assign(nextUrl.toString())
    } catch (error) {
      setLocalFileMessage(error instanceof Error ? error.message : '打开本地文件失败')
    } finally {
      if (localFileInputRef.current) {
        localFileInputRef.current.value = ''
      }
    }
  }

  async function handleOpenLocalFile() {
    try {
      const pickerWindow = window as FilePickerWindow

      if (pickerWindow.showOpenFilePicker) {
        const [fileHandle] = await pickerWindow.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Flow Board JSON',
              accept: {
                'application/json': ['.json', '.roleflow.json'],
              },
            },
          ],
        })

        if (!fileHandle) {
          return
        }

        const file = await fileHandle.getFile()
        await importFlowFile(file, fileHandle)
        return
      }

      localFileInputRef.current?.click()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '打开本地文件失败')
    }
  }

  const onInvokeOpenLocalFile = useEffectEvent(() => {
    void handleOpenLocalFile()
  })

  const onInvokeImportVideo = useEffectEvent(() => {
    videoFileInputRef.current?.click()
  })

  const onInvokeSaveLocalFile = useEffectEvent(() => {
    void handleSaveToLocalFile()
  })

  const onInvokeSaveAsLocalFile = useEffectEvent(() => {
    void persistFlowToLinkedFile({
      saveAs: true,
      mode: 'manual',
    })
  })

  const onInvokeChooseWorkspaceDirectory = useEffectEvent(() => {
    void handleChooseWorkspaceDirectory()
  })

  useEffect(() => {
    onFileActionHandleChange?.({
      open: onInvokeOpenLocalFile,
      importVideo: onInvokeImportVideo,
      save: onInvokeSaveLocalFile,
      saveAs: onInvokeSaveAsLocalFile,
      chooseDirectory: onInvokeChooseWorkspaceDirectory,
    })

    return () => {
      onFileActionHandleChange?.(null)
    }
  }, [onFileActionHandleChange])

  async function handleExportPng() {
    await exportPngFile()
  }

  function handleTitleFocus() {
    if (isReadonly || titleFocusSnapshotRef.current) {
      return
    }

    titleFocusSnapshotRef.current = true
    pushHistory()
  }

  function handleTitleBlur() {
    titleFocusSnapshotRef.current = false
  }

  function handleTitleChange(nextValue: string) {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setBoardTitle(nextValue)
  }

  function handleFitView() {
    void reactFlow.fitView({ padding: 0.2, duration: 280 })
  }

  function handleCanvasColorChange(nextColor: CanvasColorId) {
    if (isReadonly || nextColor === canvasColor) {
      return
    }

    pushHistory()
    hasUnsavedChangesRef.current = true
    setCanvasColor(nextColor)
  }

  const handleNodeDragStart = useCallback((_: ReactMouseEvent | MouseEvent, node: Node<FlowNodeData>) => {
    if (!hasDraggedRef.current && !isReadonly) {
      hasDraggedRef.current = true
      edgeToolbarClickAnchorRef.current = null
      hasUnsavedChangesRef.current = true
      pushHistory()
    }
    if (isImageNode(node)) {
      setActiveImageInteractionNodeId(node.id)
    }
  }, [isReadonly, pushHistory])

  const handleNodeDragStop = useCallback(() => {
    hasDraggedRef.current = false
    setActiveImageInteractionNodeId(null)
  }, [])

  const onShortcutSave = useEffectEvent(() => {
    void handleSave()
  })

  const onShortcutDuplicate = useEffectEvent(() => {
    handleDuplicateSelection()
  })

  const onShortcutUndo = useEffectEvent(() => {
    handleUndo()
  })

  const onShortcutRedo = useEffectEvent(() => {
    handleRedo()
  })

  const onShortcutDelete = useEffectEvent(() => {
    handleDeleteSelection()
  })

  const onShortcutGroup = useEffectEvent(() => {
    handleGroupSelection()
  })

  const onShortcutUngroup = useEffectEvent(() => {
    handleUngroupSelection()
  })

  useEffect(() => {
    if (isReadonly) {
      return
    }

    function onKeyDown(event: KeyboardEvent) {
      const key = event.key.toLowerCase()
      const hasModifier = event.metaKey || event.ctrlKey
      const selectedImageNode =
        selectedNodeIds.length === 1 ? nodes.find((node) => node.id === selectedNodeIds[0] && isImageNode(node)) : null

      if (hasModifier && key === 's') {
        event.preventDefault()
        onShortcutSave()
        return
      }

      if (hasModifier && key === 'd' && !isTypingTarget(event.target)) {
        event.preventDefault()
        onShortcutDuplicate()
        return
      }

      if (hasModifier && key === 'g' && !isTypingTarget(event.target)) {
        event.preventDefault()
        onShortcutGroup()
        return
      }

      if (event.altKey && key === 'g' && !isTypingTarget(event.target)) {
        event.preventDefault()
        onShortcutUngroup()
        return
      }

      if (hasModifier && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) {
          onShortcutRedo()
        } else {
          onShortcutUndo()
        }
        return
      }

      if (hasModifier && key === 'y') {
        event.preventDefault()
        onShortcutRedo()
        return
      }

      if (!isTypingTarget(event.target) && !hasModifier && selectedImageNode) {
        if (key === 'd') {
          event.preventDefault()
          setActiveImageTool({ nodeId: selectedImageNode.id, mode: 'draw' })
          return
        }

        if (key === 'e') {
          event.preventDefault()
          setActiveImageTool({ nodeId: selectedImageNode.id, mode: 'erase' })
          return
        }
      }

      if (event.key === 'Escape') {
        setActiveImageTool(null)
      }

      if (!isTypingTarget(event.target) && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault()
        onShortcutDelete()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isReadonly, nodes, selectedNodeIds])

  useEffect(() => {
    if (isReadonly) {
      return
    }

    function onPaste(event: ClipboardEvent) {
      if (isTypingTarget(event.target) || !event.clipboardData) {
        return
      }

      const imageItems = Array.from(event.clipboardData.items).filter((item) => item.type.startsWith('image/'))

      if (imageItems.length === 0) {
        return
      }

      event.preventDefault()

      void Promise.allSettled(imageItems.map((item, index) => createClipboardImageAsset(item, index)))
        .then((results) =>
          results.flatMap((result) =>
            result.status === 'fulfilled' && result.value ? [result.value] : [],
          ),
        )
        .then((images) => {
          insertImageNodes(images)
        })
    }

    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [insertImageNodes, isReadonly])

  useEffect(() => {
    if (isReadonly || !hasInitializedRef.current) {
      return
    }

    const nextDocument = buildDocument()
    const nextSignature = getDocumentSignature(nextDocument)

    if (nextSignature === lastPersistedSignatureRef.current) {
      hasUnsavedChangesRef.current = false
      return
    }

    hasUnsavedChangesRef.current = true

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current)
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      const autosavedDocument = buildDocument()
      const autosavedSignature = getDocumentSignature(autosavedDocument)

      if (autosavedSignature !== lastPersistedSignatureRef.current) {
        if (localFileHandle || workspaceDirectoryHandle) {
          void persistFlowToLinkedFile({ mode: 'auto' })
        } else {
          persistDocumentWithMode(autosavedDocument, 'auto')
        }
      }

      autosaveTimerRef.current = null
    }, autosaveDelayMs)

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }
    }
  }, [boardTitle, buildDocument, canvasColor, edges, isReadonly, localFileHandle, nodes, persistDocumentWithMode, persistFlowToLinkedFile, viewportSnapshot, workspaceDirectoryHandle])

  useEffect(() => {
    if (!canvasPaletteOpen && !tonePaletteOpen) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target

      if (!(target instanceof Node)) {
        return
      }

      if (canvasPaletteRef.current?.contains(target) || tonePaletteRef.current?.contains(target)) {
        return
      }

      setCanvasPaletteOpen(false)
      setTonePaletteOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [canvasPaletteOpen, tonePaletteOpen])

  useEffect(() => {
    if (isReadonly) {
      return
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (!hasUnsavedChangesRef.current && !autosaveTimerRef.current) {
        return
      }

      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isReadonly])

  useEffect(() => {
    return () => {
      if (isReadonly || !hasInitializedRef.current) {
        return
      }

      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }

      const nextDocument = buildDocument()
      const nextSignature = getDocumentSignature(nextDocument)

      if (nextSignature !== lastPersistedSignatureRef.current) {
        writeFlowDocument(nextDocument)
        onDocumentPersist?.(nextDocument)
      }
    }
  }, [buildDocument, isReadonly, onDocumentPersist])

  useEffect(() => {
    if (isReadonly || selectedEdgeIds.length !== 1) {
      setEdgeToolbar(null)
      return
    }

    const selectedEdgeId = selectedEdgeIds[0]
    const clickAnchor = edgeToolbarClickAnchorRef.current
    const viewport = reactFlow.getViewport()
    const canvasRect = canvasRef.current?.getBoundingClientRect()

    if (clickAnchor?.edgeId === selectedEdgeId && canvasRect) {
      setEdgeToolbar({
        edgeId: selectedEdgeId,
        left: canvasRect.left + viewport.x + clickAnchor.flowPosition.x * viewport.zoom,
        top: canvasRect.top + viewport.y + clickAnchor.flowPosition.y * viewport.zoom - 14,
      })
      return
    }

    const edgeElement = document.querySelector(`[data-testid="rf__edge-${selectedEdgeId}"]`)

    if (!(edgeElement instanceof SVGGElement)) {
      setEdgeToolbar(null)
      return
    }

    const edgeRect = edgeElement.getBoundingClientRect()

    setEdgeToolbar({
      edgeId: selectedEdgeId,
      left: edgeRect.left + edgeRect.width / 2,
      top: edgeRect.top - 14,
    })
  }, [edges, isReadonly, nodes, reactFlow, selectedEdgeIds, viewportSnapshot])

  const activeTone =
    ((nodes.find((node) => selectedNodeIds.includes(node.id) && isTextNode(node))?.data as EditableTextNodeData | undefined)?.tone) ?? 'mist'
  const activeCanvasColor =
    canvasColorOptions.find((option) => option.id === canvasColor) ?? canvasColorOptions[0]
  const activeToneOption =
    toneOptions.find((option) => option.tone === activeTone) ?? toneOptions[0]
  const selectedImageNode =
    selectedNodeIds.length === 1 ? nodes.find((node) => node.id === selectedNodeIds[0] && isImageNode(node)) ?? null : null

  function clearTransientUi() {
    edgeToolbarClickAnchorRef.current = null
    setEdgeToolbar(null)
    setActiveImageTool(null)
    setCanvasPaletteOpen(false)
    setTonePaletteOpen(false)
    window.getSelection()?.removeAllRanges()

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  }

  return (
    <div className={`flow-shell${isEmbedMode ? ' flow-shell--embed' : ''}`}>
      {!isEmbedMode ? (
        <header className="flow-toolbar">
          <div className="flow-toolbar__title-group">
            <p className="flow-toolbar__eyebrow">角色设计白板</p>
            <input
              className="flow-title-input"
              onBlur={handleTitleBlur}
              onChange={(event) => handleTitleChange(event.target.value)}
              onFocus={handleTitleFocus}
              placeholder="输入白板标题"
              readOnly={isReadonly}
              value={boardTitle}
            />
            <div className="flow-toolbar__meta-row">
              <span className="flow-chip">ID · {flowId}</span>
              {localFilePathLabel ? <span className="flow-chip">路径 · {localFilePathLabel}</span> : null}
              <span className="flow-chip">节点 {nodes.length}</span>
              <span className="flow-chip">连线 {edges.length}</span>
              <span className="flow-chip">
                {lastSavedAt
                  ? `${lastSaveMode === 'auto' ? '已自动保存' : '已保存'} ${new Date(lastSavedAt).toLocaleTimeString()}`
                  : '未保存'}
              </span>
            </div>
          </div>
        </header>
      ) : (
        <div className="flow-embed-bar">
          <span>{boardTitle}</span>
          <span>{isReadonly ? '只读嵌入' : '交互嵌入'}</span>
        </div>
      )}

      <div className="flow-stage">
        <div
          className="flow-canvas"
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          ref={canvasRef}
          style={{ background: activeCanvasColor.background }}
        >
          <ReactFlow
            defaultEdgeOptions={defaultEdgeOptions}
            defaultViewport={initialDocument.viewport}
            deleteKeyCode={null}
            edges={renderedEdges}
            edgesUpdatable={!isReadonly}
            elementsSelectable={!isReadonly}
            maxZoom={10}
            minZoom={0.35}
            nodeTypes={nodeTypes}
            nodes={renderedNodes}
            nodesConnectable={!isReadonly}
            nodesDraggable={!isReadonly}
            panOnDrag={[1]}
            onConnect={handleConnect}
            onConnectEnd={handleConnectEnd}
            onConnectStart={handleConnectStart}
            onEdgeClick={handleEdgeClick}
            onEdgesChange={handleEdgesChange}
            onMoveEnd={(_, viewport) => {
              setViewportSnapshot(viewport)
            }}
            onPaneClick={clearTransientUi}
            onNodeClick={() => {
              edgeToolbarClickAnchorRef.current = null
              setEdgeToolbar(null)
            }}
            onReconnect={handleReconnect}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            onNodesChange={handleNodesChange}
            onSelectionChange={handleSelectionChange}
            proOptions={proOptions}
            selectionKeyCode={null}
            selectionMode={SelectionMode.Partial}
            selectionOnDrag
          >
            {gridVisible ? (
              <Background color={activeCanvasColor.dotColor} gap={24} size={1} variant={BackgroundVariant.Dots} />
            ) : null}
            {!isEmbedMode ? (
              <>
                <Controls className="flow-controls" position="bottom-left" showInteractive={false} />
              </>
            ) : null}
          </ReactFlow>

          {edgeToolbar ? (
            <div
              className="edge-toolbar"
              style={{
                left: edgeToolbar.left,
                top: edgeToolbar.top,
              }}
            >
              <button
                className={`edge-toolbar__button${
                  (edges.find((edge) => edge.id === edgeToolbar.edgeId)?.type ?? 'default') === 'default'
                    ? ' edge-toolbar__button--active'
                    : ''
                }`}
                onClick={() => handleEdgeTypeChange(edgeToolbar.edgeId, 'default')}
                type="button"
              >
                曲线
              </button>
              <button
                className={`edge-toolbar__button${
                  edges.find((edge) => edge.id === edgeToolbar.edgeId)?.type === 'smoothstep'
                    ? ' edge-toolbar__button--active'
                    : ''
                }`}
                onClick={() => handleEdgeTypeChange(edgeToolbar.edgeId, 'smoothstep')}
                type="button"
              >
                正交线
              </button>
              <button
                className={`edge-toolbar__button${
                  edges.find((edge) => edge.id === edgeToolbar.edgeId)?.type === 'straight'
                    ? ' edge-toolbar__button--active'
                    : ''
                }`}
                onClick={() => handleEdgeTypeChange(edgeToolbar.edgeId, 'straight')}
                type="button"
              >
                直线
              </button>
              <button
                className="edge-toolbar__button edge-toolbar__button--danger"
                onClick={() => handleDeleteEdge(edgeToolbar.edgeId)}
                type="button"
              >
                删除
              </button>

            </div>
          ) : null}

          {imageViewer ? <ImageViewerOverlay key={`${imageViewer.nodeId}:${imageViewer.src}`} onClose={() => setImageViewer(null)} viewer={imageViewer} /> : null}
          {videoViewer ? <VideoViewerOverlay key={`${videoViewer.nodeId}:${videoViewer.src}`} onClose={() => setVideoViewer(null)} viewer={videoViewer} /> : null}
          {boardViewer ? <BoardViewerOverlay key={`${boardViewer.boardId}:${boardViewer.src}`} onClose={() => setBoardViewer(null)} onOpenBoard={handleOpenBoardReference} viewer={boardViewer} /> : null}
        </div>

        {!isEmbedMode ? (
          <>
            <button
              aria-label={isDockOpen ? '收起工具栏' : '展开工具栏'}
              className={`flow-dock-toggle${isDockOpen ? ' flow-dock-toggle--active' : ''}`}
              onClick={() => {
                setIsDockOpen((current) => {
                  const nextValue = !current

                  if (!nextValue) {
                    setCanvasPaletteOpen(false)
                    setTonePaletteOpen(false)
                  }

                  return nextValue
                })
              }}
              type="button"
            >
              {isDockOpen ? '收起' : '工具'}
            </button>
            {isDockOpen ? (
          <aside className="flow-dock">
            <section className="flow-dock__section">
              <p className="flow-dock__label">编辑</p>
              <div className="flow-dock__grid">
                <button className="secondary-button" onClick={handleAddNode} type="button">
                  添加节点
                </button>
                <button
                  className="secondary-button"
                  disabled={selectedNodeIds.length === 0}
                  onClick={handleDuplicateSelection}
                  type="button"
                >
                  复制节点
                </button>
                <button
                  className="secondary-button"
                  disabled={selectedNodeIds.length === 0 && selectedEdgeIds.length === 0}
                  onClick={handleDeleteSelection}
                  type="button"
                >
                  删除选中
                </button>
              </div>
            </section>

            {selectedImageNode ? (
              <section className="flow-dock__section">
                <p className="flow-dock__label">图片</p>
                <div className="flow-dock__grid">
                  <button
                    className={`secondary-button${activeImageTool?.nodeId === selectedImageNode.id && activeImageTool.mode === 'draw' ? ' secondary-button--active' : ''}`}
                    onClick={() =>
                      setActiveImageTool((current) =>
                        current?.nodeId === selectedImageNode.id && current.mode === 'draw'
                          ? null
                          : { nodeId: selectedImageNode.id, mode: 'draw' },
                      )
                    }
                    type="button"
                  >
                    画笔 D
                  </button>
                  <button
                    className={`secondary-button${activeImageTool?.nodeId === selectedImageNode.id && activeImageTool.mode === 'erase' ? ' secondary-button--active' : ''}`}
                    onClick={() =>
                      setActiveImageTool((current) =>
                        current?.nodeId === selectedImageNode.id && current.mode === 'erase'
                          ? null
                          : { nodeId: selectedImageNode.id, mode: 'erase' },
                      )
                    }
                    type="button"
                  >
                    橡皮 E
                  </button>
                  <button className="secondary-button" onClick={() => setActiveImageTool(null)} type="button">
                    退出绘制
                  </button>
                </div>
                <p className="flow-dock__hint">选中图片后按 D 绘制，按 E 橡皮擦，按 Esc 退出。绘制层会跟随图片缩放与移动。</p>
              </section>
            ) : null}

            <section className="flow-dock__section">
              <p className="flow-dock__label">历史</p>
              <div className="flow-dock__grid">
                <button className="secondary-button" disabled={pastSnapshots.length === 0} onClick={handleUndo} type="button">
                  撤销
                </button>
                <button className="secondary-button" disabled={futureSnapshots.length === 0} onClick={handleRedo} type="button">
                  重做
                </button>
                <button className="secondary-button" onClick={handleFitView} type="button">
                  适配视图
                </button>
                <button className="secondary-button" onClick={() => setGridVisible((current) => !current)} type="button">
                  {gridVisible ? '隐藏网格' : '显示网格'}
                </button>
              </div>
            </section>

            <section className="flow-dock__section">
              <div className="flow-dock__palette-stack">
                <div className="flow-dock__palette" ref={canvasPaletteRef}>
                  <button
                    aria-expanded={canvasPaletteOpen}
                    className={`flow-dock__palette-trigger${canvasPaletteOpen ? ' flow-dock__palette-trigger--active' : ''}`}
                    onClick={() => {
                      setCanvasPaletteOpen((current) => !current)
                      setTonePaletteOpen(false)
                    }}
                    type="button"
                  >
                    <span className="flow-dock__palette-label">画布颜色</span>
                    <span className="flow-dock__palette-preview" style={{ background: activeCanvasColor.background }} />
                    <span className="flow-dock__palette-caret">{canvasPaletteOpen ? '▴' : '▾'}</span>
                  </button>

                  {canvasPaletteOpen ? (
                    <div className="flow-dock__palette-menu">
                      {canvasColorOptions.map((option) => (
                        <button
                          aria-label={option.label}
                          className={`flow-dock__palette-swatch${canvasColor === option.id ? ' flow-dock__palette-swatch--active' : ''}`}
                          key={option.id}
                          onClick={() => {
                            handleCanvasColorChange(option.id)
                            setCanvasPaletteOpen(false)
                          }}
                          title={option.label}
                          type="button"
                        >
                          <span className="flow-dock__palette-swatch-fill" style={{ background: option.background }} />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flow-dock__palette" ref={tonePaletteRef}>
                  <button
                    aria-expanded={tonePaletteOpen}
                    className={`flow-dock__palette-trigger${tonePaletteOpen ? ' flow-dock__palette-trigger--active' : ''}`}
                    onClick={() => {
                      setTonePaletteOpen((current) => !current)
                      setCanvasPaletteOpen(false)
                    }}
                    type="button"
                  >
                    <span className="flow-dock__palette-label">节点样式</span>
                    <span className="flow-dock__palette-preview" style={{ background: activeToneOption.preview }} />
                    <span className="flow-dock__palette-caret">{tonePaletteOpen ? '▴' : '▾'}</span>
                  </button>

                  {tonePaletteOpen ? (
                    <div className="flow-dock__palette-menu">
                      {toneOptions.map((option) => (
                        <button
                          aria-label={option.label}
                          className={`flow-dock__palette-swatch${activeTone === option.tone ? ' flow-dock__palette-swatch--active' : ''}`}
                          key={option.tone}
                          onClick={() => {
                            handleApplyTone(option.tone)
                            setTonePaletteOpen(false)
                          }}
                          title={option.label}
                          type="button"
                        >
                          <span className="flow-dock__palette-swatch-fill" style={{ background: option.preview }} />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="flow-dock__section">
              <p className="flow-dock__label">同步</p>
              <p className="flow-dock__label">Anytype</p>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  onClick={() => void handleAnytypeConnect()}
                  type="button"
                >
                  {anytypeBusy ? '连接中…' : anytypeStatus?.connected ? '重新连接 Anytype' : '连接 Anytype'}
                </button>
                <button className="secondary-button" onClick={() => void refreshAnytypeStatus()} type="button">
                  刷新状态
                </button>
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="anytype-space-select">
                  Space
                </label>
                <select
                  className="flow-dock__select"
                  id="anytype-space-select"
                  onChange={(event) =>
                    updateAnytypeBinding({
                      ...anytypeBinding,
                      spaceId: event.target.value,
                    })
                  }
                  value={anytypeBinding.spaceId}
                >
                  <option value="">选择 Anytype space</option>
                  {anytypeSpaces.map((space) => (
                    <option key={space.id} value={space.id}>
                      {space.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flow-dock__checkbox">
                <input
                  checked={anytypeBinding.syncEnabled}
                  onChange={(event) =>
                    updateAnytypeBinding({
                      ...anytypeBinding,
                      syncEnabled: event.target.checked,
                    })
                  }
                  type="checkbox"
                />
                <span>保存时自动同步到 Anytype</span>
              </label>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!anytypeStatus?.connected || !anytypeBinding.spaceId}
                  onClick={() => void handleManualAnytypeSync()}
                  type="button"
                >
                  立即同步
                </button>
                <button
                  className="secondary-button"
                  onClick={() => void copyToClipboard(getAnytypeBridgeBaseUrl())}
                  type="button"
                >
                  复制 Bridge 地址
                </button>
              </div>
              <p className="flow-dock__hint">
                {anytypeStatus?.connected
                  ? `已连接 Anytype API${anytypeBinding.objectId ? ` · 对象 ${anytypeBinding.objectId}` : ''}`
                  : '未连接 Anytype。请先启动 Anytype Desktop 和本地 bridge。'}
              </p>
              {anytypeBinding.lastSyncedAt ? (
                <p className="flow-dock__hint">
                  最近同步：{new Date(anytypeBinding.lastSyncedAt).toLocaleString()}
                </p>
              ) : null}
              {anytypeMessage ? <p className="flow-dock__hint">{anytypeMessage}</p> : null}
            </section>

            <section className="flow-dock__section">
              <p className="flow-dock__label">文件</p>
              <div className="flow-dock__grid">
                <button className="secondary-button" onClick={handleExportJson} type="button">
                  导出 JSON
                </button>
                <button className="secondary-button" onClick={() => void handleExportPng()} type="button">
                  导出 PNG
                </button>
                <button className="secondary-button" onClick={() => void copyToClipboard(directUrl)} type="button">
                  复制编辑链接
                </button>
                <button className="secondary-button" onClick={() => void copyToClipboard(readonlyEmbedUrl)} type="button">
                  复制嵌入链接
                </button>
              </div>
              <input
                accept=".json,.roleflow.json,application/json"
                className="flow-hidden-file-input"
                onChange={(event) => {
                  const file = event.target.files?.[0]

                  if (file) {
                    void importFlowFile(file)
                  }
                }}
                ref={localFileInputRef}
                type="file"
              />
              <input
                accept={videoFileAccept}
                className="flow-hidden-file-input"
                multiple
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? [])

                  if (files.length > 0) {
                    void importVideoFiles(files)
                  }

                  if (videoFileInputRef.current) {
                    videoFileInputRef.current.value = ''
                  }
                }}
                ref={videoFileInputRef}
                type="file"
              />
              <button className="primary-button flow-dock__save" disabled={isSaving} onClick={() => void handleSave()} type="button">
                {isSaving ? '保存中…' : '保存'}
              </button>
              {localFileMessage ? <p className="flow-dock__hint">{localFileMessage}</p> : null}
              {localFileName ? <p className="flow-dock__hint">{`已关联文件：${localFileName}`}</p> : null}
              {workspaceDirectoryName ? <p className="flow-dock__hint">{`工作目录：${workspaceDirectoryName}`}</p> : null}
              <p className="flow-dock__hint">快捷键：Ctrl/Cmd+S 保存，Ctrl/Cmd+Z 撤销，Delete 删除，Ctrl/Cmd+D 复制。</p>
              <p className="flow-dock__hint">支持直接粘贴图片到白板，图片会作为可连线、可分组、可查看细节的节点插入。</p>
              <p className="flow-dock__hint">从节点右侧拖到空白处，会自动生成并连接新节点。</p>
            </section>
          </aside>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

export function FlowBoardPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const flowId = searchParams.get('id') || defaultQueryId
  const isEmbedMode = searchParams.get('embed') === '1'
  const isReadonly = searchParams.get('readonly') === '1'
  const [boardSummaries, setBoardSummaries] = useState<StoredFlowSummary[]>(() => listFlowDocuments())
  const [flowFolders, setFlowFolders] = useState<StoredFlowFolder[]>(() => listFlowFolders())
  const [recentLocalFiles, setRecentLocalFiles] = useState<RecentLocalFileEntry[]>(() => readRecentLocalFiles())
  const [boardSearch, setBoardSearch] = useState('')
  const [renamingBoardId, setRenamingBoardId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [folderRenameDraft, setFolderRenameDraft] = useState('')
  const [sidebarContextMenu, setSidebarContextMenu] = useState<{ kind: 'board' | 'folder'; id: string; left: number; top: number } | null>(null)
  const [fileMenuOpen, setFileMenuOpen] = useState(false)
  const [hasFileActions, setHasFileActions] = useState(false)
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null)
  const [dragOverBoardId, setDragOverBoardId] = useState<string | null>(null)
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null)
  const fileActionHandleRef = useRef<LocalFileActionHandle | null>(null)

  const refreshBoardSummaries = useCallback(() => {
    setBoardSummaries(listFlowDocuments())
    setFlowFolders(listFlowFolders())
  }, [])

  const handleOpenBoard = useCallback((nextFlowId: string) => {
    setFileMenuOpen(false)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('id', nextFlowId)
    nextParams.delete('embed')
    nextParams.delete('readonly')
    navigate(`/flow?${nextParams.toString()}`)
  }, [navigate, searchParams])

  const handleCreateBoard = useCallback(() => {
    const nextFlowId = `flow-${nanoid(8)}`
    createFlowDocument(nextFlowId)
    refreshBoardSummaries()
    handleOpenBoard(nextFlowId)
  }, [handleOpenBoard, refreshBoardSummaries])

  const handleCreateFolder = useCallback(() => {
    const nextName = window.prompt('输入文件夹名称', `新建文件夹 ${flowFolders.length + 1}`)?.trim()

    if (!nextName) {
      return
    }

    createFlowFolder(nextName)
    refreshBoardSummaries()
  }, [flowFolders.length, refreshBoardSummaries])

  const handleRegisterFileActions = useCallback((handle: LocalFileActionHandle | null) => {
    fileActionHandleRef.current = handle
    setHasFileActions(!!handle)
  }, [])

  const handleLocalFileStateChange = useCallback((state: { flowId: string; fileName: string }) => {
    if (!state.fileName) {
      return
    }

    setRecentLocalFiles(
      upsertRecentLocalFile({
        flowId: state.flowId,
        fileName: state.fileName,
        updatedAt: new Date().toISOString(),
      }),
    )
  }, [])

  const filteredBoardSummaries = useMemo(() => {
    const keyword = boardSearch.trim().toLowerCase()

    if (!keyword) {
      return boardSummaries
    }

    return boardSummaries.filter((summary) =>
      summary.title.toLowerCase().includes(keyword) || summary.id.toLowerCase().includes(keyword),
    )
  }, [boardSearch, boardSummaries])

  const pinnedBoardSummaries = useMemo(
    () => filteredBoardSummaries.filter((summary) => summary.pinned),
    [filteredBoardSummaries],
  )

  const regularBoardSummaries = useMemo(
    () => filteredBoardSummaries.filter((summary) => !summary.pinned),
    [filteredBoardSummaries],
  )

  const filteredFolders = useMemo(() => {
    const keyword = boardSearch.trim().toLowerCase()

    if (!keyword) {
      return flowFolders
    }

    return flowFolders.filter((folder) => {
      if (folder.name.toLowerCase().includes(keyword)) {
        return true
      }

      return regularBoardSummaries.some((summary) => summary.folderId === folder.id)
    })
  }, [boardSearch, flowFolders, regularBoardSummaries])

  const ungroupedBoardSummaries = useMemo(
    () => regularBoardSummaries.filter((summary) => !summary.folderId || !filteredFolders.some((folder) => folder.id === summary.folderId)),
    [filteredFolders, regularBoardSummaries],
  )

  const handleStartRename = useCallback((summary: StoredFlowSummary) => {
    setRenamingBoardId(summary.id)
    setRenameDraft(summary.title)
    setSidebarContextMenu(null)
  }, [])

  const handleCancelRename = useCallback(() => {
    setRenamingBoardId(null)
    setRenameDraft('')
    setRenamingFolderId(null)
    setFolderRenameDraft('')
  }, [])

  const handleSubmitRename = useCallback((boardId: string) => {
    const nextTitle = renameDraft.trim()

    if (!nextTitle) {
      handleCancelRename()
      return
    }

    const document = readFlowDocument(boardId)
    const nextDocument = {
      ...document,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
    }

    writeFlowDocument(nextDocument)
    refreshBoardSummaries()
    handleCancelRename()
  }, [handleCancelRename, refreshBoardSummaries, renameDraft])

  const handleStartFolderRename = useCallback((folder: StoredFlowFolder) => {
    setRenamingFolderId(folder.id)
    setFolderRenameDraft(folder.name)
    setSidebarContextMenu(null)
  }, [])

  const handleSubmitFolderRename = useCallback((folderId: string) => {
    const nextName = folderRenameDraft.trim()

    if (!nextName) {
      handleCancelRename()
      return
    }

    renameFlowFolder(folderId, nextName)
    refreshBoardSummaries()
    handleCancelRename()
  }, [folderRenameDraft, handleCancelRename, refreshBoardSummaries])

  const handleDeleteBoard = useCallback((boardId: string) => {
    const summary = boardSummaries.find((item) => item.id === boardId)

    if (!summary) {
      return
    }

    if (!window.confirm(`确定删除画布「${summary.title}」吗？`)) {
      return
    }

    const remainingSummaries = boardSummaries.filter((item) => item.id !== boardId)
    deleteFlowDocument(boardId)
    setBoardSummaries(remainingSummaries)
    handleCancelRename()
    setSidebarContextMenu(null)

    if (flowId !== boardId) {
      return
    }

    if (remainingSummaries.length > 0) {
      handleOpenBoard(remainingSummaries[0].id)
      return
    }

    const nextFlowId = `flow-${nanoid(8)}`
    createFlowDocument(nextFlowId)
    refreshBoardSummaries()
    handleOpenBoard(nextFlowId)
  }, [boardSummaries, flowId, handleCancelRename, handleOpenBoard, refreshBoardSummaries])

  const handleDeleteFolder = useCallback((folderId: string) => {
    const activeFolder = flowFolders.find((folder) => folder.id === folderId)

    if (!activeFolder) {
      return
    }

    if (!window.confirm(`确定删除文件夹「${activeFolder.name}」吗？文件夹内白板会移回未分组。`)) {
      return
    }

    deleteFlowFolder(folderId)
    refreshBoardSummaries()
    handleCancelRename()
    setSidebarContextMenu(null)
  }, [flowFolders, handleCancelRename, refreshBoardSummaries])

  const handleToggleBoardPin = useCallback((boardId: string) => {
    const currentSummary = boardSummaries.find((summary) => summary.id === boardId)

    if (!currentSummary) {
      return
    }

    setFlowPinned(boardId, !currentSummary.pinned)
    setBoardSummaries(listFlowDocuments())
    setSidebarContextMenu(null)
  }, [boardSummaries])

  const handleMoveBoardToFolder = useCallback((boardId: string, folderId?: string) => {
    setFlowFolder(boardId, folderId)
    refreshBoardSummaries()
    setSidebarContextMenu(null)
  }, [refreshBoardSummaries])

  const handleDocumentPersist = useCallback(() => {
    refreshBoardSummaries()
  }, [refreshBoardSummaries])

  const handleBoardDrop = useCallback((targetBoardId: string) => {
    if (!draggingBoardId || draggingBoardId === targetBoardId) {
      setDragOverBoardId(null)
      setDraggingBoardId(null)
      return
    }

    setBoardSummaries((currentSummaries) => {
      const draggingSummary = currentSummaries.find((summary) => summary.id === draggingBoardId)
      const targetSummary = currentSummaries.find((summary) => summary.id === targetBoardId)

      if (
        !draggingSummary ||
        !targetSummary ||
        draggingSummary.pinned !== targetSummary.pinned ||
        (draggingSummary.folderId ?? null) !== (targetSummary.folderId ?? null)
      ) {
        return currentSummaries
      }

      const sameBucket = currentSummaries.filter(
        (summary) =>
          summary.pinned === draggingSummary.pinned &&
          (summary.folderId ?? null) === (draggingSummary.folderId ?? null),
      )
      const otherBucket = currentSummaries.filter(
        (summary) =>
          summary.pinned !== draggingSummary.pinned ||
          (summary.folderId ?? null) !== (draggingSummary.folderId ?? null),
      )
      const draggingIndex = sameBucket.findIndex((summary) => summary.id === draggingBoardId)
      const targetIndex = sameBucket.findIndex((summary) => summary.id === targetBoardId)

      if (draggingIndex === -1 || targetIndex === -1) {
        return currentSummaries
      }

      const reorderedBucket = [...sameBucket]
      const [draggingItem] = reorderedBucket.splice(draggingIndex, 1)
      reorderedBucket.splice(targetIndex, 0, draggingItem)

      const nextSummaries = [...reorderedBucket, ...otherBucket].sort((left, right) => {
        if (left.pinned !== right.pinned) {
          return left.pinned ? -1 : 1
        }

        return left.pinned === draggingSummary.pinned
          ? reorderedBucket.findIndex((summary) => summary.id === left.id) - reorderedBucket.findIndex((summary) => summary.id === right.id)
          : left.order - right.order
      })

      setFlowOrders(nextSummaries.map((summary) => summary.id))
      return listFlowDocuments()
    })

    setDragOverBoardId(null)
    setDraggingBoardId(null)
    setDragOverFolderId(null)
  }, [draggingBoardId])

  const handleDropBoardIntoFolder = useCallback((folderId: string) => {
    if (!draggingBoardId) {
      return
    }

    setFlowFolder(draggingBoardId, folderId)
    refreshBoardSummaries()
    setDragOverFolderId(null)
    setDragOverBoardId(null)
    setDraggingBoardId(null)
  }, [draggingBoardId, refreshBoardSummaries])

  const handleDropBoardOutOfFolder = useCallback(() => {
    if (!draggingBoardId) {
      return
    }

    setFlowFolder(draggingBoardId, undefined)
    refreshBoardSummaries()
    setDragOverFolderId(null)
    setDragOverBoardId(null)
    setDraggingBoardId(null)
  }, [draggingBoardId, refreshBoardSummaries])

  useEffect(() => {
    if (!sidebarContextMenu && !fileMenuOpen) {
      return
    }

    function handlePointerDown() {
      setSidebarContextMenu(null)
      setFileMenuOpen(false)
    }

    window.addEventListener('mousedown', handlePointerDown)
    return () => window.removeEventListener('mousedown', handlePointerDown)
  }, [fileMenuOpen, sidebarContextMenu])

  const renderBoardItem = useCallback((summary: StoredFlowSummary) => (
    <div
      className={`flow-sidebar__item${summary.id === flowId ? ' flow-sidebar__item--active' : ''}${dragOverBoardId === summary.id ? ' flow-sidebar__item--drag-over' : ''}`}
      draggable
      key={summary.id}
      onContextMenu={(event) => {
        event.preventDefault()
        setSidebarContextMenu({
          kind: 'board',
          id: summary.id,
          left: event.clientX,
          top: event.clientY,
        })
      }}
      onDragEnd={() => {
        setDragOverBoardId(null)
        setDragOverFolderId(null)
        setDraggingBoardId(null)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        if (draggingBoardId && draggingBoardId !== summary.id) {
          setDragOverBoardId(summary.id)
        }
      }}
      onDragStart={(event) => {
        setDraggingBoardId(summary.id)
        setDragOverBoardId(null)

        event.dataTransfer.effectAllowed = 'copyMove'
        event.dataTransfer.setData(boardDragMimeType, summary.id)
        event.dataTransfer.setData('text/plain', summary.id)
      }}
      onDrop={(event) => {
        event.preventDefault()
        handleBoardDrop(summary.id)
      }}
    >
      <button
        className="flow-sidebar__open"
        onClick={() => handleOpenBoard(summary.id)}
        type="button"
      >
        <div
          className={`flow-sidebar__thumbnail flow-sidebar__thumbnail--${summary.canvasColor ?? 'mist'}`}
        >
          <span className="flow-sidebar__item-title">{summary.title}</span>
        </div>
      </button>

      {renamingBoardId === summary.id ? (
        <input
          autoFocus
          className="flow-sidebar__rename-input"
          onBlur={() => handleSubmitRename(summary.id)}
          onChange={(event) => setRenameDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              handleSubmitRename(summary.id)
            }

            if (event.key === 'Escape') {
              event.preventDefault()
              handleCancelRename()
            }
          }}
          value={renameDraft}
        />
      ) : null}
    </div>
  ), [
    dragOverBoardId,
    draggingBoardId,
    flowId,
    handleBoardDrop,
    handleCancelRename,
    handleOpenBoard,
    handleSubmitRename,
    renameDraft,
    renamingBoardId,
  ])

  const renderFolderSection = useCallback((folder: StoredFlowFolder) => {
    const folderBoards = regularBoardSummaries.filter((summary) => summary.folderId === folder.id)

    if (folderBoards.length === 0 && boardSearch.trim()) {
      return null
    }

    return (
      <section
        className={`flow-sidebar__group flow-sidebar__group--folder${dragOverFolderId === folder.id ? ' flow-sidebar__group--drag-over' : ''}`}
        key={folder.id}
        onContextMenu={(event) => {
          event.preventDefault()
          setSidebarContextMenu({
            kind: 'folder',
            id: folder.id,
            left: event.clientX,
            top: event.clientY,
          })
        }}
        onDragOver={(event) => {
          event.preventDefault()
          if (draggingBoardId) {
            setDragOverFolderId(folder.id)
          }
        }}
        onDragLeave={() => {
          setDragOverFolderId((currentValue) => (currentValue === folder.id ? null : currentValue))
        }}
        onDrop={(event) => {
          event.preventDefault()
          handleDropBoardIntoFolder(folder.id)
        }}
      >
        {renamingFolderId === folder.id ? (
          <input
            autoFocus
            className="flow-sidebar__rename-input"
            onBlur={() => handleSubmitFolderRename(folder.id)}
            onChange={(event) => setFolderRenameDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                handleSubmitFolderRename(folder.id)
              }

              if (event.key === 'Escape') {
                event.preventDefault()
                handleCancelRename()
              }
            }}
            value={folderRenameDraft}
          />
        ) : (
          <p className="flow-sidebar__group-label">{folder.name}</p>
        )}

        <div className="flow-sidebar__group-list">
          {folderBoards.map(renderBoardItem)}
        </div>
      </section>
    )
  }, [
    boardSearch,
    dragOverFolderId,
    draggingBoardId,
    folderRenameDraft,
    handleCancelRename,
    handleDropBoardIntoFolder,
    handleSubmitFolderRename,
    regularBoardSummaries,
    renderBoardItem,
    renamingFolderId,
  ])

  return (
    <div className={`flow-page${isEmbedMode ? ' flow-page--embed' : ''}`}>
      {!isEmbedMode ? (
        <aside className="flow-sidebar">
          <div className="flow-sidebar__header">
            <div className="flow-sidebar__header-top" onMouseDown={(event) => event.stopPropagation()}>
              <div className="flow-sidebar__header-actions">
                <button
                  className="primary-button flow-sidebar__action-button flow-sidebar__action-button--menu"
                  disabled={!hasFileActions}
                  onClick={() => {
                    setSidebarContextMenu(null)
                    setFileMenuOpen((current) => !current)
                  }}
                  type="button"
                >
                  <span>文件</span>
                  <span className="flow-sidebar__action-caret">{fileMenuOpen ? '▴' : '▾'}</span>
                </button>
                <button className="primary-button flow-sidebar__create flow-sidebar__action-button" onClick={handleCreateBoard} type="button">
                  新建
                </button>
              </div>
            </div>
            <div className="flow-sidebar__header-copy">
              <p className="flow-sidebar__eyebrow">画布</p>
              <h2 className="flow-sidebar__title">白板列表</h2>
            </div>


          {fileMenuOpen ? (
            <div className="flow-sidebar__file-menu" onMouseDown={(event) => event.stopPropagation()}>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.save()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">保存</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.saveAs()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">另存为</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.open()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">打开文件</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.importVideo()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">导入视频</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  handleCreateFolder()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">新建文件夹</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.chooseDirectory()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">选择工作目录</span>
              </button>
              <div className="flow-sidebar__file-menu-section">
                <p className="flow-sidebar__file-menu-label">最近文件</p>
                {recentLocalFiles.length > 0 ? (
                  recentLocalFiles.map((entry) => (
                    <button
                      className={`flow-sidebar__file-menu-item${entry.flowId === flowId ? ' flow-sidebar__file-menu-item--active' : ''}`}
                      key={`${entry.flowId}:${entry.fileName}`}
                      onClick={() => {
                        setFileMenuOpen(false)
                        handleOpenBoard(entry.flowId)
                      }}
                      type="button"
                    >
                      <span className="flow-sidebar__file-menu-title">{entry.fileName}</span>
                      <span className="flow-sidebar__file-menu-meta">{new Date(entry.updatedAt).toLocaleDateString()}</span>
                    </button>
                  ))
                ) : (
                  <p className="flow-sidebar__file-menu-empty">还没有最近文件</p>
                )}
              </div>
            </div>
          ) : null}

          <input
            className="flow-sidebar__search"
            onChange={(event) => setBoardSearch(event.target.value)}
            placeholder="搜索画布"
            type="search"
            value={boardSearch}
          />
          </div>

          <div className="flow-sidebar__list">
            {pinnedBoardSummaries.length > 0 ? (
              <section className="flow-sidebar__group">
                <p className="flow-sidebar__group-label">置顶</p>
                <div className="flow-sidebar__group-list">
                  {pinnedBoardSummaries.map(renderBoardItem)}
                </div>
              </section>
            ) : null}

            {filteredFolders.map(renderFolderSection)}

            {ungroupedBoardSummaries.length > 0 ? (
              <section className="flow-sidebar__group">
                <p className="flow-sidebar__group-label">其他</p>
                <div
                  className={`flow-sidebar__group-list${dragOverFolderId === '__root__' ? ' flow-sidebar__group-list--drag-over' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    if (draggingBoardId) {
                      setDragOverFolderId('__root__')
                    }
                  }}
                  onDragLeave={() => {
                    setDragOverFolderId((currentValue) => (currentValue === '__root__' ? null : currentValue))
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    handleDropBoardOutOfFolder()
                  }}
                >
                  {ungroupedBoardSummaries.map(renderBoardItem)}
                </div>
              </section>
            ) : null}

            {filteredBoardSummaries.length === 0 ? (
              <div className="flow-sidebar__empty">没有找到匹配的画布</div>
            ) : null}
          </div>

          {sidebarContextMenu ? (
            <div
              className="flow-sidebar__context-menu"
              onMouseDown={(event) => event.stopPropagation()}
              style={{
                left: sidebarContextMenu.left,
                top: sidebarContextMenu.top,
              }}
            >
              {(() => {
                const activeSummary = sidebarContextMenu.kind === 'board'
                  ? boardSummaries.find((summary) => summary.id === sidebarContextMenu.id)
                  : null

                if (!activeSummary) {
                  const activeFolder = sidebarContextMenu.kind === 'folder'
                    ? flowFolders.find((folder) => folder.id === sidebarContextMenu.id)
                    : null

                  if (!activeFolder) {
                    return null
                  }

                  return (
                    <>
                      <button
                        className="flow-sidebar__context-item"
                        onClick={() => handleStartFolderRename(activeFolder)}
                        type="button"
                      >
                        重命名
                      </button>
                      <button
                        className="flow-sidebar__context-item flow-sidebar__context-item--danger"
                        onClick={() => handleDeleteFolder(activeFolder.id)}
                        type="button"
                      >
                        删除文件夹
                      </button>
                    </>
                  )
                }

                return (
                  <>
                    <button
                      className="flow-sidebar__context-item"
                      onClick={() => handleToggleBoardPin(activeSummary.id)}
                      type="button"
                    >
                      {activeSummary.pinned ? '取消置顶' : '置顶'}
                    </button>
                    <button
                      className="flow-sidebar__context-item"
                      onClick={() => handleStartRename(activeSummary)}
                      type="button"
                    >
                      重命名
                    </button>
                    {activeSummary.folderId ? (
                      <button
                        className="flow-sidebar__context-item"
                        onClick={() => handleMoveBoardToFolder(activeSummary.id, undefined)}
                        type="button"
                      >
                        移出文件夹
                      </button>
                    ) : null}
                    <button
                      className="flow-sidebar__context-item flow-sidebar__context-item--danger"
                      onClick={() => handleDeleteBoard(activeSummary.id)}
                      type="button"
                    >
                      删除
                    </button>
                  </>
                )
              })()}
            </div>
          ) : null}
        </aside>
      ) : null}

      <div className="flow-page__main">
        <ReactFlowProvider>
          <FlowEditor
            boardSummaries={boardSummaries}
            flowId={flowId}
            isEmbedMode={isEmbedMode}
            isReadonly={isReadonly}
            key={`${flowId}:${isEmbedMode}:${isReadonly}`}
            onDocumentPersist={handleDocumentPersist}
            onFileActionHandleChange={handleRegisterFileActions}
            onLocalFileStateChange={handleLocalFileStateChange}
          />
        </ReactFlowProvider>
      </div>
    </div>
  )
}




