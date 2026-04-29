import { toPng } from 'html-to-image'
import { nanoid } from 'nanoid'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ReactFlow, {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  reconnectEdge,
  Background,
  BackgroundVariant,
  Controls,
  getNodesBounds,
  getViewportForBounds,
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
import { type AudioNodeData } from '../components/AudioNode'
import { type EditableTextNodeData, type NodeTone } from '../components/EditableTextNode'
import { type GroupFrameNodeData } from '../components/GroupFrameNode'
import { type ImageNodeData, type ImageToolMode } from '../components/ImageNode'
import { type BoardReferenceNodeData } from '../components/BoardReferenceNode'
import {
  BoardViewerOverlay,
  ImageViewerOverlay,
  type ImageViewerState,
  type VideoViewerState,
  VideoViewerOverlay,
  type BoardViewerState,
} from '../components/MediaViewerOverlays'
import {
  createMediaRuntimeStore,
  MediaRuntimeStoreProvider,
  type MediaPerformancePhase,
} from '../components/mediaRuntimeStore'
import {
  createNodeVisualInteractionStore,
  NodeVisualInteractionStoreProvider,
} from '../components/nodeVisualInteractionStore'
import {
  beginDragRenderVerification,
  beginPanRenderVerification,
  clearPanRenderVerification,
  clearDragRenderVerification,
  setPanRenderVerificationPhase,
  updatePanRenderVerification,
  updateDragRenderVerification,
} from '../components/dragRenderVerification'
import {
  recordCanvasInteractionPhaseDiagnostic,
  recordCanvasPerformanceDiagnostic,
  recordCanvasVisibilityDiagnostic,
} from '../components/canvasPerformanceDiagnostics'
import {
  flowDefaultEdgeOptions,
  flowEdgeTypes,
  flowNodeTypes,
  flowProOptions,
} from '../components/flowReactConfig'
import { type VideoNodeData } from '../components/VideoNode'
import {
  createImageAssetFromDataUrl,
  createImageAssetFromFile,
  exportImageAssetBundle,
  getImageAssets,
  importImageAssetBundle,
  type StoredImageAssetRecord,
} from '../lib/imageAssetStorage'
import {
  buildAttachedAudioNode,
  buildAttachedImageNode,
  buildAttachedVideoNode,
  fitAudioNodeSize,
  fitImageNodeSize,
  fitVideoNodeSize,
  toStoredAudioNode,
  toStoredImageNode,
  toStoredVideoNode,
} from '../lib/mediaNodeBuilders'
import {
  initializeProjectDirectory,
  loadProjectFromDirectory,
  migrateLegacyProjectToDirectory,
  parseLegacyProjectFile,
  saveProjectToDirectory,
} from '../lib/projectDirectoryStorage'
import {
  getFlowDocument,
  initFlowDocumentRuntime,
  markFlowDocumentSaved,
  setFlowDocument,
  type DirectoryRuntimeState,
  type FlowDocumentRuntime,
  type ProjectRuntimeMode,
} from '../lib/flowDocumentRuntime'
import {
  WHITEBOARD_PROJECT_MANIFEST_FILENAME,
} from '../lib/projectManifestStorage'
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
  cloneMiniMaxVoice,
  designMiniMaxVoice,
  generateMiniMaxImage,
  generateMiniMaxText,
  generateMiniMaxVideo,
  getMiniMaxBridgeBaseUrl,
  getMiniMaxStatus,
  synthesizeMiniMaxSpeech,
  type MiniMaxBridgeStatus,
} from '../lib/minimaxBridgeClient'
import {
  readAnytypeFlowBinding,
  writeAnytypeFlowBinding,
  type AnytypeFlowBinding,
} from '../lib/anytypeSyncStorage'
import {
  type StoredAudioNodeData,
  buildFlowProjectSnapshot,
  createFlowDocument,
  createFlowFolder,
  deleteFlowDocument,
  deleteFlowFolder,
  getDefaultFlowDocument,
  listFlowDocuments,
  listFlowFolders,
  parseFlowDocumentInput,
  readCurrentFlowProjectSnapshot,
  readFlowDocument,
  renameFlowFolder,
  sanitizeStoredNodeHierarchy,
  setFlowFolder,
  setFlowOrders,
  setFlowPinned,
  writeCurrentFlowProjectSnapshot,
  writeFlowDocument,
  type StoredFlowDocument,
  type StoredFlowFolder,
  type StoredFlowProjectSnapshot,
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
  deleteProjectFileHandle,
  deleteWorkspaceDirectoryHandle,
  getProjectFileHandle,
  getRecentProjectDirectoryHandle,
  getRecentProjectFileHandle,
  getWorkspaceDirectoryHandle,
  setProjectFileHandle,
  setRecentProjectDirectoryHandle,
  setRecentProjectFileHandle,
  setWorkspaceDirectoryHandle,
} from '../lib/localFileHandleStorage'
import { stripHtml } from '../runtime/utils'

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
const emptyFlowDocument: StoredFlowDocument = {
  id: '',
  title: '',
  updatedAt: new Date(0).toISOString(),
  canvasColor: 'mist',
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
}
const nodeConnectionSnapPadding = 72
const groupPaddingX = 28
const groupPaddingTop = 108
const groupPaddingBottom = 28
const videoPreviewConcurrencyLimit = 2
const boardDragMimeType = 'application/x-role-flow-board'
const viewportCullBufferMinPx = 640
const viewportCullBufferMaxPx = 1800
const viewportCullBufferRatio = 1.4
const viewportCullRetainBufferMinPx = 960
const viewportCullRetainBufferMaxPx = 2400
const viewportCullRetainBufferRatio = 1.9
const interactionVisibilityBufferMinPx = 480
const interactionVisibilityBufferMaxPx = 1280
const interactionVisibilityBufferRatio = 1.1
const interactionRenderShellBufferMinPx = 1200
const interactionRenderShellBufferMaxPx = 3200
const interactionRenderShellBufferRatio = 2.4
const mediaInteractionSettleDelayMs = 220
const interactionVisualSimplificationFlag = 'role-flow:disable-interaction-visual-simplification'
const viewportZoomInteractionEpsilon = 0.0001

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

type FlowNodeData = AudioNodeData | EditableTextNodeData | ImageNodeData | VideoNodeData | BoardReferenceNodeData | GroupFrameNodeData
type ActiveImageToolState = {
  nodeId: string
  mode: Exclude<ImageToolMode, null>
}

type DragInteractionState = {
  nodeIds: string[]
  nodePositions: Record<string, XYPosition>
}

type HoverInteractionState = {
  activeMediaNodeId: string | null
  hoveredVideoNodeIds: string[]
}

type ConnectionInteractionState = {
  previewTargetId: string | null
}

type InteractionState = {
  drag: DragInteractionState | null
}

type PositionNodeChange = Extract<NodeChange, { type: 'position' }>

type ViewportSize = {
  width: number
  height: number
}

type ViewportCullingRect = {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

type ViewportCullingResult<T extends StoredNodeData | FlowNodeData> = {
  rect: ViewportCullingRect | null
  retainRect: ViewportCullingRect | null
  visibleNodeIds: Set<string>
  visibleNodes: Array<Node<T>>
  retainedNodeIds: string[]
}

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

type ClipboardAudioPayload = {
  audioSrc?: string
  voiceId?: string
  voiceOrigin?: StoredAudioNodeData['voiceOrigin']
  description?: string
  transcript?: string
  duration?: number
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

function isLikelyImageFilename(name: string) {
  return /\.(png|jpe?g|webp|gif|bmp|avif|svg)(?:[?#].*)?$/i.test(name)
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

function inferImageMimeType(name: string) {
  const extension = name.split('.').pop()?.toLowerCase()

  switch (extension) {
    case 'png':
      return 'image/png'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    case 'bmp':
      return 'image/bmp'
    case 'avif':
      return 'image/avif'
    case 'svg':
      return 'image/svg+xml'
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

function isImageFileLike(file: File | null | undefined) {
  if (!file) {
    return false
  }

  return file.type.startsWith('image/') || isLikelyImageFilename(file.name)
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

function getImageDragPayload(items: DataTransferItemList, files: FileList) {
  const directFiles = getDroppedFiles(items, files).filter((file) => isImageFileLike(file))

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

function applyDragOverlay<T extends StoredNodeData | FlowNodeData>(
  sourceNodes: Array<Node<T>>,
  dragInteraction: DragInteractionState | null,
): Array<Node<T>> {
  if (!dragInteraction) {
    return sourceNodes
  }

  const draggedNodeIds = dragInteraction.nodeIds

  if (draggedNodeIds.length === 0) {
    return sourceNodes
  }

  let nextNodes: Array<Node<T>> | null = null

  for (const nodeId of draggedNodeIds) {
    const nextPosition = dragInteraction.nodePositions[nodeId]

    if (!nextPosition) {
      continue
    }

    const nodeIndex = sourceNodes.findIndex((node) => node.id === nodeId)

    if (nodeIndex === -1) {
      continue
    }

    const currentNode = (nextNodes ?? sourceNodes)[nodeIndex]

    if (currentNode.position.x === nextPosition.x && currentNode.position.y === nextPosition.y) {
      continue
    }

    if (!nextNodes) {
      nextNodes = sourceNodes.slice()
    }

    nextNodes[nodeIndex] = {
      ...currentNode,
      position: nextPosition,
    }
  }

  return nextNodes ?? sourceNodes
}

function getViewportCullingBuffer(viewportSize: ViewportSize) {
  return {
    x: Math.max(viewportCullBufferMinPx, Math.min(viewportCullBufferMaxPx, viewportSize.width * viewportCullBufferRatio)),
    y: Math.max(viewportCullBufferMinPx, Math.min(viewportCullBufferMaxPx, viewportSize.height * viewportCullBufferRatio)),
  }
}

function getViewportRetainCullingBuffer(viewportSize: ViewportSize) {
  return {
    x: Math.max(
      viewportCullRetainBufferMinPx,
      Math.min(viewportCullRetainBufferMaxPx, viewportSize.width * viewportCullRetainBufferRatio),
    ),
    y: Math.max(
      viewportCullRetainBufferMinPx,
      Math.min(viewportCullRetainBufferMaxPx, viewportSize.height * viewportCullRetainBufferRatio),
    ),
  }
}

function getInteractionVisibilityBuffer(viewportSize: ViewportSize) {
  return {
    x: Math.max(
      interactionVisibilityBufferMinPx,
      Math.min(interactionVisibilityBufferMaxPx, viewportSize.width * interactionVisibilityBufferRatio),
    ),
    y: Math.max(
      interactionVisibilityBufferMinPx,
      Math.min(interactionVisibilityBufferMaxPx, viewportSize.height * interactionVisibilityBufferRatio),
    ),
  }
}

function getInteractionRenderShellBuffer(viewportSize: ViewportSize) {
  return {
    x: Math.max(
      interactionRenderShellBufferMinPx,
      Math.min(interactionRenderShellBufferMaxPx, viewportSize.width * interactionRenderShellBufferRatio),
    ),
    y: Math.max(
      interactionRenderShellBufferMinPx,
      Math.min(interactionRenderShellBufferMaxPx, viewportSize.height * interactionRenderShellBufferRatio),
    ),
  }
}

function areNodeIdSetsEqual(left: Set<string>, right: Set<string>) {
  if (left.size !== right.size) {
    return false
  }

  for (const value of left) {
    if (!right.has(value)) {
      return false
    }
  }

  return true
}

function computeViewportCullingRect(
  viewport: Viewport,
  viewportSize: ViewportSize,
  buffer: { x: number; y: number },
): ViewportCullingRect | null {
  if (
    viewportSize.width <= 0 ||
    viewportSize.height <= 0 ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0
  ) {
    return null
  }

  return {
    minX: (-viewport.x - buffer.x) / viewport.zoom,
    minY: (-viewport.y - buffer.y) / viewport.zoom,
    maxX: (viewportSize.width - viewport.x + buffer.x) / viewport.zoom,
    maxY: (viewportSize.height - viewport.y + buffer.y) / viewport.zoom,
  }
}

function computeViewportCulling<T extends StoredNodeData | FlowNodeData>({
  nodes,
  viewport,
  viewportSize,
  forcedVisibleNodeIds,
  buffer,
  retainedVisibleNodeIds,
  retainBuffer,
}: {
  nodes: Array<Node<T>>
  viewport: Viewport
  viewportSize: ViewportSize
  forcedVisibleNodeIds?: Set<string>
  buffer?: { x: number; y: number }
  retainedVisibleNodeIds?: Set<string>
  retainBuffer?: { x: number; y: number }
}): ViewportCullingResult<T> {
  const rect = computeViewportCullingRect(viewport, viewportSize, buffer ?? getViewportCullingBuffer(viewportSize))
  const retainRect = computeViewportCullingRect(
    viewport,
    viewportSize,
    retainBuffer ?? getViewportRetainCullingBuffer(viewportSize),
  )

  if (!rect) {
    return {
      rect: null,
      retainRect: null,
      visibleNodeIds: new Set(nodes.filter((node) => !node.hidden).map((node) => node.id)),
      visibleNodes: nodes.filter((node) => !node.hidden),
      retainedNodeIds: [],
    }
  }

  const nodeMap = new Map(nodes.map((node) => [node.id, node] as const))
  const visibleNodes: Array<Node<T>> = []
  const visibleNodeIds = new Set<string>()
  const retainedNodeIds: string[] = []

  function includeAncestorNodes(node: Node<T>) {
    let currentParentId = node.parentNode

    while (currentParentId) {
      const parentNode = nodeMap.get(currentParentId)

      if (!parentNode || parentNode.hidden || visibleNodeIds.has(parentNode.id)) {
        break
      }

      visibleNodeIds.add(parentNode.id)
      currentParentId = parentNode.parentNode
    }
  }

  for (const node of nodes) {
    if (node.hidden) {
      continue
    }

    if (forcedVisibleNodeIds?.has(node.id)) {
      visibleNodes.push(node)
      visibleNodeIds.add(node.id)
      continue
    }

    const absolutePosition = getNodeAbsolutePosition(node, nodeMap)
    const size = getNodeSize(node)
    const right = absolutePosition.x + size.width
    const bottom = absolutePosition.y + size.height
    const intersects =
      right >= rect.minX &&
      absolutePosition.x <= rect.maxX &&
      bottom >= rect.minY &&
      absolutePosition.y <= rect.maxY
    const intersectsRetainRect =
      !intersects &&
      !!retainRect &&
      retainedVisibleNodeIds?.has(node.id) === true &&
      right >= retainRect.minX &&
      absolutePosition.x <= retainRect.maxX &&
      bottom >= retainRect.minY &&
      absolutePosition.y <= retainRect.maxY

    if (!intersects && !intersectsRetainRect) {
      continue
    }

    visibleNodes.push(node)
    visibleNodeIds.add(node.id)

    if (intersectsRetainRect) {
      retainedNodeIds.push(node.id)
    }
  }

  if (visibleNodeIds.size > 0) {
    for (const node of visibleNodes) {
      includeAncestorNodes(node)
    }
  }

  const orderedVisibleNodes =
    visibleNodeIds.size === visibleNodes.length
      ? visibleNodes
      : nodes.filter((node) => visibleNodeIds.has(node.id))

  return {
    rect,
    retainRect,
    visibleNodeIds,
    visibleNodes: orderedVisibleNodes,
    retainedNodeIds,
  }
}

function computeInteractionVisibleNodeIds<T extends StoredNodeData | FlowNodeData>({
  nodes,
  viewport,
  viewportSize,
  forcedVisibleNodeIds,
}: {
  nodes: Array<Node<T>>
  viewport: Viewport
  viewportSize: ViewportSize
  forcedVisibleNodeIds?: Set<string>
}) {
  return computeViewportCulling({
    nodes,
    viewport,
    viewportSize,
    forcedVisibleNodeIds,
    buffer: getInteractionVisibilityBuffer(viewportSize),
  }).visibleNodeIds
}

function computeRuntimeVisibleNodeIds<T extends StoredNodeData | FlowNodeData>({
  nodes,
  viewport,
  viewportSize,
  forcedVisibleNodeIds,
}: {
  nodes: Array<Node<T>>
  viewport: Viewport
  viewportSize: ViewportSize
  forcedVisibleNodeIds?: Set<string>
}) {
  if (
    viewportSize.width <= 0 ||
    viewportSize.height <= 0 ||
    !Number.isFinite(viewport.zoom) ||
    viewport.zoom <= 0
  ) {
    return new Set<string>()
  }

  const minX = -viewport.x / viewport.zoom
  const minY = -viewport.y / viewport.zoom
  const maxX = (viewportSize.width - viewport.x) / viewport.zoom
  const maxY = (viewportSize.height - viewport.y) / viewport.zoom
  const nodeMap = new Map(nodes.map((node) => [node.id, node] as const))
  const visibleNodeIds = new Set<string>()

  for (const node of nodes) {
    if (node.hidden) {
      continue
    }

    if (forcedVisibleNodeIds?.has(node.id)) {
      visibleNodeIds.add(node.id)
      continue
    }

    const absolutePosition = getNodeAbsolutePosition(node, nodeMap)
    const size = getNodeSize(node)
    const right = absolutePosition.x + size.width
    const bottom = absolutePosition.y + size.height

    if (
      right >= minX &&
      absolutePosition.x <= maxX &&
      bottom >= minY &&
      absolutePosition.y <= maxY
    ) {
      visibleNodeIds.add(node.id)
    }
  }

  return visibleNodeIds
}

function pickImportableImageFiles(files: File[]) {
  const seen = new Set<string>()

  return files.filter((file) => {
    if (!isImageFileLike(file)) {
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

function isLikelyImageUrl(value: string) {
  return /^data:image\//i.test(value) || /^https?:\/\//i.test(value) || isLikelyImageFilename(value)
}

function extractImageUrlsFromHtml(html: string) {
  if (typeof DOMParser === 'undefined' || !html.trim()) {
    return [] as string[]
  }

  const document = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(document.images)
    .map((image) => image.currentSrc || image.src)
    .filter((src): src is string => typeof src === 'string' && src.trim().length > 0)
}

function getDraggedImageUrls(dataTransfer: DataTransfer) {
  const sources = new Set<string>()
  const uriList = dataTransfer.getData('text/uri-list')
  const plainText = dataTransfer.getData('text/plain')
  const html = dataTransfer.getData('text/html')

  for (const line of uriList.split(/\r?\n/)) {
    const trimmed = line.trim()

    if (!trimmed || trimmed.startsWith('#') || !isLikelyImageUrl(trimmed)) {
      continue
    }

    sources.add(trimmed)
  }

  if (plainText.trim() && isLikelyImageUrl(plainText.trim())) {
    sources.add(plainText.trim())
  }

  for (const src of extractImageUrlsFromHtml(html)) {
    if (isLikelyImageUrl(src)) {
      sources.add(src)
    }
  }

  return Array.from(sources)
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
  createBlankProject: () => void | Promise<void>
  open: () => void | Promise<void>
  exportBoard: () => void | Promise<void>
  importBoard: () => void | Promise<void>
  importVideo: () => void | Promise<void>
  save: () => void | Promise<void>
  saveIfLinked: () => void | Promise<void>
  saveAs: () => void | Promise<void>
  chooseDirectory: () => void | Promise<void>
  openRecentProject: (projectId: string, lastFlowId?: string) => void | Promise<void>
}

type RecentLocalFileEntry = {
  projectId: string
  fileName: string
  updatedAt: string
  lastFlowId?: string
}

type PersistedProjectInfo = {
  id: string
  title: string
}

const recentLocalFilesStorageKey = 'role-flow:recent-local-projects'
const projectInfoStorageKey = 'role-flow:project-info'
const reservedBoardIds = new Set(['project-info'])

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
        typeof ((entry as RecentLocalFileEntry).projectId ?? (entry as { flowId?: string }).flowId) === 'string' &&
        typeof (entry as RecentLocalFileEntry).fileName === 'string' &&
        typeof (entry as RecentLocalFileEntry).updatedAt === 'string',
    ).map((entry) => ({
      projectId: entry.projectId ?? (entry as { flowId?: string }).flowId ?? 'local-project',
      fileName: entry.fileName,
      updatedAt: entry.updatedAt,
      lastFlowId: entry.lastFlowId,
    }))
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
  const deduped = readRecentLocalFiles().filter((item) => item.projectId !== entry.projectId && item.fileName !== entry.fileName)
  writeRecentLocalFiles([entry, ...deduped])
  return [entry, ...deduped].slice(0, 8)
}

function readPersistedProjectInfo(): PersistedProjectInfo {
  if (typeof window === 'undefined') {
    return {
      id: 'role-flow-project',
      title: '白板项目',
    }
  }

  try {
    const parsed = JSON.parse(window.localStorage.getItem(projectInfoStorageKey) ?? 'null') as Partial<PersistedProjectInfo> | null

    return {
      id: typeof parsed?.id === 'string' && parsed.id.trim().length > 0 ? parsed.id.trim() : 'role-flow-project',
      title: typeof parsed?.title === 'string' && parsed.title.trim().length > 0 ? parsed.title.trim() : '白板项目',
    }
  } catch {
    return {
      id: 'role-flow-project',
      title: '白板项目',
    }
  }
}

function writePersistedProjectInfo(info: PersistedProjectInfo) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(
    projectInfoStorageKey,
    JSON.stringify({
      id: info.id.trim() || 'role-flow-project',
      title: info.title.trim() || '白板项目',
    }),
  )
}

function sortBoardSummariesForSidebar(summaries: StoredFlowSummary[]) {
  return [...summaries].sort((left, right) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1
    }

    if (left.order !== right.order) {
      return left.order - right.order
    }

    return left.title.localeCompare(right.title, 'zh-Hans-CN') || left.id.localeCompare(right.id)
  })
}

function filterReservedBoardSummaries(summaries: StoredFlowSummary[]) {
  return summaries.filter((summary) => !reservedBoardIds.has(summary.id))
}

function buildBoardSummaryFromDocument(document: StoredFlowDocument, options?: {
  order?: number
  pinned?: boolean
  folderId?: string
}): StoredFlowSummary {
  return {
    id: document.id,
    title: document.title,
    updatedAt: document.updatedAt,
    pinned: options?.pinned ?? false,
    order: options?.order ?? 0,
    folderId: options?.folderId,
    canvasColor: document.canvasColor,
    nodeCount: document.nodes.length,
    edgeCount: document.edges.length,
    previewNodes: [],
  }
}

function createDirectoryFolder(name: string, order: number): StoredFlowFolder {
  return {
    id: `folder-${nanoid(8)}`,
    name: name.trim() || `新建文件夹 ${order + 1}`,
    order,
  }
}

type PortableFlowProject = {
  format: 'role-flow-project-v1'
  project: StoredFlowProjectSnapshot
  assets?: StoredImageAssetRecord[]
  videoAssets?: PortableVideoAssetRecord[]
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

function collectProjectImageAssetIds(project: Pick<StoredFlowProjectSnapshot, 'boards'>) {
  return Array.from(
    new Set(project.boards.flatMap((board) => collectDocumentImageAssetIds(board.document))),
  )
}

function collectProjectVideoAssetIds(project: Pick<StoredFlowProjectSnapshot, 'boards'>) {
  return Array.from(
    new Set(project.boards.flatMap((board) => collectDocumentVideoAssetIds(board.document))),
  )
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

async function createDroppedImageAsset(file: File, index: number): Promise<ClipboardImagePayload> {
  const normalizedFile =
    file.type.trim().length > 0
      ? file
      : new File([file], file.name, { type: inferImageMimeType(file.name) || 'image/png' })
  const asset = await createImageAssetFromFile(normalizedFile, {
    mimeType: normalizedFile.type || inferImageMimeType(file.name) || 'image/png',
  })
  const extension = file.name.split('.').pop() || 'image'

  return {
    assetId: asset.id,
    naturalWidth: asset.naturalWidth,
    naturalHeight: asset.naturalHeight,
    title: file.name || `图片 ${index + 1}.${extension}`,
  }
}

function buildDraggedImageTitle(url: string, index: number) {
  if (/^data:image\//i.test(url)) {
    const mimeTypeMatch = /^data:([^;,]+)[;,]/i.exec(url)
    const extension = mimeTypeMatch?.[1]?.split('/').pop() || 'image'
    return `网页图片 ${index + 1}.${extension}`
  }

  try {
    const parsedUrl = new URL(url)
    const fileName = decodeURIComponent(parsedUrl.pathname.split('/').pop() || '')
    return fileName || `网页图片 ${index + 1}`
  } catch {
    return `网页图片 ${index + 1}`
  }
}

async function createDraggedImageAssetFromUrl(url: string, index: number): Promise<ClipboardImagePayload> {
  if (/^data:image\//i.test(url)) {
    const asset = await createImageAssetFromDataUrl(url)

    return {
      assetId: asset.id,
      naturalWidth: asset.naturalWidth,
      naturalHeight: asset.naturalHeight,
      title: buildDraggedImageTitle(url, index),
    }
  }

  const response = await fetch(url, {
    mode: 'cors',
    credentials: 'omit',
    cache: 'force-cache',
  })

  if (!response.ok) {
    throw new Error('网页图片下载失败')
  }

  const blob = await response.blob()

  if (!blob.type.startsWith('image/') && !isLikelyImageFilename(url)) {
    throw new Error('拖入的网页资源不是支持的图片格式')
  }

  const asset = await createImageAssetFromFile(blob, {
    mimeType: blob.type || inferImageMimeType(url) || 'image/png',
  })

  return {
    assetId: asset.id,
    naturalWidth: asset.naturalWidth,
    naturalHeight: asset.naturalHeight,
    title: buildDraggedImageTitle(url, index),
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

function buildMiniMaxNodeTitle(prompt: string, fallback: string) {
  const collapsed = prompt.replace(/\s+/g, ' ').trim()

  if (!collapsed) {
    return fallback
  }

  return collapsed.length > 40 ? `${collapsed.slice(0, 40)}…` : collapsed
}

async function fetchBridgeBlob(url: string, options?: { fallbackMimeType?: string }) {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
  })

  if (!response.ok) {
    throw new Error('生成资源下载失败')
  }

  const blob = await response.blob()
  return blob.type ? blob : blob.slice(0, blob.size, options?.fallbackMimeType ?? 'application/octet-stream')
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

function isAudioNode(node: Node<StoredNodeData> | Node<FlowNodeData> | undefined | null) {
  return node?.type === 'audioNode'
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

  if (node?.type === 'audioNode') {
    const fittedSize = fitAudioNodeSize()

    return {
      width: fittedSize.width,
      height: fittedSize.height,
    }
  }

  return {
    width: node?.width ?? (typeof node?.style?.width === 'number' ? node.style.width : defaultNodeWidth),
    height: node?.height ?? (typeof node?.style?.height === 'number' ? node.style.height : defaultNodeHeight),
  }
}

function createStoredAudioNodeData(
  title = '音频节点',
  options?: {
    audioSrc?: string
    voiceId?: string
    voiceOrigin?: StoredAudioNodeData['voiceOrigin']
    description?: string
    transcript?: string
    duration?: number
  },
): StoredAudioNodeData {
  return {
    title,
    audioSrc: options?.audioSrc,
    voiceId: options?.voiceId,
    voiceOrigin: options?.voiceOrigin,
    description: options?.description,
    transcript: options?.transcript,
    duration: options?.duration,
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

function getNodeDepth(node: Node<StoredNodeData> | Node<FlowNodeData>, nodeMap: Map<string, Node<StoredNodeData> | Node<FlowNodeData>>) {
  let depth = 0
  let currentParentId = node.parentNode

  while (currentParentId) {
    const parentNode = nodeMap.get(currentParentId)

    if (!parentNode) {
      break
    }

    depth += 1
    currentParentId = parentNode.parentNode
  }

  return depth
}

function fitGroupsAroundChildren(
  sourceNodes: Array<Node<StoredNodeData> | Node<FlowNodeData>>,
  groupIds: Iterable<string>,
) {
  const requestedGroupIds = Array.from(new Set([...groupIds]))

  if (requestedGroupIds.length === 0) {
    return sourceNodes.map((node) => ({ ...node }))
  }

  const nextNodes = sourceNodes.map((node) => ({ ...node }))
  const requestedGroupIdSet = new Set(requestedGroupIds)
  const nodeMap = new Map(nextNodes.map((node) => [node.id, node]))
  const sortableGroups = requestedGroupIds
    .map((groupId) => nodeMap.get(groupId))
    .filter((node): node is Node<StoredNodeData> | Node<FlowNodeData> => !!node && isGroupNode(node))
    .sort((left, right) => getNodeDepth(right, nodeMap) - getNodeDepth(left, nodeMap))

  for (const groupNode of sortableGroups) {
    const directChildren = nextNodes.filter((node) => node.parentNode === groupNode.id)

    if (directChildren.length === 0) {
      continue
    }

    const refreshedNodeMap = new Map(nextNodes.map((node) => [node.id, node]))
    const parentNode = groupNode.parentNode ? refreshedNodeMap.get(groupNode.parentNode) ?? null : null
    const parentAbsolutePosition = parentNode ? getAbsoluteNodePosition(parentNode, refreshedNodeMap) : { x: 0, y: 0 }
    const absoluteChildren = directChildren.map((node) => ({
      node,
      absolutePosition: getAbsoluteNodePosition(node, refreshedNodeMap),
      size: getNodeSize(node),
    }))
    const bounds = absoluteChildren.reduce(
      (accumulator, entry) => ({
        minX: Math.min(accumulator.minX, entry.absolutePosition.x),
        minY: Math.min(accumulator.minY, entry.absolutePosition.y),
        maxX: Math.max(accumulator.maxX, entry.absolutePosition.x + entry.size.width),
        maxY: Math.max(accumulator.maxY, entry.absolutePosition.y + entry.size.height),
      }),
      {
        minX: Number.POSITIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      },
    )

    const nextGroupAbsolutePosition = {
      x: bounds.minX - groupPaddingX,
      y: bounds.minY - groupPaddingTop,
    }
    const nextGroupWidth = Math.max(220, bounds.maxX - bounds.minX + groupPaddingX * 2)
    const nextGroupHeight = Math.max(180, bounds.maxY - bounds.minY + groupPaddingTop + groupPaddingBottom)
    const nextGroupPosition = {
      x: nextGroupAbsolutePosition.x - parentAbsolutePosition.x,
      y: nextGroupAbsolutePosition.y - parentAbsolutePosition.y,
    }

    for (let index = 0; index < nextNodes.length; index += 1) {
      const currentNode = nextNodes[index]

      if (currentNode.id === groupNode.id && isGroupNode(currentNode)) {
        const currentGroupData = currentNode.data as StoredGroupNodeData | GroupFrameNodeData
        const isCollapsed = !!currentGroupData.collapsed

        nextNodes[index] = {
          ...currentNode,
          position: nextGroupPosition,
          style: {
            ...currentNode.style,
            width: isCollapsed
              ? (typeof currentNode.style?.width === 'number' ? currentNode.style.width : currentNode.width ?? defaultGroupWidth)
              : nextGroupWidth,
            height: isCollapsed
              ? (typeof currentNode.style?.height === 'number' ? currentNode.style.height : currentNode.height ?? defaultGroupHeight)
              : nextGroupHeight,
          },
          data: {
            ...currentGroupData,
            expandedWidth: nextGroupWidth,
            expandedHeight: nextGroupHeight,
          },
        }
        continue
      }

      if (currentNode.parentNode === groupNode.id) {
        const currentAbsolutePosition = getAbsoluteNodePosition(currentNode, refreshedNodeMap)
        nextNodes[index] = {
          ...currentNode,
          position: {
            x: currentAbsolutePosition.x - nextGroupAbsolutePosition.x,
            y: currentAbsolutePosition.y - nextGroupAbsolutePosition.y,
          },
        }
      }
    }

    if (requestedGroupIdSet.has(groupNode.parentNode ?? '')) {
      nodeMap.clear()
      nextNodes.forEach((node) => {
        nodeMap.set(node.id, node)
      })
    }
  }

  return nextNodes
}

function getDropTargetGroupForNode({
  draggedNode,
  allNodes,
}: {
  draggedNode: Node<StoredNodeData> | Node<FlowNodeData>
  allNodes: Array<Node<StoredNodeData> | Node<FlowNodeData>>
}) {
  if (isGroupNode(draggedNode)) {
    return null
  }

  const nodeMap = new Map(allNodes.map((node) => [node.id, node]))
  const draggedAbsolutePosition = getAbsoluteNodePosition(draggedNode, nodeMap)
  const draggedSize = getNodeSize(draggedNode)
  const centerX = draggedAbsolutePosition.x + draggedSize.width / 2
  const centerY = draggedAbsolutePosition.y + draggedSize.height / 2
  const blockedGroupIds = collectDescendantNodeIds([draggedNode.id], allNodes)
  let bestMatch: { node: Node<StoredNodeData> | Node<FlowNodeData>; area: number } | null = null

  for (const candidate of allNodes) {
    if (!isGroupNode(candidate) || blockedGroupIds.has(candidate.id) || isCollapsedGroupNode(candidate)) {
      continue
    }

    const candidateAbsolutePosition = getAbsoluteNodePosition(candidate, nodeMap)
    const candidateSize = getNodeSize(candidate)
    const left = candidateAbsolutePosition.x + 18
    const right = candidateAbsolutePosition.x + candidateSize.width - 18
    const top = candidateAbsolutePosition.y + groupPaddingTop
    const bottom = candidateAbsolutePosition.y + candidateSize.height - 18

    if (centerX < left || centerX > right || centerY < top || centerY > bottom) {
      continue
    }

    const area = candidateSize.width * candidateSize.height

    if (!bestMatch || area < bestMatch.area) {
      bestMatch = {
        node: candidate,
        area,
      }
    }
  }

  return bestMatch?.node ?? null
}

function FlowEditor({
  flowId,
  isEmbedMode,
  isReadonly,
  projectRuntimeMode,
  boardSummaries,
  flowFolders,
  onProjectSnapshotReplace,
  onDirectoryRuntimeLoad,
  onNavigateToBoard,
  onDocumentPersist,
  onLocalFileStateChange,
  onFileActionHandleChange,
  onCreateBoardRequest,
}: {
  flowId: string | null
  isEmbedMode: boolean
  isReadonly: boolean
  projectRuntimeMode: ProjectRuntimeMode
  boardSummaries: StoredFlowSummary[]
  flowFolders: StoredFlowFolder[]
  onProjectSnapshotReplace?: (snapshot: StoredFlowProjectSnapshot) => void
  onDirectoryRuntimeLoad?: (state: DirectoryRuntimeState) => void
  onNavigateToBoard?: (nextFlowId: string | null, replace?: boolean) => void
  onDocumentPersist?: (document: StoredFlowDocument) => void
  onLocalFileStateChange?: (state: { projectId: string; fileName: string; lastFlowId?: string }) => void
  onFileActionHandleChange?: (handle: LocalFileActionHandle | null) => void
  onCreateBoardRequest?: () => void
}) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const projectFileInputRef = useRef<HTMLInputElement>(null)
  const boardFileInputRef = useRef<HTMLInputElement>(null)
  const videoFileInputRef = useRef<HTMLInputElement>(null)
  const canvasPaletteRef = useRef<HTMLDivElement>(null)
  const tonePaletteRef = useRef<HTMLDivElement>(null)
  const titleFocusSnapshotRef = useRef(false)
  const nodeEditSnapshotRef = useRef<string | null>(null)
  const hasDraggedRef = useRef(false)
  const connectStartRef = useRef<{ nodeId: string; handleType?: string | null; handleId?: string | null } | null>(null)
  const edgeToolbarClickAnchorRef = useRef<{ edgeId: string; flowPosition: XYPosition } | null>(null)
  const autosaveTimerRef = useRef<number | null>(null)
  const mediaPerformanceSettleTimerRef = useRef<number | null>(null)
  const mediaViewportMoveEndTimerRef = useRef<number | null>(null)
  const mediaPerformanceFlagsRef = useRef({ dragging: false, viewportMoving: false })
  const viewportZoomInteractionRef = useRef(false)
  const exactVisibleNodeIdsRef = useRef<Set<string>>(new Set())
  const coarseVisibleNodeIdsRef = useRef<Set<string>>(new Set())
  const renderMountedNodeIdsRef = useRef<Set<string>>(new Set())
  const runtimeVisibleNodeIdsRef = useRef<Set<string>>(new Set())
  const renderedNodeIdsDebugRef = useRef<string[]>([])
  const renderedEdgeIdsDebugRef = useRef<string[]>([])
  const retainedRenderNodeIdsRef = useRef<Set<string>>(new Set())
  const recentCanvasDropRef = useRef<{ signature: string; timestamp: number } | null>(null)
  const hasInitializedRef = useRef(false)
  const hasUnsavedChangesRef = useRef(false)
  const migratingLegacyImageNodeIdsRef = useRef<Set<string>>(new Set())
  const autoCreatedWorkspaceFileRef = useRef<string | null>(null)
  const reactFlow = useReactFlow()
  const nodeTypesRef = useRef(flowNodeTypes)
  const edgeTypesRef = useRef(flowEdgeTypes)
  const defaultEdgeOptionsRef = useRef(flowDefaultEdgeOptions)
  const proOptionsRef = useRef(flowProOptions)
  const initialProjectInfo = useMemo(() => readPersistedProjectInfo(), [])
  const hasActiveBoard = typeof flowId === 'string' && flowId.trim().length > 0
  const activeFlowId = flowId ?? ''
  const initialDocument = useMemo(() => {
    if (!hasActiveBoard) {
      return emptyFlowDocument
    }

    return getFlowDocument(activeFlowId) ?? emptyFlowDocument
  }, [activeFlowId, hasActiveBoard])
  const interactionStateRef = useRef<InteractionState>({ drag: null })
  const mediaRuntimeStoreRef = useRef(createMediaRuntimeStore())
  const nodeVisualInteractionStoreRef = useRef(createNodeVisualInteractionStore())
  const [boardTitle, setBoardTitle] = useState(initialDocument.title)
  const [canvasColor, setCanvasColor] = useState<CanvasColorId>((initialDocument.canvasColor as CanvasColorId | undefined) ?? 'mist')
  const [nodes, setNodes] = useState<Array<Node<FlowNodeData>>>([])
  const [edges, setEdges] = useState(initialDocument.edges)
  const [interactionState, setInteractionState] = useState<InteractionState>({ drag: null })
  const [viewportSnapshot, setViewportSnapshot] = useState(initialDocument.viewport)
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([])
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([])
  const [gridVisible, setGridVisible] = useState(true)
  const [interactionRenderPhase, setInteractionRenderPhase] = useState<MediaPerformancePhase>('idle')
  const [viewportZoomInteractionActive, setViewportZoomInteractionActive] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [pastSnapshots, setPastSnapshots] = useState<FlowSnapshot[]>([])
  const [futureSnapshots, setFutureSnapshots] = useState<FlowSnapshot[]>([])
  const [lastSavedAt, setLastSavedAt] = useState(initialDocument.updatedAt)
  const [lastSaveMode, setLastSaveMode] = useState<'manual' | 'auto'>('manual')
  const [edgeToolbar, setEdgeToolbar] = useState<EdgeToolbarState>(null)
  const [connectionInteractionState, setConnectionInteractionState] = useState<ConnectionInteractionState>({
    previewTargetId: null,
  })
  const [activeImageTool, setActiveImageTool] = useState<ActiveImageToolState | null>(null)
  const [imageAssetMap, setImageAssetMap] = useState<Record<string, StoredImageAssetRecord>>({})
  const [videoAssetMap, setVideoAssetMap] = useState<Record<string, StoredVideoAssetRecord>>({})
  const [videoObjectUrlMap, setVideoObjectUrlMap] = useState<Record<string, string>>({})
  const [hoverInteractionState, setHoverInteractionState] = useState<HoverInteractionState>({
    activeMediaNodeId: null,
    hoveredVideoNodeIds: [],
  })
  const [imageViewer, setImageViewer] = useState<ImageViewerState | null>(null)
  const [videoViewer, setVideoViewer] = useState<VideoViewerState | null>(null)
  const [boardViewer, setBoardViewer] = useState<BoardViewerState | null>(null)
  const [canvasViewportSize, setCanvasViewportSize] = useState({ width: 0, height: 0 })
  const [canvasPaletteOpen, setCanvasPaletteOpen] = useState(false)
  const [tonePaletteOpen, setTonePaletteOpen] = useState(false)
  const [isDockOpen, setIsDockOpen] = useState(false)
  const [interactionVisualSimplificationDisabled] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem(interactionVisualSimplificationFlag) === '1',
  )
  const [anytypeBinding, setAnytypeBinding] = useState<AnytypeFlowBinding>(() => readAnytypeFlowBinding(activeFlowId))
  const [anytypeStatus, setAnytypeStatus] = useState<AnytypeBridgeStatus | null>(null)
  const [anytypeSpaces, setAnytypeSpaces] = useState<AnytypeSpace[]>([])
  const [anytypeBusy, setAnytypeBusy] = useState(false)
  const [anytypeMessage, setAnytypeMessage] = useState<string>('')
  const [minimaxStatus, setMiniMaxStatus] = useState<MiniMaxBridgeStatus | null>(null)
  const [minimaxBusyAction, setMiniMaxBusyAction] = useState<'text' | 'image' | 'video' | 'design-voice' | 'clone-voice' | 'speech' | 'status' | null>(null)
  const [minimaxPromptDraft, setMiniMaxPromptDraft] = useState('')
  const [minimaxVoiceDesignPrompt, setMiniMaxVoiceDesignPrompt] = useState('')
  const [minimaxVoicePreviewText, setMiniMaxVoicePreviewText] = useState('你好，我是你在白板里设计出来的新声音。')
  const [minimaxVoiceCloneIdDraft, setMiniMaxVoiceCloneIdDraft] = useState('')
  const [minimaxSpeechTextDraft, setMiniMaxSpeechTextDraft] = useState('这是一段用于验证声音设计和声音克隆节点的示例语音。')
  const [minimaxVoiceCloneSource, setMiniMaxVoiceCloneSource] = useState<{ fileName: string; dataUrl: string } | null>(null)
  const [minimaxMessage, setMiniMaxMessage] = useState('')
  const [localFileMessage, setLocalFileMessage] = useState('')
  const [localFileHandle, setLocalFileHandleState] = useState<FileSystemFileHandle | null>(null)
  const [localFileName, setLocalFileName] = useState('')
  const [localFilePathLabel, setLocalFilePathLabel] = useState('')
  const [projectId, setProjectId] = useState(initialProjectInfo.id)
  const [projectTitle, setProjectTitle] = useState(initialProjectInfo.title)
  const [workspaceDirectoryHandle, setWorkspaceDirectoryHandleState] = useState<FileSystemDirectoryHandle | null>(null)
  const [workspaceDirectoryName, setWorkspaceDirectoryName] = useState('')
  const recentImageImportRef = useRef<{ signature: string; timestamp: number } | null>(null)
  const recentVideoImportRef = useRef<{ signature: string; timestamp: number } | null>(null)
  const lastPersistedSignatureRef = useRef(getDocumentSignature(initialDocument))
  const videoObjectUrlCacheRef = useRef<Map<string, string>>(new Map())
  const toolbarTitle = hasActiveBoard ? boardTitle : projectTitle
  const boardSummaryMap = useMemo(
    () => Object.fromEntries(boardSummaries.map((summary) => [summary.id, summary])),
    [boardSummaries],
  )
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node] as const)), [nodes])
  const mediaNodes = useMemo(
    () => nodes.filter((node) => isImageNode(node) || isVideoNode(node)),
    [nodes],
  )
  const videoNodes = useMemo(() => nodes.filter((node) => isVideoNode(node)), [nodes])
  const nodeByIdRef = useRef(nodeById)
  const imageAssetMapRef = useRef(imageAssetMap)
  const videoAssetMapRef = useRef(videoAssetMap)
  const videoObjectUrlMapRef = useRef(videoObjectUrlMap)
  const draggedNodeIds = useMemo(
    () => new Set(interactionState.drag?.nodeIds ?? []),
    [interactionState.drag?.nodeIds],
  )
  const selectedSingleNode = selectedNodeIds.length === 1 ? nodeById.get(selectedNodeIds[0]) ?? null : null
  const selectedTextPrompt = useMemo(() => {
    if (selectedSingleNode?.type !== 'editableText') {
      return ''
    }

    const nodeData = selectedSingleNode.data as EditableTextNodeData
    return stripHtml(nodeData.contentHtml ?? '')
  }, [selectedSingleNode])
  const selectedAudioNode = useMemo(
    () => (selectedSingleNode && isAudioNode(selectedSingleNode) ? selectedSingleNode as Node<AudioNodeData> : null),
    [selectedSingleNode],
  )
  const shouldSimplifyInteractionVisuals =
    !interactionVisualSimplificationDisabled &&
    interactionRenderPhase !== 'idle'
  const shouldFreezeRenderedCulling = interactionRenderPhase !== 'idle'
  const shouldFreezeRenderedEdges = interactionRenderPhase !== 'idle'
  const shouldMountAllRenderedNodes = shouldFreezeRenderedCulling && viewportZoomInteractionActive
  const interactionRenderShellBuffer = useMemo(
    () => getInteractionRenderShellBuffer(canvasViewportSize),
    [canvasViewportSize],
  )

  const setViewportZoomInteraction = useCallback((active: boolean) => {
    if (viewportZoomInteractionRef.current === active) {
      return
    }

    viewportZoomInteractionRef.current = active
    setViewportZoomInteractionActive(active)
  }, [])

  useEffect(() => {
    nodeByIdRef.current = nodeById
  }, [nodeById])

  useEffect(() => {
    imageAssetMapRef.current = imageAssetMap
  }, [imageAssetMap])

  useEffect(() => {
    videoAssetMapRef.current = videoAssetMap
  }, [videoAssetMap])

  useEffect(() => {
    videoObjectUrlMapRef.current = videoObjectUrlMap
  }, [videoObjectUrlMap])

  useEffect(() => {
    if (interactionRenderPhase === 'idle') {
      setViewportZoomInteraction(false)
    }
  }, [interactionRenderPhase, setViewportZoomInteraction])

  useEffect(() => {
    setPanRenderVerificationPhase(interactionRenderPhase)
    recordCanvasPerformanceDiagnostic(
      {
        kind: 'interaction-visual-mode',
        component: 'FlowBoardPage',
        phase: interactionRenderPhase,
        simplified: shouldSimplifyInteractionVisuals,
        zoomShellFreeze: shouldMountAllRenderedNodes,
      },
      {
        state: {
          interactionVisualPhase: interactionRenderPhase,
          interactionVisualSimplified: shouldSimplifyInteractionVisuals,
          interactionZoomShellFreeze: shouldMountAllRenderedNodes,
        },
      },
    )
  }, [interactionRenderPhase, shouldMountAllRenderedNodes, shouldSimplifyInteractionVisuals])

  useEffect(() => {
    recordCanvasPerformanceDiagnostic(
      {
        kind: 'interaction-render-layer',
        component: 'FlowBoardPage',
        phase: interactionRenderPhase,
        renderedNodeCount: renderedNodeIdsDebugRef.current.length,
        renderedEdgeCount: renderedEdgeIdsDebugRef.current.length,
        renderedCullingMode: shouldMountAllRenderedNodes
          ? 'all-mounted-zoom'
          : shouldFreezeRenderedCulling
            ? 'coarse'
            : 'exact',
        renderedEdgeCullingMode: shouldFreezeRenderedEdges ? 'all-mounted' : 'exact',
        renderedShellBuffer: shouldFreezeRenderedCulling ? interactionRenderShellBuffer : null,
        controlsVisible: !isEmbedMode && !shouldSimplifyInteractionVisuals,
        backgroundVisible: gridVisible && !shouldSimplifyInteractionVisuals,
        internalVisibleElementCulling: false,
      },
      {
        state: {
          interactionRenderLayerPhase: interactionRenderPhase,
          interactionRenderedNodeCount: renderedNodeIdsDebugRef.current.length,
          interactionRenderedEdgeCount: renderedEdgeIdsDebugRef.current.length,
          interactionRenderedCullingMode: shouldMountAllRenderedNodes
            ? 'all-mounted-zoom'
            : shouldFreezeRenderedCulling
              ? 'coarse'
              : 'exact',
          interactionRenderedEdgeCullingMode: shouldFreezeRenderedEdges ? 'all-mounted' : 'exact',
          interactionRenderedShellBufferX: shouldFreezeRenderedCulling ? interactionRenderShellBuffer.x : 0,
          interactionRenderedShellBufferY: shouldFreezeRenderedCulling ? interactionRenderShellBuffer.y : 0,
          interactionInternalVisibleElementCulling: false,
        },
      },
    )
  }, [
    gridVisible,
    interactionRenderShellBuffer,
    interactionRenderPhase,
    isEmbedMode,
    shouldFreezeRenderedCulling,
    shouldFreezeRenderedEdges,
    shouldMountAllRenderedNodes,
    shouldSimplifyInteractionVisuals,
  ])

  const directUrl = useMemo(() => {
    if (typeof window === 'undefined') {
      return activeFlowId ? `/flow?id=${activeFlowId}` : '/flow'
    }

    const nextUrl = new URL(window.location.href)
    if (activeFlowId) {
      nextUrl.searchParams.set('id', activeFlowId)
    } else {
      nextUrl.searchParams.delete('id')
    }
    nextUrl.searchParams.delete('embed')
    nextUrl.searchParams.delete('readonly')
    return nextUrl.toString()
  }, [activeFlowId])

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

  const clearMediaPerformanceSettleTimer = useCallback(() => {
    if (mediaPerformanceSettleTimerRef.current !== null) {
      window.clearTimeout(mediaPerformanceSettleTimerRef.current)
      mediaPerformanceSettleTimerRef.current = null
    }
  }, [])

  const clearMediaViewportMoveEndTimer = useCallback(() => {
    if (mediaViewportMoveEndTimerRef.current !== null) {
      window.clearTimeout(mediaViewportMoveEndTimerRef.current)
      mediaViewportMoveEndTimerRef.current = null
    }
  }, [])

  const setMediaPerformancePhase = useCallback((phase: MediaPerformancePhase, viewportZoom?: number) => {
    const currentSnapshot = mediaRuntimeStoreRef.current.getPerformanceSnapshot()
    const nextZoom = viewportZoom ?? currentSnapshot.viewportZoom

    if (currentSnapshot.phase === phase && currentSnapshot.viewportZoom === nextZoom) {
      return
    }

    mediaRuntimeStoreRef.current.setPerformanceSnapshot({
      phase,
      viewportZoom: nextZoom,
    })
    setInteractionRenderPhase(phase)
    recordCanvasInteractionPhaseDiagnostic(phase, {
      viewportZoom: Number(nextZoom.toFixed(4)),
      dragging: mediaPerformanceFlagsRef.current.dragging,
      viewportMoving: mediaPerformanceFlagsRef.current.viewportMoving,
    })
  }, [])

  const syncMediaPerformanceMode = useCallback((viewportZoom?: number) => {
    const { dragging, viewportMoving } = mediaPerformanceFlagsRef.current
    const nextZoom = viewportZoom ?? mediaRuntimeStoreRef.current.getPerformanceSnapshot().viewportZoom

    if (dragging || viewportMoving) {
      clearMediaPerformanceSettleTimer()
      setMediaPerformancePhase('interactive', nextZoom)
      return
    }

    clearMediaPerformanceSettleTimer()
    setMediaPerformancePhase('settling', nextZoom)
    mediaPerformanceSettleTimerRef.current = window.setTimeout(() => {
      mediaPerformanceSettleTimerRef.current = null
      setMediaPerformancePhase('idle', nextZoom)
    }, mediaInteractionSettleDelayMs)
  }, [clearMediaPerformanceSettleTimer, setMediaPerformancePhase])

  const setMediaDraggingActive = useCallback((active: boolean) => {
    if (mediaPerformanceFlagsRef.current.dragging === active) {
      return
    }

    mediaPerformanceFlagsRef.current = {
      ...mediaPerformanceFlagsRef.current,
      dragging: active,
    }
    syncMediaPerformanceMode()
  }, [syncMediaPerformanceMode])

  const setMediaViewportMovingActive = useCallback((active: boolean, viewportZoom?: number) => {
    if (
      mediaPerformanceFlagsRef.current.viewportMoving === active &&
      viewportZoom === undefined
    ) {
      return
    }

    mediaPerformanceFlagsRef.current = {
      ...mediaPerformanceFlagsRef.current,
      viewportMoving: active,
    }
    syncMediaPerformanceMode(viewportZoom)
  }, [syncMediaPerformanceMode])

  const visibleVideoNodeIds = useMemo(() => {
    if (canvasViewportSize.width <= 0 || canvasViewportSize.height <= 0) {
      return new Set<string>()
    }

    const minX = -viewportSnapshot.x / viewportSnapshot.zoom
    const minY = -viewportSnapshot.y / viewportSnapshot.zoom
    const maxX = (canvasViewportSize.width - viewportSnapshot.x) / viewportSnapshot.zoom
    const maxY = (canvasViewportSize.height - viewportSnapshot.y) / viewportSnapshot.zoom
    return new Set(
      videoNodes
        .filter((node) => {
          const absolutePosition = getNodeAbsolutePosition(node, nodeById)
          const size = getNodeSize(node)
          const right = absolutePosition.x + size.width
          const bottom = absolutePosition.y + size.height

          return right >= minX && absolutePosition.x <= maxX && bottom >= minY && absolutePosition.y <= maxY
        })
        .map((node) => node.id),
    )
  }, [canvasViewportSize.height, canvasViewportSize.width, nodeById, videoNodes, viewportSnapshot.x, viewportSnapshot.y, viewportSnapshot.zoom])

  const autoplayVideoNodeIds = useMemo(() => {
    const visibleHoveredIds = hoverInteractionState.hoveredVideoNodeIds.filter((nodeId) => visibleVideoNodeIds.has(nodeId))
    return new Set(visibleHoveredIds.slice(-videoPreviewConcurrencyLimit))
  }, [hoverInteractionState.hoveredVideoNodeIds, visibleVideoNodeIds])

  const applyNodeVisualInteractionSnapshot = useCallback((
    runtimeVisibleNodeIds = runtimeVisibleNodeIdsRef.current,
    renderMountedNodeIds = renderMountedNodeIdsRef.current,
  ) => {
    nodeVisualInteractionStoreRef.current.setSnapshot({
      previewTargetId: connectionInteractionState.previewTargetId,
      activeImageTool,
      autoplayVideoNodeIds,
      renderMountedNodeIds,
      runtimeVisibleNodeIds,
    })
  }, [activeImageTool, autoplayVideoNodeIds, connectionInteractionState.previewTargetId])

  const commitRuntimeVisibleNodeIds = useCallback(({
    nextVisibleNodeIds,
    mode,
    reason,
    viewport,
  }: {
    nextVisibleNodeIds: Set<string>
    mode: 'coarse' | 'exact'
    reason: string
    viewport: Viewport
  }) => {
    const previousVisibleNodeIds = runtimeVisibleNodeIdsRef.current
    const enteredNodeIds = Array.from(nextVisibleNodeIds).filter((nodeId) => !previousVisibleNodeIds.has(nodeId))
    const exitedNodeIds = Array.from(previousVisibleNodeIds).filter((nodeId) => !nextVisibleNodeIds.has(nodeId))
    const didChange = !areNodeIdSetsEqual(previousVisibleNodeIds, nextVisibleNodeIds)

    runtimeVisibleNodeIdsRef.current = nextVisibleNodeIds

    if (!didChange) {
      return
    }

    recordCanvasVisibilityDiagnostic({
      mode,
      reason,
      total: nextVisibleNodeIds.size,
      entered: enteredNodeIds,
      exited: exitedNodeIds,
      viewport,
      phase: mediaRuntimeStoreRef.current.getPerformanceSnapshot().phase,
    })

    applyNodeVisualInteractionSnapshot(nextVisibleNodeIds)
  }, [applyNodeVisualInteractionSnapshot])

  const applyExactRuntimeVisibleNodeIds = useCallback((viewport?: Viewport, reason = 'idle-sync') => {
    const nextViewport = viewport ?? (
      reactFlow.viewportInitialized
        ? reactFlow.getViewport()
        : viewportSnapshot
    )
    const nextVisibleNodeIds = computeRuntimeVisibleNodeIds({
      nodes: mediaNodes,
      viewport: nextViewport,
      viewportSize: canvasViewportSize,
      forcedVisibleNodeIds: draggedNodeIds,
    })

    exactVisibleNodeIdsRef.current = nextVisibleNodeIds
    commitRuntimeVisibleNodeIds({
      nextVisibleNodeIds,
      mode: 'exact',
      reason,
      viewport: nextViewport,
    })
  }, [
    canvasViewportSize,
    commitRuntimeVisibleNodeIds,
    draggedNodeIds,
    mediaNodes,
    reactFlow,
    viewportSnapshot,
  ])

  const applyCoarseRuntimeVisibleNodeIds = useCallback((viewport?: Viewport, reason = 'interaction-freeze') => {
    const nextViewport = viewport ?? (
      reactFlow.viewportInitialized
        ? reactFlow.getViewport()
        : viewportSnapshot
    )
    const nextVisibleNodeIds = computeInteractionVisibleNodeIds({
      nodes: mediaNodes,
      viewport: nextViewport,
      viewportSize: canvasViewportSize,
      forcedVisibleNodeIds: draggedNodeIds,
    })

    coarseVisibleNodeIdsRef.current = nextVisibleNodeIds
    commitRuntimeVisibleNodeIds({
      nextVisibleNodeIds,
      mode: 'coarse',
      reason,
      viewport: nextViewport,
    })
  }, [
    canvasViewportSize,
    commitRuntimeVisibleNodeIds,
    draggedNodeIds,
    mediaNodes,
    reactFlow,
    viewportSnapshot,
  ])

  useLayoutEffect(() => {
    mediaRuntimeStoreRef.current.setImageAssetMap(imageAssetMap)
  }, [imageAssetMap])

  useLayoutEffect(() => {
    mediaRuntimeStoreRef.current.setVideoAssetMap(videoAssetMap)
  }, [videoAssetMap])

  useLayoutEffect(() => {
    mediaRuntimeStoreRef.current.setVideoObjectUrlMap(videoObjectUrlMap)
  }, [videoObjectUrlMap])

  useLayoutEffect(() => {
    applyNodeVisualInteractionSnapshot()
  }, [applyNodeVisualInteractionSnapshot])

  useLayoutEffect(() => {
    if (mediaPerformanceFlagsRef.current.viewportMoving) {
      return
    }

    applyExactRuntimeVisibleNodeIds()
  }, [applyExactRuntimeVisibleNodeIds])

  useEffect(() => {
    const activeVideoIds = new Set(videoNodes.map((node) => node.id))
    setHoverInteractionState((currentState) => {
      const nextIds = currentState.hoveredVideoNodeIds.filter((nodeId) => activeVideoIds.has(nodeId))

      if (nextIds.length === currentState.hoveredVideoNodeIds.length) {
        return currentState
      }

      return {
        ...currentState,
        hoveredVideoNodeIds: nextIds,
      }
    })
  }, [videoNodes])

  useEffect(() => () => {
    clearMediaViewportMoveEndTimer()
    clearMediaPerformanceSettleTimer()
    mediaRuntimeStoreRef.current.reset()
    nodeVisualInteractionStoreRef.current.reset()
  }, [clearMediaPerformanceSettleTimer, clearMediaViewportMoveEndTimer])

  useEffect(() => {
    let cancelled = false

    async function restoreProjectFileHandle() {
      const nextHandle = await getProjectFileHandle()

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
        await deleteProjectFileHandle()

        if (!cancelled) {
          setLocalFileHandleState(null)
          setLocalFileName('')
          setLocalFilePathLabel('')
        }
      }
    }

    void restoreProjectFileHandle()

    return () => {
      cancelled = true
    }
  }, [])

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
    writePersistedProjectInfo({
      id: projectId,
      title: projectTitle,
    })
  }, [projectId, projectTitle])

  useEffect(() => {
    onLocalFileStateChange?.({
      projectId,
      fileName: localFileName,
      lastFlowId: hasActiveBoard ? activeFlowId : undefined,
    })
  }, [activeFlowId, hasActiveBoard, localFileName, onLocalFileStateChange, projectId])

  useEffect(() => {
    setIsDockOpen(false)
    setCanvasPaletteOpen(false)
    setTonePaletteOpen(false)
  }, [activeFlowId])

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
        onTitleChange: (nodeId: string, nextValue: string) => void
        onAudioTitleChange: (nodeId: string, nextValue: string) => void
        onContentChange: (nodeId: string, nextValue: string) => void
        onImageTitleChange: (nodeId: string, nextValue: string) => void
        onImageOverlayChange: (nodeId: string, nextValue: StoredImageOverlayStroke[]) => void
        onImageToolChange: (nodeId: string, nextValue: ImageToolMode) => void
        onImageViewerOpen: (nodeId: string) => void
        onVideoTitleChange: (nodeId: string, nextValue: string) => void
        onVideoViewerOpen: (nodeId: string) => void
        onVideoHoverChange: (nodeId: string, hovered: boolean) => void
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
      sanitizeStoredNodeHierarchy(sourceNodes).map((node) => {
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
          return buildAttachedImageNode(node as Node<StoredImageNodeData>, {
            readOnly: options.readOnly,
            groupedChildZIndex,
            onTitleChange: options.onImageTitleChange,
            onOverlayChange: options.onImageOverlayChange,
            onToolChange: options.onImageToolChange,
            onOpenViewer: options.onImageViewerOpen,
            onResizeStateChange: options.onImageResizeStateChange,
            onEditStart: options.onEditStart,
            onEditEnd: options.onEditEnd,
          })
        }

        if (node.type === 'audioNode') {
          return buildAttachedAudioNode(node as Node<StoredAudioNodeData>, {
            readOnly: options.readOnly,
            groupedChildZIndex,
            onTitleChange: options.onAudioTitleChange,
            onEditStart: options.onEditStart,
            onEditEnd: options.onEditEnd,
          })
        }

        if (node.type === 'videoNode') {
          return buildAttachedVideoNode(node as Node<StoredVideoNodeData>, {
            readOnly: options.readOnly,
            groupedChildZIndex,
            onTitleChange: options.onVideoTitleChange,
            onOpenViewer: options.onVideoViewerOpen,
            onHoverChange: options.onVideoHoverChange,
            onResizeStateChange: options.onVideoResizeStateChange,
            onEditStart: options.onEditStart,
            onEditEnd: options.onEditEnd,
          })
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
          return toStoredImageNode(node as Node<ImageNodeData>)
        }

        if (isAudioNode(node)) {
          return toStoredAudioNode(node as Node<AudioNodeData>)
        }

        if (isVideoNode(node)) {
          return toStoredVideoNode(node as Node<VideoNodeData>)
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
  const storedCanvasNodes = useMemo(() => toStoredNodes(nodes), [nodes, toStoredNodes])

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

  const handleAudioTitleChange = useCallback((nodeId: string, nextTitle: string) => {
    if (isReadonly) {
      return
    }

    hasUnsavedChangesRef.current = true
    setNodes((currentNodes) =>
      currentNodes.map((node) =>
        node.id === nodeId && isAudioNode(node)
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
    setHoverInteractionState((currentState) => {
      const nextActiveMediaNodeId = nextValue
        ? nodeId
        : currentState.activeMediaNodeId === nodeId
          ? null
          : currentState.activeMediaNodeId

      return nextActiveMediaNodeId === currentState.activeMediaNodeId
        ? currentState
        : {
            ...currentState,
            activeMediaNodeId: nextActiveMediaNodeId,
          }
    })
  }, [])

  const handleVideoResizeStateChange = useCallback((nodeId: string, nextValue: boolean) => {
    setHoverInteractionState((currentState) => {
      const nextActiveMediaNodeId = nextValue
        ? nodeId
        : currentState.activeMediaNodeId === nodeId
          ? null
          : currentState.activeMediaNodeId

      return nextActiveMediaNodeId === currentState.activeMediaNodeId
        ? currentState
        : {
            ...currentState,
            activeMediaNodeId: nextActiveMediaNodeId,
          }
    })
  }, [])

  const handleOpenImageViewer = useCallback((nodeId: string) => {
    const activeNode = nodeByIdRef.current.get(nodeId)

    if (!activeNode || !isImageNode(activeNode)) {
      return
    }

    const imageData = activeNode.data as ImageNodeData
    const src = imageData.assetId
      ? imageAssetMapRef.current[imageData.assetId]?.variants.full ?? imageData.imageSrc ?? ''
      : imageData.imageSrc ?? ''

    if (!src) {
      return
    }

    setImageViewer({
      nodeId,
      assetId: imageData.assetId,
      src,
      title: imageData.title,
    })
  }, [])

  const handleOpenVideoViewer = useCallback((nodeId: string) => {
    const activeNode = nodeByIdRef.current.get(nodeId)

    if (!activeNode || !isVideoNode(activeNode)) {
      return
    }

    const videoData = activeNode.data as VideoNodeData
    const src = videoData.assetId ? videoObjectUrlMapRef.current[videoData.assetId] ?? '' : ''

    if (!src) {
      return
    }

    setVideoViewer({
      nodeId,
      assetId: videoData.assetId,
      src,
      title: videoData.title,
      posterSrc: videoAssetMapRef.current[videoData.assetId ?? '']?.posterSrc ?? videoData.posterSrc,
      duration: videoData.duration,
    })
  }, [])

  const handleVideoHoverChange = useCallback((nodeId: string, hovered: boolean) => {
    setHoverInteractionState((currentState) => {
      const isAlreadyHovered = currentState.hoveredVideoNodeIds.includes(nodeId)

      if (hovered && isAlreadyHovered) {
        return currentState
      }

      if (!hovered && !isAlreadyHovered) {
        return currentState
      }

      const nextHoveredVideoNodeIds = currentState.hoveredVideoNodeIds.filter((currentNodeId) => currentNodeId !== nodeId)

      if (!hovered) {
        return {
          ...currentState,
          hoveredVideoNodeIds: nextHoveredVideoNodeIds,
        }
      }

      return {
        ...currentState,
        hoveredVideoNodeIds: [...nextHoveredVideoNodeIds, nodeId],
      }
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
      onTitleChange: handleNodeTitleChange,
      onAudioTitleChange: handleAudioTitleChange,
      onContentChange: handleNodeContentChange,
      onImageTitleChange: handleImageTitleChange,
      onImageOverlayChange: handleImageOverlayChange,
      onImageToolChange: handleImageToolChange,
      onImageViewerOpen: handleOpenImageViewer,
      onVideoTitleChange: handleVideoTitleChange,
      onVideoViewerOpen: handleOpenVideoViewer,
      onVideoHoverChange: handleVideoHoverChange,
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
    [handleAudioTitleChange, handleGroupCollapseToggle, handleGroupFillChange, handleGroupTitleChange, handleImageOverlayChange, handleImageResizeStateChange, handleImageTitleChange, handleImageToolChange, handleNodeContentChange, handleNodeEditEnd, handleNodeEditStart, handleNodeTitleChange, handleOpenBoardReference, handleOpenImageViewer, handleOpenVideoViewer, handlePreviewBoardReference, handleVideoHoverChange, handleVideoResizeStateChange, handleVideoTitleChange, isReadonly],
  )

  useEffect(() => {
    hasInitializedRef.current = false
    hasUnsavedChangesRef.current = false
    edgeToolbarClickAnchorRef.current = null
    lastPersistedSignatureRef.current = getDocumentSignature(initialDocument)
    interactionStateRef.current = { drag: null }
    mediaPerformanceFlagsRef.current = { dragging: false, viewportMoving: false }
    viewportZoomInteractionRef.current = false
    exactVisibleNodeIdsRef.current = new Set()
    coarseVisibleNodeIdsRef.current = new Set()
    renderMountedNodeIdsRef.current = new Set()
    runtimeVisibleNodeIdsRef.current = new Set()
    renderedNodeIdsDebugRef.current = []
    renderedEdgeIdsDebugRef.current = []
    retainedRenderNodeIdsRef.current = new Set()
    clearMediaViewportMoveEndTimer()
    clearMediaPerformanceSettleTimer()
    setMediaPerformancePhase('idle', initialDocument.viewport.zoom)
    setBoardTitle(initialDocument.title)
    setCanvasColor((initialDocument.canvasColor as CanvasColorId | undefined) ?? 'mist')
    setEdges(initialDocument.edges)
    setInteractionState({ drag: null })
    setViewportZoomInteractionActive(false)
    setViewportSnapshot(initialDocument.viewport)
    setLastSavedAt(initialDocument.updatedAt)
    setLastSaveMode('manual')
    setSelectedNodeIds([])
    setSelectedEdgeIds([])
    setActiveImageTool(null)
    setConnectionInteractionState({ previewTargetId: null })
    setHoverInteractionState({
      activeMediaNodeId: null,
      hoveredVideoNodeIds: [],
    })
    setImageViewer(null)
    setVideoViewer(null)
    setBoardViewer(null)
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
    setAnytypeBinding(readAnytypeFlowBinding(activeFlowId))
  }, [activeFlowId])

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

    const activeNode = nodeById.get(imageViewer.nodeId)

    if (!activeNode || !isImageNode(activeNode)) {
      setImageViewer(null)
      return
    }

    const imageData = activeNode.data as ImageNodeData
    const nextSrc = imageData.assetId ? imageAssetMap[imageData.assetId]?.variants.full ?? imageData.imageSrc ?? '' : imageData.imageSrc ?? ''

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
  }, [imageAssetMap, imageViewer, nodeById])

  useEffect(() => {
    if (!videoViewer) {
      return
    }

    const activeNode = nodeById.get(videoViewer.nodeId)

    if (!activeNode || !isVideoNode(activeNode)) {
      setVideoViewer(null)
      return
    }

    const videoData = activeNode.data as VideoNodeData
    const nextSrc = videoData.assetId ? videoObjectUrlMap[videoData.assetId] ?? '' : ''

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
  }, [nodeById, videoAssetMap, videoObjectUrlMap, videoViewer])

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

  const hasAnytypeSetup = useMemo(
    () =>
      anytypeBinding.syncEnabled ||
      anytypeBinding.spaceId.trim().length > 0 ||
      (anytypeBinding.objectId?.trim().length ?? 0) > 0,
    [anytypeBinding],
  )

  const refreshAnytypeStatus = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setAnytypeMessage('')
    }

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
      if (!options?.silent) {
        setAnytypeMessage(error instanceof Error ? error.message : 'Anytype bridge 不可用')
      }
    }
  }, [])

  const anytypeStatusHint = useMemo(() => {
    if (anytypeStatus?.connected) {
      return `已连接 Anytype API${anytypeBinding.objectId ? ` · 对象 ${anytypeBinding.objectId}` : ''}`
    }

    if (hasAnytypeSetup) {
      return 'Anytype 未连接。请启动 Anytype Desktop 和本地 bridge，或点击“刷新状态”。'
    }

    return 'Anytype 状态未检查。需要时点击“连接 Anytype”或“刷新状态”。'
  }, [anytypeBinding.objectId, anytypeStatus?.connected, hasAnytypeSetup])

  useEffect(() => {
    if (isEmbedMode || isReadonly || !hasAnytypeSetup) {
      return
    }

    void refreshAnytypeStatus({ silent: true })
  }, [hasAnytypeSetup, isEmbedMode, isReadonly, refreshAnytypeStatus])

  const refreshMiniMaxStatus = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setMiniMaxMessage('')
      setMiniMaxBusyAction('status')
    }

    try {
      const status = await getMiniMaxStatus()
      setMiniMaxStatus(status)

      if (!options?.silent && !status.connected) {
        setMiniMaxMessage(status.error ?? 'MiniMax bridge 未连接。')
      }
    } catch (error) {
      setMiniMaxStatus(null)
      if (!options?.silent) {
        setMiniMaxMessage(error instanceof Error ? error.message : 'MiniMax bridge 不可用')
      }
    } finally {
      if (!options?.silent) {
        setMiniMaxBusyAction((current) => (current === 'status' ? null : current))
      }
    }
  }, [])

  const minimaxStatusHint = useMemo(() => {
    if (minimaxStatus?.connected) {
      return `已连接 MiniMax · 区域 ${minimaxStatus.region ?? 'unknown'}`
    }

    if (minimaxStatus?.error) {
      return minimaxStatus.error
    }

    return 'MiniMax 状态未检查。点击“刷新状态”确认本地 bridge 和认证状态。'
  }, [minimaxStatus?.connected, minimaxStatus?.error, minimaxStatus?.region])

  useEffect(() => {
    if (isEmbedMode || isReadonly) {
      return
    }

    void refreshMiniMaxStatus({ silent: true })
  }, [isEmbedMode, isReadonly, refreshMiniMaxStatus])

  const collapsedDescendantNodeIds = useMemo(
    () => getCollapsedDescendantNodeIds(nodes),
    [nodes],
  )

  const preparedNodes = useMemo(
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

  const preparedEdges = useMemo(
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

  const viewportCulling = useMemo(
    () =>
      computeViewportCulling({
        nodes: preparedNodes,
        viewport: viewportSnapshot,
        viewportSize: canvasViewportSize,
        forcedVisibleNodeIds: draggedNodeIds,
        buffer: shouldFreezeRenderedCulling ? interactionRenderShellBuffer : undefined,
        retainedVisibleNodeIds: retainedRenderNodeIdsRef.current,
      }),
    [canvasViewportSize, draggedNodeIds, interactionRenderShellBuffer, preparedNodes, shouldFreezeRenderedCulling, viewportSnapshot],
  )

  const renderedNodes = useMemo(
    () => applyDragOverlay(shouldMountAllRenderedNodes ? preparedNodes : viewportCulling.visibleNodes, interactionState.drag),
    [interactionState.drag, preparedNodes, shouldMountAllRenderedNodes, viewportCulling.visibleNodes],
  )

  useEffect(() => {
    retainedRenderNodeIdsRef.current = new Set(viewportCulling.visibleNodeIds)
  }, [viewportCulling.visibleNodeIds])

  useEffect(() => {
    const nextIds = renderedNodes.map((node) => node.id)
    const previousIds = renderedNodeIdsDebugRef.current
    const previousSet = new Set(previousIds)
    const nextSet = new Set(nextIds)
    const added = nextIds.filter((id) => !previousSet.has(id))
    const removed = previousIds.filter((id) => !nextSet.has(id))

    if (added.length > 0 || removed.length > 0) {
      recordCanvasPerformanceDiagnostic(
        {
          kind: 'rendered-nodes-change',
          component: 'FlowBoardPage',
          total: nextIds.length,
          added,
          removed,
        },
        {
          counter: 'renderedNodeSetChanges',
        },
      )
    }

    renderedNodeIdsDebugRef.current = nextIds
    renderMountedNodeIdsRef.current = nextSet
    applyNodeVisualInteractionSnapshot(runtimeVisibleNodeIdsRef.current, nextSet)
  }, [applyNodeVisualInteractionSnapshot, renderedNodes])

  useEffect(() => {
    if (viewportCulling.retainedNodeIds.length === 0) {
      return
    }

    recordCanvasPerformanceDiagnostic(
      {
        kind: 'rendered-node-retain',
        component: 'FlowBoardPage',
        total: viewportCulling.retainedNodeIds.length,
        nodeIds: viewportCulling.retainedNodeIds,
      },
      {
        counter: 'renderedNodeRetains',
      },
    )
  }, [viewportCulling.retainedNodeIds])

  const renderedEdges = useMemo(
    () => {
      if (shouldFreezeRenderedEdges) {
        return preparedEdges
      }

      return preparedEdges.filter(
        (edge) =>
          viewportCulling.visibleNodeIds.has(edge.source) ||
          viewportCulling.visibleNodeIds.has(edge.target),
      )
    },
    [preparedEdges, shouldFreezeRenderedEdges, viewportCulling.visibleNodeIds],
  )

  useEffect(() => {
    const nextIds = renderedEdges.map((edge) => edge.id)
    const previousIds = renderedEdgeIdsDebugRef.current
    const previousSet = new Set(previousIds)
    const nextSet = new Set(nextIds)
    const added = nextIds.filter((id) => !previousSet.has(id))
    const removed = previousIds.filter((id) => !nextSet.has(id))

    if (added.length > 0 || removed.length > 0) {
      recordCanvasPerformanceDiagnostic(
        {
          kind: 'rendered-edges-change',
          component: 'FlowBoardPage',
          total: nextIds.length,
          added,
          removed,
        },
        {
          counter: 'renderedEdgeSetChanges',
        },
      )
    }

    renderedEdgeIdsDebugRef.current = nextIds
  }, [renderedEdges])

  useEffect(() => {
    if (!activeImageTool) {
      return
    }

    const activeNode = nodeById.get(activeImageTool.nodeId)

    if (!activeNode || !isImageNode(activeNode) || !selectedNodeIds.includes(activeImageTool.nodeId)) {
      setActiveImageTool(null)
    }
  }, [activeImageTool, nodeById, selectedNodeIds])

  function restoreSnapshot(snapshot: FlowSnapshot) {
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    interactionStateRef.current = { drag: null }
    mediaPerformanceFlagsRef.current = { dragging: false, viewportMoving: false }
    viewportZoomInteractionRef.current = false
    exactVisibleNodeIdsRef.current = new Set()
    coarseVisibleNodeIdsRef.current = new Set()
    renderMountedNodeIdsRef.current = new Set()
    runtimeVisibleNodeIdsRef.current = new Set()
    renderedNodeIdsDebugRef.current = []
    renderedEdgeIdsDebugRef.current = []
    retainedRenderNodeIdsRef.current = new Set()
    clearMediaViewportMoveEndTimer()
    clearMediaPerformanceSettleTimer()
    setMediaPerformancePhase('idle', snapshot.viewport.zoom)
    clearDragRenderVerification()
    setBoardTitle(snapshot.title)
    setCanvasColor(snapshot.canvasColor)
    setNodes(attachNodeHandlers(snapshot.nodes, editorHandlers))
    setEdges(snapshot.edges)
    setInteractionState({ drag: null })
    setViewportZoomInteractionActive(false)
    setViewportSnapshot(snapshot.viewport)
    setSelectedNodeIds([])
    setSelectedEdgeIds([])
    setActiveImageTool(null)
    setConnectionInteractionState({ previewTargetId: null })
    setHoverInteractionState({
      activeMediaNodeId: null,
      hoveredVideoNodeIds: [],
    })
    setImageViewer(null)
    setVideoViewer(null)
    window.requestAnimationFrame(() => {
      void reactFlow.setViewport(snapshot.viewport, { duration: 0 })
    })
  }

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    const hasActiveDragInteraction = !!interactionStateRef.current.drag
    const dragPositionChanges = changes.filter(
      (change): change is PositionNodeChange =>
        change.type === 'position' && (change.dragging || hasActiveDragInteraction),
    )

    if (dragPositionChanges.length > 0) {
      const currentState = interactionStateRef.current
      const currentNodeIds = currentState.drag?.nodeIds ?? []
      let nextNodeIds = currentNodeIds
      let nextNodeIdSet = new Set(currentNodeIds)
      const nextNodePositions = { ...(currentState.drag?.nodePositions ?? {}) }
      let changed = false

      for (const change of dragPositionChanges) {
        if (!change.position) {
          continue
        }

        if (!nextNodeIdSet.has(change.id)) {
          if (nextNodeIds === currentNodeIds) {
            nextNodeIds = [...currentNodeIds]
            nextNodeIdSet = new Set(nextNodeIds)
          }

          nextNodeIdSet.add(change.id)
          nextNodeIds.push(change.id)
          changed = true
        }

        const currentPosition = nextNodePositions[change.id]

        if (
          currentPosition &&
          currentPosition.x === change.position.x &&
          currentPosition.y === change.position.y
        ) {
          continue
        }

        nextNodePositions[change.id] = change.position
        changed = true
      }

      if (changed) {
        const nextState: InteractionState = {
          ...currentState,
          drag: {
            nodeIds: nextNodeIds,
            nodePositions: nextNodePositions,
          },
        }

        interactionStateRef.current = nextState
        updateDragRenderVerification(nextNodeIds)
        setInteractionState(nextState)
      }
    }

    if (hasActiveDragInteraction) {
      return
    }

    const persistentChanges = changes.filter(
      (change) => !(change.type === 'position' && (change.dragging || hasActiveDragInteraction)),
    )

    if (persistentChanges.length === 0) {
      return
    }

    setNodes((currentNodes) => applyNodeChanges(persistentChanges, currentNodes))
  }, [])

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
    setEdges((currentEdges) => addEdge({ ...flowDefaultEdgeOptions, ...connection }, currentEdges))
  }, [isReadonly, pushHistory])

  const handleReconnect = useCallback((oldEdge: Edge, newConnection: Connection) => {
    if (isReadonly) {
      return
    }

    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true
    pushHistory()
    setEdges((currentEdges) => reconnectEdge(oldEdge, { ...flowDefaultEdgeOptions, ...newConnection }, currentEdges))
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
    setConnectionInteractionState({ previewTargetId: null })
  }, [])

  const onConnectionPointerMove = useEffectEvent((event: MouseEvent | TouchEvent) => {
    const startConfig = connectStartRef.current

    if (
      !startConfig ||
      startConfig.handleType !== 'source' ||
      !reactFlow.viewportInitialized
    ) {
      setConnectionInteractionState((currentState) =>
        currentState.previewTargetId
          ? { previewTargetId: null }
          : currentState,
      )
      return
    }

    const clientPosition = getEventClientPosition(event)

    if (!clientPosition) {
      return
    }

    const pointerPosition = reactFlow.screenToFlowPosition(clientPosition)
    const nearbyTarget = getNearbyConnectionTarget({
      point: pointerPosition,
      nodes: preparedNodes,
      sourceNodeId: startConfig.nodeId,
    })

    setConnectionInteractionState((currentState) => {
      const nextId = nearbyTarget?.nodeId ?? null
      return currentState.previewTargetId === nextId
        ? currentState
        : { previewTargetId: nextId }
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
      setConnectionInteractionState({ previewTargetId: null })
      return
    }

    const startConfig = connectStartRef.current
    connectStartRef.current = null
    setConnectionInteractionState({ previewTargetId: null })

    if (!startConfig || startConfig.handleType !== 'source') {
      return
    }

    const targetElement = event.target instanceof Element ? event.target : null
    const droppedHandle = targetElement?.closest('.react-flow__handle')
    const droppedHandleId = droppedHandle instanceof HTMLElement ? droppedHandle.dataset.handleid : undefined
    const droppedNodeId = droppedHandle instanceof HTMLElement ? droppedHandle.dataset.nodeid : undefined
    const clientPosition = getEventClientPosition(event)
    const sourceNode = preparedNodes.find((node) => node.id === startConfig.nodeId) ?? nodes.find((node) => node.id === startConfig.nodeId)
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
            ...flowDefaultEdgeOptions,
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
            nodes: preparedNodes,
            sourceNodeId: startConfig.nodeId,
          })
        : null

    if (nearbyTarget) {
      pushHistory()
      setEdges((currentEdges) =>
        addEdge(
          {
            ...flowDefaultEdgeOptions,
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
          ...flowDefaultEdgeOptions,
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
  }, [attachNodeHandlers, editorHandlers, isReadonly, nodes, preparedNodes, pushHistory, reactFlow, toStoredNodes])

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
    if (isReadonly || summary.id === activeFlowId) {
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
  }, [activeFlowId, attachNodeHandlers, editorHandlers, isReadonly, pushHistory, toStoredNodes])

  const insertImageNodes = useCallback((images: ClipboardImagePayload[], basePosition?: XYPosition) => {
    if (isReadonly || images.length === 0) {
      return
    }

    pushHistory()
    edgeToolbarClickAnchorRef.current = null
    hasUnsavedChangesRef.current = true

    const bounds = canvasRef.current?.getBoundingClientRect()
    const viewportCenter =
      basePosition ?? (bounds && reactFlow.viewportInitialized
        ? reactFlow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
          })
        : { x: 240, y: 180 })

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

  const insertAudioNodes = useCallback((audios: ClipboardAudioPayload[], basePosition?: XYPosition) => {
    if (isReadonly || audios.length === 0) {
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
    const size = fitAudioNodeSize()

    setNodes((currentNodes) =>
      attachNodeHandlers(
        [
          ...toStoredNodes(currentNodes).map((node) => ({
            ...node,
            selected: false,
          })),
          ...audios.map((audio, index) => {
            const nodeId = nanoid(8)
            createdNodeIds.push(nodeId)

            return {
              id: nodeId,
              type: 'audioNode',
              position: {
                x: viewportCenter.x + index * 38,
                y: viewportCenter.y + index * 30,
              },
              style: {
                width: size.width,
                height: size.height,
              },
              selected: true,
              data: createStoredAudioNodeData(audio.title, {
                audioSrc: audio.audioSrc,
                voiceId: audio.voiceId,
                voiceOrigin: audio.voiceOrigin,
                description: audio.description,
                transcript: audio.transcript,
                duration: audio.duration,
              }),
            }
          }),
        ],
        editorHandlers,
      ),
    )

    setSelectedNodeIds(createdNodeIds)
    setSelectedEdgeIds([])
  }, [attachNodeHandlers, editorHandlers, isReadonly, pushHistory, reactFlow, toStoredNodes])

  const importImageFiles = useCallback(async (files: File[], basePosition?: XYPosition) => {
    if (isReadonly) {
      return
    }

    const candidateFiles = pickImportableImageFiles(files)

    if (candidateFiles.length === 0) {
      setLocalFileMessage('没有检测到可导入的图片文件')
      return
    }

    const batchSignature = candidateFiles
      .map((file) => `${file.name}:${file.size}:${file.lastModified}`)
      .sort()
      .join('|')
    const now = Date.now()

    if (
      recentImageImportRef.current &&
      recentImageImportRef.current.signature === batchSignature &&
      now - recentImageImportRef.current.timestamp < 1200
    ) {
      return
    }

    recentImageImportRef.current = {
      signature: batchSignature,
      timestamp: now,
    }

    const settledResults = await Promise.allSettled(
      candidateFiles.map((file, index) => createDroppedImageAsset(file, index)),
    )

    const successfulImages = settledResults
      .filter((result): result is PromiseFulfilledResult<ClipboardImagePayload> => result.status === 'fulfilled')
      .map((result) => result.value)

    if (successfulImages.length > 0) {
      insertImageNodes(successfulImages, basePosition)
      setLocalFileMessage(`已导入 ${successfulImages.length} 个图片节点`)
      return
    }

    const firstFailure = settledResults.find((result) => result.status === 'rejected')
    setLocalFileMessage(
      firstFailure && firstFailure.status === 'rejected' && firstFailure.reason instanceof Error
        ? firstFailure.reason.message
        : '图片导入失败',
    )
  }, [insertImageNodes, isReadonly])

  const importImageUrls = useCallback(async (urls: string[], basePosition?: XYPosition) => {
    if (isReadonly) {
      return
    }

    const candidateUrls = Array.from(new Set(urls.filter((url) => url.trim().length > 0)))

    if (candidateUrls.length === 0) {
      setLocalFileMessage('没有检测到可导入的网页图片')
      return
    }

    const batchSignature = candidateUrls.slice().sort().join('|')
    const now = Date.now()

    if (
      recentImageImportRef.current &&
      recentImageImportRef.current.signature === batchSignature &&
      now - recentImageImportRef.current.timestamp < 1200
    ) {
      return
    }

    recentImageImportRef.current = {
      signature: batchSignature,
      timestamp: now,
    }

    const settledResults = await Promise.allSettled(
      candidateUrls.map((url, index) => createDraggedImageAssetFromUrl(url, index)),
    )

    const successfulImages = settledResults
      .filter((result): result is PromiseFulfilledResult<ClipboardImagePayload> => result.status === 'fulfilled')
      .map((result) => result.value)

    if (successfulImages.length > 0) {
      insertImageNodes(successfulImages, basePosition)
      setLocalFileMessage(`已导入 ${successfulImages.length} 个网页图片节点`)
      return
    }

    const firstFailure = settledResults.find((result) => result.status === 'rejected')
    setLocalFileMessage(
      firstFailure && firstFailure.status === 'rejected' && firstFailure.reason instanceof Error
        ? firstFailure.reason.message
        : '网页图片导入失败',
    )
  }, [insertImageNodes, isReadonly])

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
    const hasImagePayload =
      getImageDragPayload(event.dataTransfer.items, event.dataTransfer.files).length > 0 ||
      event.dataTransfer.types.includes('text/uri-list') ||
      event.dataTransfer.types.includes('text/html')

    if (!hasBoardPayload && !hasVideoPayload && !hasImagePayload) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }, [isReadonly])

  const handleCanvasDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (isReadonly) {
      return
    }

    const droppedVideoFiles = getVideoDragPayload(event.dataTransfer.items, event.dataTransfer.files)
    const droppedImageFiles = getImageDragPayload(event.dataTransfer.items, event.dataTransfer.files)
    const draggedImageUrls = droppedImageFiles.length === 0 ? getDraggedImageUrls(event.dataTransfer) : []
    const droppedBoardId = event.dataTransfer.getData(boardDragMimeType)

    if (!droppedBoardId && droppedVideoFiles.length === 0 && droppedImageFiles.length === 0 && draggedImageUrls.length === 0) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    const dropPosition = reactFlow.screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    })

    if (droppedVideoFiles.length > 0) {
      const dropSignature = droppedVideoFiles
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

      void importVideoFiles(droppedVideoFiles, dropPosition)
    } else if (droppedImageFiles.length > 0) {
      const dropSignature = droppedImageFiles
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

      void importImageFiles(droppedImageFiles, dropPosition)
    } else if (draggedImageUrls.length > 0) {
      const dropSignature = draggedImageUrls.slice().sort().join('|')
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

      void importImageUrls(draggedImageUrls, dropPosition)
    }

    if (!droppedBoardId) {
      return
    }

    const summary = boardSummaryMap[droppedBoardId]

    if (!summary || summary.id === activeFlowId) {
      return
    }

    insertBoardReferenceNode(summary, dropPosition)
  }, [activeFlowId, boardSummaryMap, importImageFiles, importImageUrls, importVideoFiles, insertBoardReferenceNode, isReadonly, reactFlow])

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
    const selectedChildNodes = nodes.filter((node) => {
      if (!selectedSet.has(node.id) || !isEditableNode(node) || !node.parentNode) {
        return false
      }

      return nodes.some((candidate) => candidate.id === node.parentNode && isGroupNode(candidate))
    })

    if (selectedChildNodes.length > 0) {
      pushHistory()
      edgeToolbarClickAnchorRef.current = null
      hasUnsavedChangesRef.current = true

      const nodeMap = new Map(nodes.map((node) => [node.id, node]))
      const releasedNodeIds: string[] = []
      const nextNodes = toStoredNodes(nodes).map((node) => {
        if (!selectedSet.has(node.id) || !node.parentNode || !isEditableNode(node)) {
          return {
            ...node,
            selected: false,
          }
        }

        const parentGroupExists = nodes.some((candidate) => candidate.id === node.parentNode && isGroupNode(candidate))

        if (!parentGroupExists) {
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

      const parentGroupIds = new Set(selectedChildNodes.map((node) => node.parentNode).filter((value): value is string => !!value))
      setNodes(attachNodeHandlers(fitGroupsAroundChildren(nextNodes, parentGroupIds), editorHandlers))
      setSelectedNodeIds(releasedNodeIds)
      setSelectedEdgeIds([])
      return
    }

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

  const buildDocument = useCallback((updatedAt = new Date().toISOString()): StoredFlowDocument | null => {
    if (!hasActiveBoard) {
      return null
    }

    return {
      id: activeFlowId,
      title: boardTitle.trim() || initialDocument.title,
      updatedAt,
      canvasColor,
      nodes: storedCanvasNodes,
      edges,
      viewport: viewportSnapshot,
    }
  }, [activeFlowId, boardTitle, canvasColor, edges, hasActiveBoard, initialDocument.title, storedCanvasNodes, viewportSnapshot])

  const buildPortableFlowFile = useCallback(async (document: StoredFlowDocument): Promise<PortableFlowFile> => ({
    format: 'role-flow-file-v2',
    document,
    assets: await exportImageAssetBundle(collectDocumentImageAssetIds(document)),
    videoAssets: await exportVideoAssetBundle(collectDocumentVideoAssetIds(document)),
  }), [])

  const buildProjectSnapshot = useCallback((document?: StoredFlowDocument | null) => (
    buildFlowProjectSnapshot({
      projectId,
      projectTitle,
      lastFlowId: hasActiveBoard ? activeFlowId : undefined,
      currentDocument: document ?? undefined,
      summaries: boardSummaries,
      folders: flowFolders,
    })
  ), [activeFlowId, boardSummaries, flowFolders, hasActiveBoard, projectId, projectTitle])

  const buildProjectDocuments = useCallback((currentDocument?: StoredFlowDocument | null) => {
    const activeDocument = currentDocument ?? buildDocument()
    const documents = boardSummaries
      .map((summary) => (summary.id === activeDocument?.id ? activeDocument : getFlowDocument(summary.id)))
      .filter((document): document is StoredFlowDocument => !!document)

    if (activeDocument && !documents.some((document) => document.id === activeDocument.id)) {
      documents.unshift(activeDocument)
    }

    return documents
  }, [boardSummaries, buildDocument])

  const applyLoadedProjectDirectory = useCallback(async (
    loadedProject: Awaited<ReturnType<typeof loadProjectFromDirectory>> | Awaited<ReturnType<typeof initializeProjectDirectory>>,
    directoryHandle: FileSystemDirectoryHandle,
    options?: { message?: string; preferredFlowId?: string },
  ) => {
    if (loadedProject.imageAssets.length > 0) {
      const normalizedAssets = await importImageAssetBundle(loadedProject.imageAssets)
      setImageAssetMap((currentMap) => ({
        ...currentMap,
        ...Object.fromEntries(normalizedAssets.map((asset) => [asset.id, asset])),
      }))
    }

    if (loadedProject.videoAssets.length > 0) {
      await importVideoAssetBundle(loadedProject.videoAssets)
      const storedVideoAssets = await getVideoAssets(loadedProject.videoAssets.map((asset) => asset.id))
      setVideoAssetMap((currentMap) => ({
        ...currentMap,
        ...storedVideoAssets,
      }))
    }

    onDirectoryRuntimeLoad?.({
      boardRuntimeById: Object.fromEntries(
        loadedProject.snapshot.boards.map((board) => [
          board.document.id,
          {
            doc: board.document,
            dirty: false,
            lastSavedAt: Number.isFinite(Date.parse(board.document.updatedAt))
              ? Date.parse(board.document.updatedAt)
              : undefined,
          },
        ]),
      ),
      boardPathById: loadedProject.boardPathMap,
    })
    onProjectSnapshotReplace?.(loadedProject.snapshot)
    await setWorkspaceDirectoryHandle(directoryHandle)
    await setProjectFileHandle(loadedProject.manifestHandle)
    await setRecentProjectDirectoryHandle(loadedProject.snapshot.id, directoryHandle)
    await setRecentProjectFileHandle(loadedProject.snapshot.id, loadedProject.manifestHandle)

    const nextPathLabel = buildLinkedFileLabel(WHITEBOARD_PROJECT_MANIFEST_FILENAME, directoryHandle.name)
    const nextFlowId =
      options?.preferredFlowId ||
      loadedProject.snapshot.lastFlowId ||
      loadedProject.snapshot.boards[0]?.document.id ||
      activeFlowId

    autoCreatedWorkspaceFileRef.current = loadedProject.snapshot.id
    hasUnsavedChangesRef.current = false
    setWorkspaceDirectoryHandleState(directoryHandle)
    setWorkspaceDirectoryName(directoryHandle.name)
    setProjectId(loadedProject.snapshot.id)
    setProjectTitle(loadedProject.snapshot.title)
    setLocalFileHandleState(loadedProject.manifestHandle)
    setLocalFileName(nextPathLabel)
    setLocalFilePathLabel(nextPathLabel)
    setLastSavedAt(loadedProject.snapshot.updatedAt)
    setLastSaveMode('manual')
    onLocalFileStateChange?.({
      projectId: loadedProject.snapshot.id,
      fileName: nextPathLabel,
      lastFlowId: nextFlowId,
    })
    setLocalFileMessage(options?.message ?? `已打开项目目录：${directoryHandle.name}`)
    if (onNavigateToBoard) {
      onNavigateToBoard(nextFlowId ?? null, true)
      return
    }

    const nextUrl = new URL(window.location.href)

    if (nextFlowId) {
      nextUrl.searchParams.set('id', nextFlowId)
    } else {
      nextUrl.searchParams.delete('id')
    }

    nextUrl.searchParams.delete('embed')
    nextUrl.searchParams.delete('readonly')
    window.location.assign(nextUrl.toString())
  }, [activeFlowId, onDirectoryRuntimeLoad, onLocalFileStateChange, onNavigateToBoard, onProjectSnapshotReplace])

  useEffect(() => {
    if (!workspaceDirectoryHandle || projectRuntimeMode === 'directory') {
      return
    }

    const restoredDirectoryHandle = workspaceDirectoryHandle
    let cancelled = false

    async function restoreLinkedDirectoryProject() {
      try {
        const loadedProject = await loadProjectFromDirectory(restoredDirectoryHandle)

        if (cancelled) {
          return
        }

        await applyLoadedProjectDirectory(loadedProject, restoredDirectoryHandle, {
          message: '',
        })
      } catch (error) {
        if (!cancelled) {
          setLocalFileMessage(error instanceof Error ? error.message : '恢复项目目录失败')
        }
      }
    }

    void restoreLinkedDirectoryProject()

    return () => {
      cancelled = true
    }
  }, [applyLoadedProjectDirectory, projectRuntimeMode, workspaceDirectoryHandle])

  const persistDocument = useCallback((document: StoredFlowDocument) => {
    const saveMode: 'manual' | 'auto' = 'manual'
    setFlowDocument(document.id, document)
    lastPersistedSignatureRef.current = getDocumentSignature(document)
    hasUnsavedChangesRef.current = false
    setLastSavedAt(document.updatedAt)
    setLastSaveMode(saveMode)
    onDocumentPersist?.(document)
  }, [onDocumentPersist])

  const persistDocumentWithMode = useCallback((document: StoredFlowDocument, saveMode: 'manual' | 'auto') => {
    setFlowDocument(document.id, document)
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

  async function exportPngFile(filename = `${activeFlowId || 'whiteboard'}.png`) {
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
    if (hasActiveBoard) {
      writeAnytypeFlowBinding(activeFlowId, nextBinding)
    }
  }

  function getMiniMaxPromptValue() {
    const directPrompt = minimaxPromptDraft.trim()

    if (directPrompt) {
      return directPrompt
    }

    return selectedTextPrompt.trim()
  }

  async function handleMiniMaxFillFromSelection() {
    if (!selectedTextPrompt.trim()) {
      setMiniMaxMessage('先选中一个文本节点，或直接输入提示词。')
      return
    }

    setMiniMaxPromptDraft(selectedTextPrompt)
    setMiniMaxVoiceDesignPrompt((currentValue) => currentValue.trim() ? currentValue : selectedTextPrompt)
    setMiniMaxMessage('已读取当前选中文本。')
  }

  async function handleMiniMaxRewritePrompt() {
    const sourcePrompt = getMiniMaxPromptValue()

    if (!sourcePrompt) {
      setMiniMaxMessage('请输入提示词，或先选中文本节点。')
      return
    }

    setMiniMaxBusyAction('text')
    setMiniMaxMessage('')

    try {
      const result = await generateMiniMaxText({
        prompt: `请把下面内容整理成适合图片和视频生成的中文提示词，保留核心主体、环境、镜头和风格信息，直接输出优化后的提示词，不要加解释：\n\n${sourcePrompt}`,
      })
      setMiniMaxPromptDraft(result.text.trim())
      setMiniMaxMessage('MiniMax 已优化提示词。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : 'MiniMax 提示词优化失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
  }

  async function handleMiniMaxGenerateImage() {
    if (isReadonly) {
      return
    }

    const prompt = getMiniMaxPromptValue()

    if (!prompt) {
      setMiniMaxMessage('请输入提示词，或先选中文本节点。')
      return
    }

    setMiniMaxBusyAction('image')
    setMiniMaxMessage('')

    try {
      const result = await generateMiniMaxImage({
        prompt,
        size: '1536x1024',
      })
      const blob = await fetchBridgeBlob(result.asset.url, {
        fallbackMimeType: result.asset.mimeType ?? 'image/png',
      })
      const asset = await createImageAssetFromFile(blob, {
        mimeType: blob.type || result.asset.mimeType || 'image/png',
      })

      insertImageNodes([
        {
          assetId: asset.id,
          naturalWidth: asset.naturalWidth,
          naturalHeight: asset.naturalHeight,
          title: buildMiniMaxNodeTitle(prompt, 'MiniMax 图片'),
        },
      ])
      setMiniMaxMessage('MiniMax 图片已插入画布。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : 'MiniMax 图片生成失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
  }

  async function handleMiniMaxGenerateVideo() {
    if (isReadonly) {
      return
    }

    const prompt = getMiniMaxPromptValue()

    if (!prompt) {
      setMiniMaxMessage('请输入提示词，或先选中文本节点。')
      return
    }

    setMiniMaxBusyAction('video')
    setMiniMaxMessage('')

    try {
      const result = await generateMiniMaxVideo({
        prompt,
        model: minimaxStatus?.defaultVideoModel ?? undefined,
      })
      const blob = await fetchBridgeBlob(result.asset.url, {
        fallbackMimeType: result.asset.mimeType ?? 'video/mp4',
      })
      const asset = await createVideoAssetFromFile(blob, {
        mimeType: blob.type || result.asset.mimeType || 'video/mp4',
      })

      insertVideoNodes([
        {
          assetId: asset.id,
          posterSrc: asset.posterSrc,
          naturalWidth: asset.naturalWidth,
          naturalHeight: asset.naturalHeight,
          duration: asset.duration,
          title: buildMiniMaxNodeTitle(prompt, 'MiniMax 视频'),
        },
      ])
      setMiniMaxMessage('MiniMax 视频已插入画布。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : 'MiniMax 视频生成失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
  }

  async function handleMiniMaxVoiceCloneFileChange(file: File | null) {
    if (!file) {
      return
    }

    try {
      const dataUrl = await readFileAsDataUrl(file)
      setMiniMaxVoiceCloneSource({
        fileName: file.name || 'voice-sample.wav',
        dataUrl,
      })
      setMiniMaxMessage(`已载入克隆参考音频：${file.name || 'voice-sample.wav'}`)
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : '读取克隆参考音频失败')
    }
  }

  async function handleMiniMaxDesignVoiceNode() {
    const prompt = minimaxVoiceDesignPrompt.trim() || getMiniMaxPromptValue()
    const previewText = minimaxVoicePreviewText.trim()

    if (!prompt || !previewText) {
      setMiniMaxMessage('请输入声音设计描述和试听文本。')
      return
    }

    setMiniMaxBusyAction('design-voice')
    setMiniMaxMessage('')

    try {
      const result = await designMiniMaxVoice({
        prompt,
        previewText,
      })

      insertAudioNodes([
        {
          title: buildMiniMaxNodeTitle(prompt, 'MiniMax 声音设计'),
          audioSrc: result.audio.url,
          voiceId: result.voiceId,
          voiceOrigin: 'design',
          description: prompt,
          transcript: previewText,
        },
      ])
      setMiniMaxMessage('声音设计节点已插入画布。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : '声音设计失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
  }

  async function handleMiniMaxCloneVoiceNode() {
    const previewText = minimaxVoicePreviewText.trim()
    const voiceId = minimaxVoiceCloneIdDraft.trim()

    if (!minimaxVoiceCloneSource || !previewText) {
      setMiniMaxMessage('请先选择克隆参考音频，并填写试听文本。')
      return
    }

    setMiniMaxBusyAction('clone-voice')
    setMiniMaxMessage('')

    try {
      const result = await cloneMiniMaxVoice({
        sourceAudioDataUrl: minimaxVoiceCloneSource.dataUrl,
        sourceFileName: minimaxVoiceCloneSource.fileName,
        previewText,
        voiceId: voiceId || undefined,
      })

      insertAudioNodes([
        {
          title: buildMiniMaxNodeTitle(voiceId || minimaxVoiceCloneSource.fileName, 'MiniMax 声音克隆'),
          audioSrc: result.audio?.url,
          voiceId: result.voiceId,
          voiceOrigin: 'clone',
          description: `参考音频：${minimaxVoiceCloneSource.fileName}`,
          transcript: previewText,
        },
      ])
      setMiniMaxVoiceCloneIdDraft(result.voiceId)
      setMiniMaxMessage('声音克隆节点已插入画布。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : '声音克隆失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
  }

  async function handleMiniMaxSynthesizeSpeechNode() {
    const voiceId =
      minimaxVoiceCloneIdDraft.trim() ||
      selectedAudioNode?.data.voiceId?.trim() ||
      ''
    const speechText = minimaxSpeechTextDraft.trim()

    if (!voiceId || !speechText) {
      setMiniMaxMessage('请输入 voice_id 和要合成的文本，或先选中一个带 voice_id 的音频节点。')
      return
    }

    setMiniMaxBusyAction('speech')
    setMiniMaxMessage('')

    try {
      const result = await synthesizeMiniMaxSpeech({
        text: speechText,
        voiceId,
      })

      insertAudioNodes([
        {
          title: buildMiniMaxNodeTitle(speechText, 'MiniMax 语音'),
          audioSrc: result.audio.url,
          voiceId,
          voiceOrigin: 'synthesize',
          description: `由 voice_id ${voiceId} 合成`,
          transcript: speechText,
        },
      ])
      setMiniMaxMessage('语音合成节点已插入画布。')
    } catch (error) {
      setMiniMaxMessage(error instanceof Error ? error.message : '语音合成失败')
    } finally {
      setMiniMaxBusyAction(null)
    }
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
      flowId: activeFlowId,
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
      if (!document) {
        setAnytypeMessage('当前没有可同步的白板。')
        return
      }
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
      await persistProjectToLinkedFile({
        mode: 'manual',
      })

      let previewImageDataUrl: string | null = null
      if (document && anytypeBinding.syncEnabled && anytypeStatus?.connected) {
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
    const document = buildDocument()

    if (!document) {
      setLocalFileMessage('当前没有可导出的白板。')
      return
    }

    downloadJson(document)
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

  async function handleSaveToLocalFile() {
    await persistProjectToLinkedFile({
      mode: 'manual',
    })
  }

  const selectWorkspaceDirectory = useCallback(async (options?: { announce?: boolean }) => {
    try {
      const pickerWindow = window as FilePickerWindow

      if (!pickerWindow.showDirectoryPicker) {
        setLocalFileMessage('当前浏览器不支持目录选择')
        return null
      }

      const directoryHandle = await pickerWindow.showDirectoryPicker({
        mode: 'readwrite',
      })

      if (!(await canWriteToDirectoryHandle(directoryHandle))) {
        setLocalFileMessage('目录未授予写入权限')
        return null
      }

      await setWorkspaceDirectoryHandle(directoryHandle)
      setWorkspaceDirectoryHandleState(directoryHandle)
      setWorkspaceDirectoryName(directoryHandle.name)
      if (options?.announce !== false) {
        setLocalFileMessage(`已设置工作目录：${directoryHandle.name}`)
      }
      return directoryHandle
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null
      }

      setLocalFileMessage(error instanceof Error ? error.message : '选择工作目录失败')
      return null
    }
  }, [])

  const persistProjectToLinkedFile = useCallback(async (options?: { saveAs?: boolean; mode?: 'manual' | 'auto' }) => {
    const document = buildDocument()
    const project = buildProjectSnapshot(document)
    const documents = buildProjectDocuments(document)

    try {
      if (document) {
        persistDocumentWithMode(document, options?.mode ?? 'manual')
      }
      let directoryHandle = options?.saveAs ? null : workspaceDirectoryHandle

      if (!directoryHandle) {
        const recentDirectoryHandle = options?.saveAs ? null : await getRecentProjectDirectoryHandle(project.id)

        if (recentDirectoryHandle && await canWriteToDirectoryHandle(recentDirectoryHandle)) {
          directoryHandle = recentDirectoryHandle
        }
      }

      if (!directoryHandle) {
        directoryHandle = await selectWorkspaceDirectory({ announce: false })
      }

      if (!directoryHandle) {
        return
      }

      const imageAssets = await exportImageAssetBundle(collectProjectImageAssetIds(project))
      const videoAssets = await exportVideoAssetBundle(collectProjectVideoAssetIds(project))
      const persistedProject = await saveProjectToDirectory({
        directoryHandle,
        projectId: project.id,
        projectTitle: project.title,
        lastBoardId: hasActiveBoard ? activeFlowId : undefined,
        folders: flowFolders,
        boardSummaries,
        documents,
        imageAssets,
        videoAssets,
      })

      documents.forEach((persistedDocument) => {
        markFlowDocumentSaved(persistedDocument.id)
      })

      await setWorkspaceDirectoryHandle(directoryHandle)
      await setProjectFileHandle(persistedProject.manifestHandle)
      await setRecentProjectDirectoryHandle(project.id, directoryHandle)
      await setRecentProjectFileHandle(project.id, persistedProject.manifestHandle)

      const nextPathLabel = buildLinkedFileLabel(WHITEBOARD_PROJECT_MANIFEST_FILENAME, directoryHandle.name)
      setWorkspaceDirectoryHandleState(directoryHandle)
      setWorkspaceDirectoryName(directoryHandle.name)
      setLocalFileHandleState(persistedProject.manifestHandle)
      setLocalFileName(nextPathLabel)
      setLocalFilePathLabel(nextPathLabel)
      setProjectId(project.id)
      setProjectTitle(project.title)
      hasUnsavedChangesRef.current = false
      setLastSaveMode(options?.mode ?? 'manual')
      setLastSavedAt(document?.updatedAt ?? project.updatedAt)
      onLocalFileStateChange?.({
        projectId: project.id,
        fileName: nextPathLabel,
        lastFlowId: hasActiveBoard ? activeFlowId : undefined,
      })
      if (projectRuntimeMode !== 'directory') {
        writeCurrentFlowProjectSnapshot(project)
      }
      setLocalFileMessage(`已保存项目到：${nextPathLabel}`)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '保存项目目录失败')
    }
  }, [
    activeFlowId,
    boardSummaries,
    buildDocument,
    buildProjectDocuments,
    buildProjectSnapshot,
    flowFolders,
    hasActiveBoard,
    onLocalFileStateChange,
    persistDocumentWithMode,
    projectRuntimeMode,
    selectWorkspaceDirectory,
    workspaceDirectoryHandle,
  ])

  const handleSaveProjectIfLinked = useCallback(async () => {
    if (!localFileHandle && !workspaceDirectoryHandle) {
      return
    }

    await persistProjectToLinkedFile({
      mode: 'manual',
    })
  }, [localFileHandle, persistProjectToLinkedFile, workspaceDirectoryHandle])

  async function handleChooseWorkspaceDirectory() {
    try {
      const directoryHandle = await selectWorkspaceDirectory({ announce: false })

      if (!directoryHandle) {
        return
      }

      const loadedProject = await loadProjectFromDirectory(directoryHandle)
      await applyLoadedProjectDirectory(loadedProject, directoryHandle, {
        message: `已打开项目：${directoryHandle.name}`,
      })
    } catch (error) {
      setLocalFileMessage(error instanceof Error ? error.message : '打开项目目录失败')
    }
  }

  async function handleCreateBlankProject() {
    if (isReadonly) {
      return
    }

    if (
      hasUnsavedChangesRef.current &&
      !window.confirm('当前项目有未保存修改，继续创建空白项目会替换当前项目内容，是否继续？')
    ) {
      return
    }

    const directoryHandle = await selectWorkspaceDirectory({ announce: false })

    if (!directoryHandle) {
      return
    }

    const nextProjectId = `project-${nanoid(8)}`
    const nextFlowId = `flow-${nanoid(8)}`
    const nextTimestamp = new Date().toISOString()
    const nextProjectTitle = directoryHandle.name || '新建白板项目'
    const nextBoardTitle = '新建流程白板'
    const nextDocument: StoredFlowDocument = {
      id: nextFlowId,
      title: nextBoardTitle,
      updatedAt: nextTimestamp,
      canvasColor: 'mist',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    }
    try {
      const loadedProject = await initializeProjectDirectory({
        directoryHandle,
        projectId: nextProjectId,
        projectTitle: nextProjectTitle,
        initialDocument: nextDocument,
      })

      hasUnsavedChangesRef.current = false
      lastPersistedSignatureRef.current = getDocumentSignature(nextDocument)
      setLastSavedAt(nextTimestamp)
      setLastSaveMode('manual')
      await applyLoadedProjectDirectory(loadedProject, directoryHandle, {
        message: `已新建空白项目：${buildLinkedFileLabel(WHITEBOARD_PROJECT_MANIFEST_FILENAME, directoryHandle.name)}`,
        preferredFlowId: nextFlowId,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '新建空白项目失败')
    }
  }

  async function importBoardFile(file: File) {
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
        const normalizedAssets = await importImageAssetBundle(embeddedAssets)
        setImageAssetMap((currentMap) => ({
          ...currentMap,
          ...Object.fromEntries(normalizedAssets.map((asset) => [asset.id, asset])),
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

      if (projectRuntimeMode === 'directory') {
        if (!workspaceDirectoryHandle) {
          setLocalFileMessage('当前目录项目未关联工作目录，无法导入白板')
          return
        }

        const existingBoardIds = new Set(boardSummaries.map((summary) => summary.id))
        const importedDocument = existingBoardIds.has(nextDocument.id)
          ? {
              ...nextDocument,
              id: `flow-${nanoid(8)}`,
              updatedAt: new Date().toISOString(),
            }
          : {
              ...nextDocument,
              updatedAt: new Date().toISOString(),
            }
        const nextBoardSummaries = sortBoardSummariesForSidebar([
          ...boardSummaries,
          buildBoardSummaryFromDocument(importedDocument, {
            order: boardSummaries.reduce((maxOrder, summary) => Math.max(maxOrder, summary.order), -1) + 1,
          }),
        ])
        const activeDocument = buildDocument()
        const nextDocuments = [
          ...buildProjectDocuments(activeDocument),
          importedDocument,
        ]
        const nextDocumentsById = new Map(nextDocuments.map((document) => [document.id, document]))
        const nextProjectBoards = nextBoardSummaries
          .map((summary) => {
            const document = nextDocumentsById.get(summary.id)
            return document ? { summary, document } : null
          })
          .filter((board): board is StoredFlowProjectSnapshot['boards'][number] => !!board)
        const imageAssets = await exportImageAssetBundle(collectProjectImageAssetIds({
          boards: nextProjectBoards,
        }))
        const videoAssets = await exportVideoAssetBundle(collectProjectVideoAssetIds({
          boards: nextProjectBoards,
        }))

        await saveProjectToDirectory({
          directoryHandle: workspaceDirectoryHandle,
          projectId,
          projectTitle,
          lastBoardId: importedDocument.id,
          folders: flowFolders,
          boardSummaries: nextBoardSummaries,
          documents: nextDocuments,
          imageAssets,
          videoAssets,
        })

        const loadedProject = await loadProjectFromDirectory(workspaceDirectoryHandle)
        await applyLoadedProjectDirectory(loadedProject, workspaceDirectoryHandle, {
          message: `已导入单白板：${file.name}`,
          preferredFlowId: importedDocument.id,
        })
        return
      }

      if (!listFlowDocuments().some((summary) => summary.id === importedId)) {
        createFlowDocument(importedId, nextDocument.title)
      }

      writeFlowDocument({
        ...nextDocument,
        updatedAt: new Date().toISOString(),
      })
      onDocumentPersist?.({
        ...nextDocument,
        updatedAt: new Date().toISOString(),
      })
      setLocalFileMessage(`已导入单白板：${file.name}`)
      const nextUrl = new URL(window.location.href)
      nextUrl.searchParams.set('id', importedId)
      nextUrl.searchParams.delete('embed')
      nextUrl.searchParams.delete('readonly')
      window.location.assign(nextUrl.toString())
    } catch (error) {
      setLocalFileMessage(error instanceof Error ? error.message : '导入单白板失败')
    } finally {
      if (boardFileInputRef.current) {
        boardFileInputRef.current.value = ''
      }
    }
  }

  async function importProjectFile(file: File, _fileHandle?: FileSystemFileHandle | null, preferredFlowId?: string) {
    try {
      const rawText = await file.text()
      const parsedJson = JSON.parse(rawText) as PortableFlowProject | PortableFlowFile | Partial<StoredFlowDocument>

      if (
        parsedJson &&
        typeof parsedJson === 'object' &&
        'format' in parsedJson &&
        parsedJson.format === 'role-flow-file-v2'
      ) {
        await importBoardFile(file)
        return
      }

      const legacyProject = parseLegacyProjectFile(parsedJson)

      if (!legacyProject) {
        setLocalFileMessage('文件格式无效，无法打开项目')
        return
      }

      const directoryHandle = await selectWorkspaceDirectory({ announce: false })

      if (!directoryHandle) {
        setLocalFileMessage('需要选择项目目录才能转换旧项目')
        return
      }

      const loadedProject = await migrateLegacyProjectToDirectory({
        directoryHandle,
        legacyProject,
      })
      const nextFlowId =
        preferredFlowId ||
        legacyProject.snapshot.lastFlowId ||
        legacyProject.snapshot.boards[0]?.document.id ||
        activeFlowId

      await applyLoadedProjectDirectory(loadedProject, directoryHandle, {
        message: `已转换旧项目：${file.name}`,
        preferredFlowId: nextFlowId,
      })
    } catch (error) {
      setLocalFileMessage(error instanceof Error ? error.message : '打开项目失败')
    } finally {
      if (projectFileInputRef.current) {
        projectFileInputRef.current.value = ''
      }
    }
  }

  async function handleOpenProjectFile() {
    try {
      const pickerWindow = window as FilePickerWindow

      if (pickerWindow.showDirectoryPicker) {
        const directoryHandle = await pickerWindow.showDirectoryPicker({
          mode: 'readwrite',
        })

        if (!(await canWriteToDirectoryHandle(directoryHandle))) {
          setLocalFileMessage('目录未授予写入权限')
          return
        }

        const loadedProject = await loadProjectFromDirectory(directoryHandle)
        await applyLoadedProjectDirectory(loadedProject, directoryHandle, {
          message: `已打开项目：${directoryHandle.name}`,
        })
        return
      }

      projectFileInputRef.current?.click()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '打开项目失败')
    }
  }

  async function handleOpenRecentProject(projectKey: string, lastFlowId?: string) {
    try {
      const recentDirectoryHandle = await getRecentProjectDirectoryHandle(projectKey)

      if (recentDirectoryHandle) {
        if (!(await canWriteToDirectoryHandle(recentDirectoryHandle))) {
          setLocalFileMessage('最近项目目录权限已失效，请重新选择项目目录')
          return
        }

        const loadedProject = await loadProjectFromDirectory(recentDirectoryHandle)
        await applyLoadedProjectDirectory(loadedProject, recentDirectoryHandle, {
          message: `已打开项目：${recentDirectoryHandle.name}`,
          preferredFlowId: lastFlowId,
        })
        return
      }

      const handle = await getRecentProjectFileHandle(projectKey)

      if (!handle) {
        setLocalFileMessage('最近项目句柄已失效，请重新选择项目目录')
        return
      }

      const file = await handle.getFile()
      await importProjectFile(file, handle, lastFlowId)
    } catch (error) {
      setLocalFileMessage(error instanceof Error ? error.message : '打开最近项目失败')
    }
  }

  async function handleExportBoardFile() {
    const document = buildDocument()

    if (!document) {
      setLocalFileMessage('当前没有可导出的白板。')
      return
    }

    const payload = JSON.stringify(await buildPortableFlowFile(document), null, 2)
    const pickerWindow = window as FilePickerWindow

    try {
      if (pickerWindow.showSaveFilePicker) {
        const fileHandle = await pickerWindow.showSaveFilePicker({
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
        await writeDocumentToHandle(fileHandle, payload)
        setLocalFileMessage(`已导出当前白板：${document.title}`)
        return
      }

      const blob = new Blob([payload], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      downloadFile(url, getSuggestedFlowFileName(document))
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setLocalFileMessage(`已导出当前白板：${document.title}`)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '导出单白板失败')
    }
  }

  async function handleImportBoardFile() {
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
        await importBoardFile(file)
        return
      }

      boardFileInputRef.current?.click()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }

      setLocalFileMessage(error instanceof Error ? error.message : '导入单白板失败')
    }
  }

  const onInvokeOpenLocalFile = useEffectEvent(() => {
    void handleOpenProjectFile()
  })

  const onInvokeCreateBlankProject = useEffectEvent(() => {
    void handleCreateBlankProject()
  })

  const onInvokeImportVideo = useEffectEvent(() => {
    videoFileInputRef.current?.click()
  })

  const onInvokeSaveLocalFile = useEffectEvent(() => {
    void handleSaveToLocalFile()
  })

  const onInvokeSaveAsLocalFile = useEffectEvent(() => {
    void persistProjectToLinkedFile({
      saveAs: true,
      mode: 'manual',
    })
  })

  const onInvokeExportBoard = useEffectEvent(() => {
    void handleExportBoardFile()
  })

  const onInvokeImportBoard = useEffectEvent(() => {
    void handleImportBoardFile()
  })

  const onInvokeChooseWorkspaceDirectory = useEffectEvent(() => {
    void handleChooseWorkspaceDirectory()
  })

  const onInvokeOpenRecentProject = useEffectEvent((targetProjectId: string, lastFlowId?: string) => {
    void handleOpenRecentProject(targetProjectId, lastFlowId)
  })

  useEffect(() => {
    onFileActionHandleChange?.({
      createBlankProject: onInvokeCreateBlankProject,
      open: onInvokeOpenLocalFile,
      exportBoard: onInvokeExportBoard,
      importBoard: onInvokeImportBoard,
      importVideo: onInvokeImportVideo,
      save: onInvokeSaveLocalFile,
      saveIfLinked: handleSaveProjectIfLinked,
      saveAs: onInvokeSaveAsLocalFile,
      chooseDirectory: onInvokeChooseWorkspaceDirectory,
      openRecentProject: onInvokeOpenRecentProject,
    })

    return () => {
      onFileActionHandleChange?.(null)
    }
  }, [handleSaveProjectIfLinked, onFileActionHandleChange])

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
    const visiblePreparedNodes = preparedNodes.filter((node) => !node.hidden)

    if (visiblePreparedNodes.length === 0 || canvasViewportSize.width <= 0 || canvasViewportSize.height <= 0) {
      void reactFlow.fitView({ padding: 0.2, duration: 280 })
      return
    }

    const nextViewport = getViewportForBounds(
      getNodesBounds(visiblePreparedNodes),
      canvasViewportSize.width,
      canvasViewportSize.height,
      0.12,
      10,
      0.2,
    )

    void reactFlow.setViewport(nextViewport, { duration: 280 })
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

    interactionStateRef.current = { drag: { nodeIds: [node.id], nodePositions: {} } }
    beginDragRenderVerification([node.id])
    setMediaDraggingActive(true)
    setInteractionState(interactionStateRef.current)

    if (isImageNode(node)) {
      setHoverInteractionState((currentState) =>
        currentState.activeMediaNodeId === node.id
          ? currentState
          : {
              ...currentState,
              activeMediaNodeId: node.id,
            },
      )
    }
  }, [isReadonly, pushHistory, setMediaDraggingActive])

  const handleNodeDragStop = useCallback((_: ReactMouseEvent | MouseEvent, node: Node<FlowNodeData>) => {
    hasDraggedRef.current = false
    setMediaDraggingActive(false)
    setHoverInteractionState((currentState) =>
      currentState.activeMediaNodeId === null
        ? currentState
        : {
            ...currentState,
            activeMediaNodeId: null,
          },
    )

    const dragInteraction = interactionStateRef.current.drag
    interactionStateRef.current = { drag: null }
    clearDragRenderVerification()
    setInteractionState({ drag: null })

    if (isReadonly || !isEditableNode(node)) {
      return
    }

    setNodes((currentNodes) =>
      {
        const nodesWithCommittedDrag = applyDragOverlay(currentNodes, dragInteraction)
        const storedNodes = toStoredNodes(nodesWithCommittedDrag)
        const currentNode = storedNodes.find((candidate) => candidate.id === node.id)

        if (!currentNode || !isEditableNode(currentNode)) {
          return attachNodeHandlers(storedNodes, editorHandlers)
        }

        const previousParentId = currentNode.parentNode
        const dropTargetGroup = getDropTargetGroupForNode({
          draggedNode: currentNode,
          allNodes: storedNodes,
        })
        const affectedGroupIds = new Set<string>()
        let nextNodes = storedNodes

        if (previousParentId) {
          affectedGroupIds.add(previousParentId)
        }

        if (dropTargetGroup && currentNode.parentNode !== dropTargetGroup.id) {
          const nodeMap = new Map(storedNodes.map((candidate) => [candidate.id, candidate]))
          const absolutePosition = getAbsoluteNodePosition(currentNode, nodeMap)
          const nextPosition = getChildNodePlacement({
            parentNode: dropTargetGroup,
            absolutePosition,
            nodeSize: getNodeSize(currentNode),
            nodeMap,
          })

          edgeToolbarClickAnchorRef.current = null
          hasUnsavedChangesRef.current = true
          affectedGroupIds.add(dropTargetGroup.id)
          nextNodes = storedNodes.map((candidate) =>
            candidate.id === currentNode.id
              ? {
                  ...candidate,
                  parentNode: dropTargetGroup.id,
                  extent: 'parent' as const,
                  expandParent: true,
                  zIndex: groupedChildZIndex,
                  position: nextPosition,
                }
              : candidate,
          )
        }

        if (affectedGroupIds.size > 0) {
          edgeToolbarClickAnchorRef.current = null
          hasUnsavedChangesRef.current = true
          nextNodes = fitGroupsAroundChildren(nextNodes, affectedGroupIds)
        }

        return attachNodeHandlers(nextNodes, editorHandlers)
      },
    )
  }, [attachNodeHandlers, editorHandlers, isReadonly, setMediaDraggingActive, toStoredNodes])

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
      const selectedImageNode = selectedSingleNode && isImageNode(selectedSingleNode) ? selectedSingleNode : null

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

      if (event.shiftKey && key === 'g' && !isTypingTarget(event.target) && !hasModifier) {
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
  }, [isReadonly, selectedSingleNode])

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
    if (isReadonly || !hasInitializedRef.current || !hasActiveBoard) {
      return
    }

    const nextDocument = buildDocument()
    if (!nextDocument) {
      return
    }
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
      if (!autosavedDocument) {
        autosaveTimerRef.current = null
        return
      }
      const autosavedSignature = getDocumentSignature(autosavedDocument)

      if (autosavedSignature !== lastPersistedSignatureRef.current) {
        if (localFileHandle || workspaceDirectoryHandle) {
          void persistProjectToLinkedFile({ mode: 'auto' })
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
  }, [boardTitle, buildDocument, canvasColor, edges, hasActiveBoard, isReadonly, localFileHandle, nodes, persistDocumentWithMode, persistProjectToLinkedFile, viewportSnapshot, workspaceDirectoryHandle])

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
      if (isReadonly || !hasInitializedRef.current || !hasActiveBoard) {
        return
      }

      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }

      const nextDocument = buildDocument()
      if (!nextDocument) {
        return
      }
      const nextSignature = getDocumentSignature(nextDocument)

      if (nextSignature !== lastPersistedSignatureRef.current) {
        setFlowDocument(nextDocument.id, nextDocument)
        onDocumentPersist?.(nextDocument)
      }
    }
  }, [buildDocument, hasActiveBoard, isReadonly, onDocumentPersist])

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

  const activeTone = (selectedSingleNode && isTextNode(selectedSingleNode)
    ? ((selectedSingleNode.data as EditableTextNodeData | undefined)?.tone ?? 'mist')
    : 'mist')
  const activeCanvasColor =
    canvasColorOptions.find((option) => option.id === canvasColor) ?? canvasColorOptions[0]
  const activeToneOption =
  toneOptions.find((option) => option.tone === activeTone) ?? toneOptions[0]
  const selectedImageNode = selectedSingleNode && isImageNode(selectedSingleNode) ? selectedSingleNode : null

  const clearTransientUi = useCallback(() => {
    edgeToolbarClickAnchorRef.current = null
    setEdgeToolbar(null)
    setActiveImageTool(null)
    setCanvasPaletteOpen(false)
    setTonePaletteOpen(false)
    window.getSelection()?.removeAllRanges()

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  }, [])

  const handleViewportMoveStart = useCallback((_: MouseEvent | TouchEvent, viewport: Viewport) => {
    const wasViewportMoving =
      mediaPerformanceFlagsRef.current.viewportMoving ||
      mediaViewportMoveEndTimerRef.current !== null
    const isZoomInteraction = Math.abs(viewport.zoom - viewportSnapshot.zoom) > viewportZoomInteractionEpsilon

    clearMediaViewportMoveEndTimer()
    if (isZoomInteraction) {
      setViewportZoomInteraction(true)
    }
    setMediaViewportMovingActive(true, viewport.zoom)
    applyCoarseRuntimeVisibleNodeIds(viewport, 'viewport-move-start')
    recordCanvasPerformanceDiagnostic(
      {
        kind: 'viewport-move-start',
        component: 'FlowBoardPage',
        viewport,
      },
      {
        counter: 'viewportMoveStarts',
      },
    )

    if (wasViewportMoving) {
      updatePanRenderVerification(viewport)
      return
    }

    beginPanRenderVerification(viewport)
  }, [applyCoarseRuntimeVisibleNodeIds, clearMediaViewportMoveEndTimer, setMediaViewportMovingActive, setViewportZoomInteraction, viewportSnapshot.zoom])

  const handleViewportMove = useCallback((_: MouseEvent | TouchEvent, viewport: Viewport) => {
    if (
      !viewportZoomInteractionRef.current &&
      Math.abs(viewport.zoom - viewportSnapshot.zoom) > viewportZoomInteractionEpsilon
    ) {
      setViewportZoomInteraction(true)
    }
    updatePanRenderVerification(viewport)
  }, [setViewportZoomInteraction, viewportSnapshot.zoom])

  const handleViewportMoveEnd = useCallback((_: MouseEvent | TouchEvent | null, viewport: Viewport) => {
    clearMediaViewportMoveEndTimer()
    mediaViewportMoveEndTimerRef.current = window.setTimeout(() => {
      mediaViewportMoveEndTimerRef.current = null
      setMediaViewportMovingActive(false, viewport.zoom)
      applyExactRuntimeVisibleNodeIds(viewport, 'viewport-move-end')
      recordCanvasPerformanceDiagnostic(
        {
          kind: 'viewport-move-end',
          component: 'FlowBoardPage',
          viewport,
        },
        {
          counter: 'viewportMoveEnds',
        },
      )
      updatePanRenderVerification(viewport)
      clearPanRenderVerification(viewport)
      setViewportSnapshot((currentViewport) =>
        currentViewport.x === viewport.x &&
        currentViewport.y === viewport.y &&
        currentViewport.zoom === viewport.zoom
          ? currentViewport
          : viewport,
      )
    }, 90)
  }, [applyExactRuntimeVisibleNodeIds, clearMediaViewportMoveEndTimer, setMediaViewportMovingActive])

  const handleNodeClick = useCallback(() => {
    edgeToolbarClickAnchorRef.current = null
    setEdgeToolbar(null)
  }, [])

  return (
    <div className={`flow-shell${isEmbedMode ? ' flow-shell--embed' : ''}`}>
      {!isEmbedMode ? (
        <header className="flow-toolbar">
          <div className="flow-toolbar__title-group">
            <p className="flow-toolbar__eyebrow">角色设计白板</p>
            {hasActiveBoard ? (
              <input
                className="flow-title-input"
                onBlur={handleTitleBlur}
                onChange={(event) => handleTitleChange(event.target.value)}
                onFocus={handleTitleFocus}
                placeholder="输入白板标题"
                readOnly={isReadonly}
                value={boardTitle}
              />
            ) : (
              <div className="flow-title-empty">{toolbarTitle}</div>
            )}
            <div className="flow-toolbar__meta-row">
              <span className="flow-chip">{hasActiveBoard ? `ID · ${activeFlowId}` : `项目 · ${projectId}`}</span>
              {localFilePathLabel ? <span className="flow-chip">项目路径 · {localFilePathLabel}</span> : null}
              <span className="flow-chip">{hasActiveBoard ? `节点 ${nodes.length}` : `画板 ${boardSummaries.length}`}</span>
              <span className="flow-chip">{hasActiveBoard ? `连线 ${edges.length}` : `文件夹 ${flowFolders.length}`}</span>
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

      <div className={`flow-stage${shouldSimplifyInteractionVisuals ? ' flow-stage--interaction-simplified' : ''}`}>
        <div
          className={`flow-canvas${hasActiveBoard ? '' : ' flow-canvas--empty'}${shouldSimplifyInteractionVisuals ? ' flow-canvas--interaction-simplified' : ''}`}
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          ref={canvasRef}
          style={{ background: activeCanvasColor.background }}
        >
          {hasActiveBoard ? (
            <MediaRuntimeStoreProvider store={mediaRuntimeStoreRef.current}>
              <NodeVisualInteractionStoreProvider store={nodeVisualInteractionStoreRef.current}>
                <ReactFlow
                  defaultEdgeOptions={defaultEdgeOptionsRef.current}
                  defaultViewport={initialDocument.viewport}
                  deleteKeyCode={null}
                  edgeTypes={edgeTypesRef.current}
                  edges={renderedEdges}
                  edgesUpdatable={!isReadonly}
                  elementsSelectable={!isReadonly}
                  maxZoom={10}
                  minZoom={0.12}
                  nodeTypes={nodeTypesRef.current}
                  nodes={renderedNodes}
                  nodesConnectable={!isReadonly}
                  nodesDraggable={!isReadonly}
                  panOnDrag={[1]}
                  onConnect={handleConnect}
                  onConnectEnd={handleConnectEnd}
                  onConnectStart={handleConnectStart}
                  onEdgeClick={handleEdgeClick}
                  onEdgesChange={handleEdgesChange}
                  onMove={handleViewportMove}
                  onMoveStart={handleViewportMoveStart}
                  onMoveEnd={handleViewportMoveEnd}
                  onPaneClick={clearTransientUi}
                  onNodeClick={handleNodeClick}
                  onReconnect={handleReconnect}
                  onNodeDragStart={handleNodeDragStart}
                  onNodeDragStop={handleNodeDragStop}
                  onNodesChange={handleNodesChange}
                  onSelectionChange={handleSelectionChange}
                  proOptions={proOptionsRef.current}
                  selectionKeyCode={null}
                  selectionMode={SelectionMode.Partial}
                  selectionOnDrag
                >
                  {gridVisible ? (
                    <Background color={activeCanvasColor.dotColor} gap={24} size={1} variant={BackgroundVariant.Dots} />
                  ) : null}
                  {!isEmbedMode ? (
                    <Controls className="flow-controls" position="bottom-left" showFitView={false} showInteractive={false} />
                  ) : null}
                </ReactFlow>
              </NodeVisualInteractionStoreProvider>
            </MediaRuntimeStoreProvider>
          ) : (
            <div className="flow-empty-state">
              <div className="flow-empty-state__panel">
                <h3 className="flow-empty-state__title">当前项目还没有白板</h3>
                <p className="flow-empty-state__description">新建一张白板，或者导入现有白板开始编辑。</p>
                <div className="flow-empty-state__actions">
                  <button className="primary-button" onClick={() => onCreateBoardRequest?.()} type="button">
                    新建白板
                  </button>
                  <button className="secondary-button" onClick={() => void handleImportBoardFile()} type="button">
                    导入白板
                  </button>
                </div>
              </div>
            </div>
          )}

          {hasActiveBoard && edgeToolbar ? (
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

          {hasActiveBoard && imageViewer ? <ImageViewerOverlay key={`${imageViewer.nodeId}:${imageViewer.src}`} onClose={() => setImageViewer(null)} viewer={imageViewer} /> : null}
          {hasActiveBoard && videoViewer ? <VideoViewerOverlay key={`${videoViewer.nodeId}:${videoViewer.src}`} onClose={() => setVideoViewer(null)} viewer={videoViewer} /> : null}
          {hasActiveBoard && boardViewer ? <BoardViewerOverlay key={`${boardViewer.boardId}:${boardViewer.src}`} onClose={() => setBoardViewer(null)} onOpenBoard={handleOpenBoardReference} viewer={boardViewer} /> : null}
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
              <p className="flow-dock__label">MiniMax</p>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-prompt-input">
                  图像 / 视频提示词
                </label>
                <textarea
                  className="flow-dock__textarea"
                  id="minimax-prompt-input"
                  onChange={(event) => setMiniMaxPromptDraft(event.target.value)}
                  placeholder={selectedTextPrompt ? '可直接使用当前选中文本，或在这里输入更具体的提示词' : '输入提示词，生成图片或视频节点'}
                  rows={5}
                  value={minimaxPromptDraft}
                />
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!selectedTextPrompt}
                  onClick={() => void handleMiniMaxFillFromSelection()}
                  type="button"
                >
                  读取选中文本
                </button>
                <button
                  className="secondary-button"
                  disabled={minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxRewritePrompt()}
                  type="button"
                >
                  {minimaxBusyAction === 'text' ? '优化中…' : '优化提示词'}
                </button>
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!minimaxStatus?.connected || minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxGenerateImage()}
                  type="button"
                >
                  {minimaxBusyAction === 'image' ? '生成图片中…' : '生成图片节点'}
                </button>
                <button
                  className="secondary-button"
                  disabled={!minimaxStatus?.connected || minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxGenerateVideo()}
                  type="button"
                >
                  {minimaxBusyAction === 'video' ? '生成视频中…' : '生成视频节点'}
                </button>
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-voice-design-input">
                  声音设计描述
                </label>
                <textarea
                  className="flow-dock__textarea"
                  id="minimax-voice-design-input"
                  onChange={(event) => setMiniMaxVoiceDesignPrompt(event.target.value)}
                  placeholder="例如：成熟沉稳的中文女声，广告旁白质感，带一点电影预告片力度"
                  rows={4}
                  value={minimaxVoiceDesignPrompt}
                />
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-voice-preview-input">
                  试听文本
                </label>
                <textarea
                  className="flow-dock__textarea"
                  id="minimax-voice-preview-input"
                  onChange={(event) => setMiniMaxVoicePreviewText(event.target.value)}
                  placeholder="用于声音设计和声音克隆的试听文本"
                  rows={3}
                  value={minimaxVoicePreviewText}
                />
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!minimaxStatus?.connected || minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxDesignVoiceNode()}
                  type="button"
                >
                  {minimaxBusyAction === 'design-voice' ? '设计中…' : '声音设计节点'}
                </button>
                <button
                  className="secondary-button"
                  disabled={minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxFillFromSelection()}
                  type="button"
                >
                  从文本取灵感
                </button>
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-voice-clone-id-input">
                  克隆 voice_id
                </label>
                <input
                  className="flow-dock__input"
                  id="minimax-voice-clone-id-input"
                  onChange={(event) => setMiniMaxVoiceCloneIdDraft(event.target.value)}
                  placeholder="可留空，自动生成"
                  type="text"
                  value={minimaxVoiceCloneIdDraft}
                />
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-voice-clone-file-input">
                  参考音频
                </label>
                <input
                  accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
                  className="flow-dock__input"
                  id="minimax-voice-clone-file-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null
                    void handleMiniMaxVoiceCloneFileChange(file)
                  }}
                  type="file"
                />
                {minimaxVoiceCloneSource ? <p className="flow-dock__hint">已选择：{minimaxVoiceCloneSource.fileName}</p> : null}
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!minimaxStatus?.connected || !minimaxVoiceCloneSource || minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxCloneVoiceNode()}
                  type="button"
                >
                  {minimaxBusyAction === 'clone-voice' ? '克隆中…' : '声音克隆节点'}
                </button>
                <button
                  className="secondary-button"
                  disabled={minimaxBusyAction !== null}
                  onClick={() => {
                    if (selectedAudioNode?.data.voiceId) {
                      setMiniMaxVoiceCloneIdDraft(selectedAudioNode.data.voiceId)
                      setMiniMaxMessage('已读取当前选中音频节点的 voice_id。')
                    } else {
                      setMiniMaxMessage('当前没有选中带 voice_id 的音频节点。')
                    }
                  }}
                  type="button"
                >
                  读取选中 voice_id
                </button>
              </div>
              <div className="flow-dock__field">
                <label className="flow-dock__field-label" htmlFor="minimax-speech-text-input">
                  合成文本
                </label>
                <textarea
                  className="flow-dock__textarea"
                  id="minimax-speech-text-input"
                  onChange={(event) => setMiniMaxSpeechTextDraft(event.target.value)}
                  placeholder="用当前 voice_id 合成一条语音节点"
                  rows={3}
                  value={minimaxSpeechTextDraft}
                />
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  disabled={!minimaxStatus?.connected || minimaxBusyAction !== null}
                  onClick={() => void handleMiniMaxSynthesizeSpeechNode()}
                  type="button"
                >
                  {minimaxBusyAction === 'speech' ? '合成中…' : '生成语音节点'}
                </button>
                <button
                  className="secondary-button"
                  disabled={minimaxBusyAction !== null}
                  onClick={() => void refreshMiniMaxStatus()}
                  type="button"
                >
                  {minimaxBusyAction === 'status' ? '刷新中…' : '刷新状态'}
                </button>
              </div>
              <div className="flow-dock__stack">
                <button
                  className="secondary-button"
                  onClick={() => void copyToClipboard(getMiniMaxBridgeBaseUrl())}
                  type="button"
                >
                  复制 Bridge 地址
                </button>
              </div>
              <p className="flow-dock__hint">{minimaxStatusHint}</p>
              {selectedAudioNode?.data.voiceId ? <p className="flow-dock__hint">当前选中 voice_id：{selectedAudioNode.data.voiceId}</p> : null}
              {minimaxMessage ? <p className="flow-dock__hint">{minimaxMessage}</p> : null}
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
                {anytypeStatusHint}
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
                accept=".json,.roleflow-project.json,application/json"
                className="flow-hidden-file-input"
                onChange={(event) => {
                  const file = event.target.files?.[0]

                  if (file) {
                    void importProjectFile(file)
                  }
                }}
                ref={projectFileInputRef}
                type="file"
              />
              <input
                accept=".json,.roleflow.json,application/json"
                className="flow-hidden-file-input"
                onChange={(event) => {
                  const file = event.target.files?.[0]

                  if (file) {
                    void importBoardFile(file)
                  }
                }}
                ref={boardFileInputRef}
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
              {localFileName ? <p className="flow-dock__hint">{`已关联项目文件：${localFileName}`}</p> : null}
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
  const queryFlowId = searchParams.get('id')
  const isEmbedMode = searchParams.get('embed') === '1'
  const isReadonly = searchParams.get('readonly') === '1'
  const [projectRuntimeMode, setProjectRuntimeMode] = useState<ProjectRuntimeMode>('legacy')
  const [directoryRuntimeState, setDirectoryRuntimeState] = useState<DirectoryRuntimeState | null>(null)
  const [boardSummaries, setBoardSummaries] = useState<StoredFlowSummary[]>(() => {
    const snapshot = readCurrentFlowProjectSnapshot()

    if (snapshot && snapshot.boards.length > 0) {
      return sortBoardSummariesForSidebar(filterReservedBoardSummaries(snapshot.boards.map((board) => board.summary)))
    }

    return filterReservedBoardSummaries(listFlowDocuments())
  })
  const [flowFolders, setFlowFolders] = useState<StoredFlowFolder[]>(() => {
    const snapshot = readCurrentFlowProjectSnapshot()
    return snapshot?.folders ?? listFlowFolders()
  })
  const [recentLocalFiles, setRecentLocalFiles] = useState<RecentLocalFileEntry[]>(() => readRecentLocalFiles())
  const [boardSearch, setBoardSearch] = useState('')
  const [renamingBoardId, setRenamingBoardId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [folderRenameDraft, setFolderRenameDraft] = useState('')
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<string[]>([])
  const [sidebarContextMenu, setSidebarContextMenu] = useState<{ kind: 'board' | 'folder'; id: string; left: number; top: number } | null>(null)
  const [fileMenuOpen, setFileMenuOpen] = useState(false)
  const [hasFileActions, setHasFileActions] = useState(false)
  const [draggingBoardId, setDraggingBoardId] = useState<string | null>(null)
  const [dragOverBoardId, setDragOverBoardId] = useState<string | null>(null)
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null)
  const fileActionHandleRef = useRef<LocalFileActionHandle | null>(null)
  const projectStructureSyncTimerRef = useRef<number | null>(null)
  const flowDocumentRuntime = useMemo<FlowDocumentRuntime>(() => ({
    mode: projectRuntimeMode,
    directoryState: projectRuntimeMode === 'directory' ? directoryRuntimeState ?? undefined : undefined,
    readLegacy: (id) => readFlowDocument(id),
    writeLegacy: (_id, document) => {
      writeFlowDocument(document)
    },
  }), [directoryRuntimeState, projectRuntimeMode])

  initFlowDocumentRuntime(flowDocumentRuntime)

  const applyProjectSnapshotToSidebar = useCallback((snapshot: StoredFlowProjectSnapshot) => {
    if (projectStructureSyncTimerRef.current) {
      window.clearTimeout(projectStructureSyncTimerRef.current)
      projectStructureSyncTimerRef.current = null
    }

    setBoardSummaries(sortBoardSummariesForSidebar(filterReservedBoardSummaries(snapshot.boards.map((board) => board.summary))))
    setFlowFolders(
      [...snapshot.folders].sort(
        (left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN'),
      ),
    )
  }, [])

  const refreshBoardSummaries = useCallback(() => {
    if (projectRuntimeMode === 'directory') {
      setBoardSummaries((currentSummaries) =>
        sortBoardSummariesForSidebar(
          currentSummaries.map((summary) => {
            const document = getFlowDocument(summary.id)

            if (!document) {
              return summary
            }

            return {
              ...summary,
              title: document.title,
              updatedAt: document.updatedAt,
              canvasColor: document.canvasColor,
              nodeCount: document.nodes.length,
              edgeCount: document.edges.length,
            }
          }),
        ),
      )
      return
    }

    const currentProjectSnapshot = readCurrentFlowProjectSnapshot()

    if (currentProjectSnapshot && currentProjectSnapshot.boards.length > 0) {
      setBoardSummaries(
        filterReservedBoardSummaries(currentProjectSnapshot.boards
          .map((board) => {
            const document = readFlowDocument(board.summary.id)

            return {
              ...board.summary,
              title: document.title,
              updatedAt: document.updatedAt,
              canvasColor: document.canvasColor,
              nodeCount: document.nodes.length,
              edgeCount: document.edges.length,
            }
          }))
          .sort((left, right) => {
            if (left.pinned !== right.pinned) {
              return left.pinned ? -1 : 1
            }

            if (left.order !== right.order) {
              return left.order - right.order
            }

            return left.title.localeCompare(right.title, 'zh-Hans-CN') || left.id.localeCompare(right.id)
          }),
      )
      setFlowFolders(currentProjectSnapshot.folders)
      return
    }

    setBoardSummaries(filterReservedBoardSummaries(listFlowDocuments()))
    setFlowFolders(currentProjectSnapshot?.folders ?? listFlowFolders())
  }, [projectRuntimeMode])

  const visibleBoardSummaries = useMemo(
    () => filterReservedBoardSummaries(boardSummaries),
    [boardSummaries],
  )

  useEffect(() => {
    if (visibleBoardSummaries.length === boardSummaries.length) {
      return
    }

    setBoardSummaries(visibleBoardSummaries)
  }, [boardSummaries, visibleBoardSummaries])

  const activeFlowId = useMemo(() => {
    if (queryFlowId && visibleBoardSummaries.some((summary) => summary.id === queryFlowId)) {
      return queryFlowId
    }

    return visibleBoardSummaries[0]?.id ?? null
  }, [queryFlowId, visibleBoardSummaries])

  const navigateToBoard = useCallback((nextFlowId: string | null, replace = false) => {
    setFileMenuOpen(false)
    const nextParams = new URLSearchParams(searchParams)

    if (nextFlowId) {
      nextParams.set('id', nextFlowId)
    } else {
      nextParams.delete('id')
    }

    nextParams.delete('embed')
    nextParams.delete('readonly')
    const nextQuery = nextParams.toString()
    navigate(nextQuery ? `/flow?${nextQuery}` : '/flow', { replace })
  }, [navigate, searchParams])

  const handleOpenBoard = useCallback((nextFlowId: string) => {
    navigateToBoard(nextFlowId)
  }, [navigateToBoard])

  useEffect(() => {
    if (!queryFlowId || !reservedBoardIds.has(queryFlowId) || typeof window === 'undefined') {
      return
    }

    const nextFlowId = visibleBoardSummaries[0]?.id ?? null
    const nextUrl = new URL(window.location.href)

    if (nextFlowId) {
      nextUrl.searchParams.set('id', nextFlowId)
    } else {
      nextUrl.searchParams.delete('id')
    }

    nextUrl.searchParams.delete('embed')
    nextUrl.searchParams.delete('readonly')
    window.location.replace(nextUrl.toString())
  }, [queryFlowId, visibleBoardSummaries])

  useEffect(() => {
    if (queryFlowId && !visibleBoardSummaries.some((summary) => summary.id === queryFlowId)) {
      const nextParams = new URLSearchParams(searchParams)

      if (activeFlowId) {
        nextParams.set('id', activeFlowId)
      } else {
        nextParams.delete('id')
      }

      nextParams.delete('embed')
      nextParams.delete('readonly')
      const nextQuery = nextParams.toString()
      navigate(nextQuery ? `/flow?${nextQuery}` : '/flow', { replace: true })
      return
    }

    if (!queryFlowId && activeFlowId) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.set('id', activeFlowId)
      nextParams.delete('embed')
      nextParams.delete('readonly')
      navigate(`/flow?${nextParams.toString()}`, { replace: true })
    }
  }, [activeFlowId, navigate, queryFlowId, searchParams, visibleBoardSummaries])

  useEffect(() => {
    if (projectRuntimeMode === 'directory') {
      return
    }

    const projectInfo = readPersistedProjectInfo()

    writeCurrentFlowProjectSnapshot(
      buildFlowProjectSnapshot({
        projectId: projectInfo.id,
        projectTitle: projectInfo.title,
        lastFlowId: activeFlowId ?? undefined,
        folders: flowFolders,
        summaries: visibleBoardSummaries,
      }),
    )
  }, [activeFlowId, flowFolders, projectRuntimeMode, visibleBoardSummaries])

  const queueProjectStructureSync = useCallback(() => {
    if (projectStructureSyncTimerRef.current) {
      window.clearTimeout(projectStructureSyncTimerRef.current)
    }

    projectStructureSyncTimerRef.current = window.setTimeout(() => {
      projectStructureSyncTimerRef.current = null
      void fileActionHandleRef.current?.saveIfLinked?.()
    }, 80)
  }, [])

  useEffect(() => {
    return () => {
      if (projectStructureSyncTimerRef.current) {
        window.clearTimeout(projectStructureSyncTimerRef.current)
        projectStructureSyncTimerRef.current = null
      }
    }
  }, [])

  const handleCreateBoard = useCallback(() => {
    const nextFlowId = `flow-${nanoid(8)}`
    const nextDocument = projectRuntimeMode === 'directory'
      ? {
          ...getDefaultFlowDocument(nextFlowId),
          updatedAt: new Date().toISOString(),
        }
      : createFlowDocument(nextFlowId)

    if (projectRuntimeMode === 'directory') {
      setDirectoryRuntimeState((currentState) => ({
        boardRuntimeById: {
          ...(currentState?.boardRuntimeById ?? {}),
          [nextFlowId]: {
            doc: nextDocument,
            dirty: true,
          },
        },
        boardPathById: {
          ...(currentState?.boardPathById ?? {}),
        },
      }))
    }

    setBoardSummaries((currentSummaries) =>
      sortBoardSummariesForSidebar([
        ...currentSummaries,
        {
          id: nextDocument.id,
          title: nextDocument.title,
          updatedAt: nextDocument.updatedAt,
          pinned: false,
          order: currentSummaries.reduce((maxOrder, summary) => Math.max(maxOrder, summary.order), -1) + 1,
          canvasColor: nextDocument.canvasColor,
          nodeCount: nextDocument.nodes.length,
          edgeCount: nextDocument.edges.length,
          previewNodes: [],
        },
      ]),
    )
    queueProjectStructureSync()
    handleOpenBoard(nextFlowId)
  }, [handleOpenBoard, projectRuntimeMode, queueProjectStructureSync])

  const handleCreateFolder = useCallback(() => {
    const nextName = window.prompt('输入文件夹名称', `新建文件夹 ${flowFolders.length + 1}`)?.trim()

    if (!nextName) {
      return
    }

    const nextFolder = projectRuntimeMode === 'directory'
      ? createDirectoryFolder(nextName, flowFolders.length)
      : createFlowFolder(nextName)
    setFlowFolders((currentFolders) =>
      [...currentFolders, nextFolder].sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN')),
    )
    queueProjectStructureSync()
  }, [flowFolders.length, projectRuntimeMode, queueProjectStructureSync])

  const handleRegisterFileActions = useCallback((handle: LocalFileActionHandle | null) => {
    fileActionHandleRef.current = handle
    setHasFileActions(!!handle)
  }, [])

  const handleLocalFileStateChange = useCallback((state: { projectId: string; fileName: string; lastFlowId?: string }) => {
    if (!state.fileName) {
      return
    }

    setRecentLocalFiles(
      upsertRecentLocalFile({
        projectId: state.projectId,
        fileName: state.fileName,
        updatedAt: new Date().toISOString(),
        lastFlowId: state.lastFlowId,
      }),
    )
  }, [])

  const filteredBoardSummaries = useMemo(() => {
    const keyword = boardSearch.trim().toLowerCase()

    if (!keyword) {
      return visibleBoardSummaries
    }

    return visibleBoardSummaries.filter((summary) =>
      summary.title.toLowerCase().includes(keyword) || summary.id.toLowerCase().includes(keyword),
    )
  }, [boardSearch, visibleBoardSummaries])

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

    const document = getFlowDocument(boardId)

    if (!document) {
      handleCancelRename()
      return
    }

    const nextDocument = {
      ...document,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
    }

    setFlowDocument(boardId, nextDocument)
    refreshBoardSummaries()
    queueProjectStructureSync()
    handleCancelRename()
  }, [handleCancelRename, queueProjectStructureSync, refreshBoardSummaries, renameDraft])

  const handleStartFolderRename = useCallback((folder: StoredFlowFolder) => {
    setRenamingFolderId(folder.id)
    setFolderRenameDraft(folder.name)
    setSidebarContextMenu(null)
  }, [])

  const handleToggleFolderCollapse = useCallback((folderId: string) => {
    setCollapsedFolderIds((currentValue) =>
      currentValue.includes(folderId)
        ? currentValue.filter((value) => value !== folderId)
        : [...currentValue, folderId],
    )
  }, [])

  const handleSubmitFolderRename = useCallback((folderId: string) => {
    const nextName = folderRenameDraft.trim()

    if (!nextName) {
      handleCancelRename()
      return
    }

    if (projectRuntimeMode !== 'directory') {
      renameFlowFolder(folderId, nextName)
    }
    setFlowFolders((currentFolders) =>
      currentFolders.map((folder) => (folder.id === folderId ? { ...folder, name: nextName } : folder)),
    )
    queueProjectStructureSync()
    handleCancelRename()
  }, [folderRenameDraft, handleCancelRename, projectRuntimeMode, queueProjectStructureSync])

  const handleDeleteBoard = useCallback((boardId: string) => {
    const summary = boardSummaries.find((item) => item.id === boardId)

    if (!summary) {
      return
    }

    if (!window.confirm(`确定删除画布「${summary.title}」吗？`)) {
      return
    }

    const remainingSummaries = boardSummaries.filter((item) => item.id !== boardId)

    if (projectRuntimeMode === 'directory') {
      setDirectoryRuntimeState((currentState) => {
        if (!currentState) {
          return currentState
        }

        const nextBoardRuntimeById = { ...currentState.boardRuntimeById }
        const nextBoardPathById = { ...currentState.boardPathById }

        delete nextBoardRuntimeById[boardId]
        delete nextBoardPathById[boardId]

        return {
          boardRuntimeById: nextBoardRuntimeById,
          boardPathById: nextBoardPathById,
        }
      })
    } else {
      deleteFlowDocument(boardId)
    }

    setBoardSummaries(remainingSummaries)
    handleCancelRename()
    setSidebarContextMenu(null)

    if (activeFlowId !== boardId) {
      queueProjectStructureSync()
      return
    }

    if (remainingSummaries.length > 0) {
      handleOpenBoard(remainingSummaries[0].id)
      queueProjectStructureSync()
      return
    }

    navigateToBoard(null)
    queueProjectStructureSync()
  }, [activeFlowId, boardSummaries, handleCancelRename, handleOpenBoard, navigateToBoard, projectRuntimeMode, queueProjectStructureSync])

  const handleDeleteFolder = useCallback((folderId: string) => {
    const activeFolder = flowFolders.find((folder) => folder.id === folderId)

    if (!activeFolder) {
      return
    }

    if (!window.confirm(`确定删除文件夹「${activeFolder.name}」吗？文件夹内白板会移回未分组。`)) {
      return
    }

    if (projectRuntimeMode !== 'directory') {
      deleteFlowFolder(folderId)
    }
    setFlowFolders((currentFolders) => currentFolders.filter((folder) => folder.id !== folderId))
    setBoardSummaries((currentSummaries) =>
      currentSummaries.map((summary) => (summary.folderId === folderId ? { ...summary, folderId: undefined } : summary)),
    )
    queueProjectStructureSync()
    handleCancelRename()
    setSidebarContextMenu(null)
  }, [flowFolders, handleCancelRename, projectRuntimeMode, queueProjectStructureSync])

  const handleToggleBoardPin = useCallback((boardId: string) => {
    const currentSummary = boardSummaries.find((summary) => summary.id === boardId)

    if (!currentSummary) {
      return
    }

    if (projectRuntimeMode !== 'directory') {
      setFlowPinned(boardId, !currentSummary.pinned)
    }
    setBoardSummaries((currentSummaries) =>
      sortBoardSummariesForSidebar(
        currentSummaries.map((summary) =>
          summary.id === boardId
            ? {
                ...summary,
                pinned: !currentSummary.pinned,
              }
            : summary,
        ),
      ),
    )
    queueProjectStructureSync()
    setSidebarContextMenu(null)
  }, [boardSummaries, projectRuntimeMode, queueProjectStructureSync])

  const handleMoveBoardToFolder = useCallback((boardId: string, folderId?: string) => {
    if (projectRuntimeMode !== 'directory') {
      setFlowFolder(boardId, folderId)
    }
    setBoardSummaries((currentSummaries) =>
      currentSummaries.map((summary) => (summary.id === boardId ? { ...summary, folderId } : summary)),
    )
    queueProjectStructureSync()
    setSidebarContextMenu(null)
  }, [projectRuntimeMode, queueProjectStructureSync])

  const handleDocumentPersist = useCallback((document: StoredFlowDocument) => {
    setBoardSummaries((currentSummaries) =>
      sortBoardSummariesForSidebar(
        currentSummaries.map((summary) => (
          summary.id === document.id
            ? {
                ...summary,
                title: document.title,
                updatedAt: document.updatedAt,
                canvasColor: document.canvasColor,
                nodeCount: document.nodes.length,
                edgeCount: document.edges.length,
              }
            : summary
        )),
      ),
    )
  }, [])

  const handleDirectoryRuntimeLoad = useCallback((nextDirectoryRuntimeState: DirectoryRuntimeState) => {
    setDirectoryRuntimeState(nextDirectoryRuntimeState)
    setProjectRuntimeMode('directory')
  }, [])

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

      const normalizedSummaries = nextSummaries.map((summary, index) => ({
        ...summary,
        order: index,
      }))

      if (projectRuntimeMode !== 'directory') {
        setFlowOrders(normalizedSummaries.map((summary) => summary.id))
      }
      return sortBoardSummariesForSidebar(normalizedSummaries)
    })

    queueProjectStructureSync()
    setDragOverBoardId(null)
    setDraggingBoardId(null)
    setDragOverFolderId(null)
  }, [draggingBoardId, projectRuntimeMode, queueProjectStructureSync])

  const handleDropBoardIntoFolder = useCallback((folderId: string) => {
    if (!draggingBoardId) {
      return
    }

    if (projectRuntimeMode !== 'directory') {
      setFlowFolder(draggingBoardId, folderId)
    }
    setBoardSummaries((currentSummaries) =>
      currentSummaries.map((summary) => (summary.id === draggingBoardId ? { ...summary, folderId } : summary)),
    )
    queueProjectStructureSync()
    setDragOverFolderId(null)
    setDragOverBoardId(null)
    setDraggingBoardId(null)
  }, [draggingBoardId, projectRuntimeMode, queueProjectStructureSync])

  const handleDropBoardOutOfFolder = useCallback(() => {
    if (!draggingBoardId) {
      return
    }

    if (projectRuntimeMode !== 'directory') {
      setFlowFolder(draggingBoardId, undefined)
    }
    setBoardSummaries((currentSummaries) =>
      currentSummaries.map((summary) => (summary.id === draggingBoardId ? { ...summary, folderId: undefined } : summary)),
    )
    queueProjectStructureSync()
    setDragOverFolderId(null)
    setDragOverBoardId(null)
    setDraggingBoardId(null)
  }, [draggingBoardId, projectRuntimeMode, queueProjectStructureSync])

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
      className={`flow-sidebar__item${summary.id === activeFlowId ? ' flow-sidebar__item--active' : ''}${dragOverBoardId === summary.id ? ' flow-sidebar__item--drag-over' : ''}`}
      draggable
      key={summary.id}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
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
        <div className="flow-sidebar__thumbnail">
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
    activeFlowId,
    dragOverBoardId,
    draggingBoardId,
    handleBoardDrop,
    handleCancelRename,
    handleOpenBoard,
    handleSubmitRename,
    renameDraft,
    renamingBoardId,
  ])

  const renderFolderSection = useCallback((folder: StoredFlowFolder) => {
    const folderBoards = regularBoardSummaries.filter((summary) => summary.folderId === folder.id)
    const isCollapsed = collapsedFolderIds.includes(folder.id)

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
        <div className="flow-sidebar__folder-header">
          {renamingFolderId === folder.id ? (
            <input
              autoFocus
              className="flow-sidebar__rename-input flow-sidebar__rename-input--folder"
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
            <button
              className="flow-sidebar__folder-title"
              onClick={() => handleToggleFolderCollapse(folder.id)}
              type="button"
            >
              <span>{folder.name}</span>
              <span className={`flow-sidebar__folder-chevron${isCollapsed ? ' flow-sidebar__folder-chevron--collapsed' : ''}`} aria-hidden="true">
                ⌄
              </span>
            </button>
          )}
        </div>

        {!isCollapsed ? (
          <div className="flow-sidebar__group-list">
            {folderBoards.map(renderBoardItem)}
          </div>
        ) : null}
      </section>
    )
  }, [
    boardSearch,
    collapsedFolderIds,
    dragOverFolderId,
    draggingBoardId,
    folderRenameDraft,
    handleCancelRename,
    handleDropBoardIntoFolder,
    handleSubmitFolderRename,
    handleToggleFolderCollapse,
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
                  void fileActionHandleRef.current?.createBlankProject()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">新建空白项目</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.open()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">打开项目</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.exportBoard()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">导出当前白板</span>
              </button>
              <button
                className="flow-sidebar__file-menu-item"
                onClick={() => {
                  setFileMenuOpen(false)
                  void fileActionHandleRef.current?.importBoard()
                }}
                type="button"
              >
                <span className="flow-sidebar__file-menu-title">导入单白板</span>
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
                <p className="flow-sidebar__file-menu-label">最近项目</p>
                {recentLocalFiles.length > 0 ? (
                  recentLocalFiles.map((entry) => (
                    <button
                      className={`flow-sidebar__file-menu-item${entry.lastFlowId === activeFlowId ? ' flow-sidebar__file-menu-item--active' : ''}`}
                      key={`${entry.projectId}:${entry.fileName}`}
                      onClick={() => {
                        setFileMenuOpen(false)
                        void fileActionHandleRef.current?.openRecentProject(entry.projectId, entry.lastFlowId)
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
            boardSummaries={visibleBoardSummaries}
            flowFolders={flowFolders}
            flowId={activeFlowId}
            isEmbedMode={isEmbedMode}
            isReadonly={isReadonly}
            key={`${activeFlowId ?? 'empty'}:${isEmbedMode}:${isReadonly}`}
            onCreateBoardRequest={handleCreateBoard}
            onDirectoryRuntimeLoad={handleDirectoryRuntimeLoad}
            onDocumentPersist={handleDocumentPersist}
            onFileActionHandleChange={handleRegisterFileActions}
            onLocalFileStateChange={handleLocalFileStateChange}
            onNavigateToBoard={navigateToBoard}
            onProjectSnapshotReplace={applyProjectSnapshotToSidebar}
            projectRuntimeMode={projectRuntimeMode}
          />
        </ReactFlowProvider>
      </div>
    </div>
  )
}




