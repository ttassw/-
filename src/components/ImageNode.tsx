import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Handle, Position, type NodeProps } from 'reactflow'
import type { StoredImageOverlayStroke } from '../lib/flowStorage'
import {
  createImageOverlayPreviewDataUrl,
  drawStoredImageOverlayStroke,
  normalizeImageOverlayPoint,
} from '../lib/imageOverlayPreview'
import { chooseImageVariant, fitImageNodeSize } from '../lib/mediaNodeBuilders'
import { useVerifyNodeRenderDuringDrag } from './dragRenderVerification'
import {
  areCanvasPerformanceDiagnosticsEnabled,
  recordCanvasPerformanceDiagnostic,
} from './canvasPerformanceDiagnostics'
import {
  useImageAssetRecord,
  useMediaPerformancePhase,
  useMediaViewportZoom,
} from './mediaRuntimeStore'
import { useNodeVisualState } from './nodeVisualInteractionStore'
import './media-node-handles.css'

export type ImageToolMode = 'draw' | 'erase' | null
type EditorMode = 'title' | null

export type ImageNodeData = {
  title: string
  assetId?: string
  imageSrc?: string
  naturalWidth: number
  naturalHeight: number
  overlayStrokes: StoredImageOverlayStroke[]
  onTitleChange: (nextValue: string) => void
  onOverlayChange: (nextValue: StoredImageOverlayStroke[]) => void
  onToolChange?: (nextValue: ImageToolMode) => void
  onOpenViewer?: () => void
  onResizeStateChange?: (nextValue: boolean) => void
  onEditStart?: () => void
  onEditEnd?: () => void
  readOnly?: boolean
}

function ImageNodeComponent({ data, id }: NodeProps<ImageNodeData>) {
  useVerifyNodeRenderDuringDrag(id, 'ImageNode')
  const diagnosticsEnabled = areCanvasPerformanceDiagnosticsEnabled()
  const titleInputRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isTitleComposingRef = useRef(false)
  const drawingPointerIdRef = useRef<number | null>(null)
  const [activeEditor, setActiveEditor] = useState<EditorMode>(null)
  const [draftTitle, setDraftTitle] = useState(data.title)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })
  const [draftStroke, setDraftStroke] = useState<StoredImageOverlayStroke | null>(null)
  const { activeTool, connectionHint, renderMounted, runtimeVisible } = useNodeVisualState(id)
  const shouldResolveImageAsset = renderMounted || runtimeVisible
  const imageAsset = useImageAssetRecord(data.assetId, shouldResolveImageAsset)
  const shouldTrackAssetVariant = runtimeVisible && !!data.assetId && !!imageAsset
  const mediaPerformancePhase = useMediaPerformancePhase(shouldTrackAssetVariant)
  const mediaViewportZoom = useMediaViewportZoom(shouldTrackAssetVariant)
  const naturalWidth = imageAsset?.naturalWidth ?? data.naturalWidth
  const naturalHeight = imageAsset?.naturalHeight ?? data.naturalHeight
  const fittedSize = useMemo(
    () => fitImageNodeSize(naturalWidth, naturalHeight),
    [naturalHeight, naturalWidth],
  )
  const [stableVariant, setStableVariant] = useState<ReturnType<typeof chooseImageVariant> | null>(() =>
    runtimeVisible && data.assetId && imageAsset
      ? chooseImageVariant(
          fittedSize.width,
          fittedSize.height,
          mediaViewportZoom,
        )
      : null,
  )
  const [displayedImageSrc, setDisplayedImageSrc] = useState(() => {
    if (data.assetId) {
      if (!imageAsset) {
        return ''
      }

      const variant = stableVariant ?? 'thumb'

      return (
        imageAsset.variants[variant] ??
        imageAsset.variants.medium ??
        imageAsset.variants.thumb ??
        imageAsset.variants.full
      )
    }

    return data.imageSrc ?? ''
  })
  const pendingLoadedImageSrcRef = useRef<string | null>(null)

  useEffect(() => {
    if (!diagnosticsEnabled) {
      return
    }

    recordCanvasPerformanceDiagnostic({
      kind: 'component-mount',
      component: 'ImageNode',
      nodeId: id,
    })

    return () => {
      recordCanvasPerformanceDiagnostic({
        kind: 'component-unmount',
        component: 'ImageNode',
        nodeId: id,
      })
    }
  }, [diagnosticsEnabled, id])

  useEffect(() => {
    if (!diagnosticsEnabled) {
      return
    }

    recordCanvasPerformanceDiagnostic(
      {
        kind: 'displayed-src-change',
        component: 'ImageNode',
        nodeId: id,
        displayedImageSrc,
      },
      {
        counter: 'imageDisplayedSrcChanges',
      },
    )
  }, [diagnosticsEnabled, displayedImageSrc, id])

  useEffect(() => {
    if (!diagnosticsEnabled) {
      return
    }

    const mediaElement = mediaRef.current

    if (!mediaElement) {
      return
    }

    const emitSize = () => {
      const rect = mediaElement.getBoundingClientRect()
      const style = window.getComputedStyle(mediaElement)
      recordCanvasPerformanceDiagnostic({
        kind: 'media-frame-layout',
        component: 'ImageNode',
        nodeId: id,
        width: Number(rect.width.toFixed(2)),
        height: Number(rect.height.toFixed(2)),
        opacity: style.opacity,
        visibility: style.visibility,
      })
    }

    emitSize()
    const observer = new ResizeObserver(emitSize)
    observer.observe(mediaElement)
    return () => observer.disconnect()
  }, [diagnosticsEnabled, id])

  const handleDisplayedImageElementRef = useCallback((node: HTMLImageElement | null) => {
    if (!diagnosticsEnabled) {
      return
    }

    recordCanvasPerformanceDiagnostic({
      kind: 'dom-element',
      component: 'ImageNode',
      nodeId: id,
      element: 'img',
      mounted: !!node,
      src: node?.currentSrc ?? node?.src ?? null,
    })
  }, [diagnosticsEnabled, id])

  useEffect(() => {
    if (!runtimeVisible) {
      return
    }

    if (!data.assetId || !imageAsset) {
      setStableVariant(null)
      return
    }

    if (mediaPerformancePhase !== 'idle') {
      return
    }

    const nextVariant = chooseImageVariant(
      fittedSize.width,
      fittedSize.height,
      mediaViewportZoom,
    )

    setStableVariant((currentVariant) =>
      currentVariant === nextVariant ? currentVariant : nextVariant,
    )
  }, [
    data.assetId,
    fittedSize.height,
    fittedSize.width,
    imageAsset,
    runtimeVisible,
    mediaPerformancePhase,
    mediaViewportZoom,
  ])

  const candidateImageSrc = useMemo(() => {
    if (data.assetId) {
      if (!imageAsset) {
        return renderMounted ? displayedImageSrc : ''
      }

      const variant = runtimeVisible ? (stableVariant ?? 'thumb') : 'thumb'

      return (
        imageAsset.variants[variant] ??
        imageAsset.variants.medium ??
        imageAsset.variants.thumb ??
        imageAsset.variants.full
      )
    }

    return data.imageSrc ?? ''
  }, [data.assetId, data.imageSrc, displayedImageSrc, imageAsset, renderMounted, runtimeVisible, stableVariant])

  useEffect(() => {
    if (!diagnosticsEnabled) {
      return
    }

    recordCanvasPerformanceDiagnostic(
      {
        kind: 'candidate-src-change',
        component: 'ImageNode',
        nodeId: id,
        candidateImageSrc,
        runtimeVisible,
      },
      {
        counter: 'imageCandidateSrcChanges',
      },
    )
  }, [candidateImageSrc, diagnosticsEnabled, id, runtimeVisible])

  useEffect(() => {
    if (!shouldResolveImageAsset) {
      return
    }

    if (!candidateImageSrc) {
      pendingLoadedImageSrcRef.current = null

      if (mediaPerformancePhase === 'idle') {
        setDisplayedImageSrc((currentSrc) => (currentSrc ? '' : currentSrc))
      }

      return
    }

    if (candidateImageSrc === displayedImageSrc) {
      pendingLoadedImageSrcRef.current = null
      return
    }

    let cancelled = false
    const preloadImage = new window.Image()

    const handleReady = () => {
      if (cancelled) {
        return
      }

      if (mediaPerformancePhase === 'idle' || !displayedImageSrc) {
        pendingLoadedImageSrcRef.current = null
        setDisplayedImageSrc((currentSrc) => (currentSrc === candidateImageSrc ? currentSrc : candidateImageSrc))
        return
      }

      pendingLoadedImageSrcRef.current = candidateImageSrc
      recordCanvasPerformanceDiagnostic(
        {
          kind: 'displayed-src-deferred',
          component: 'ImageNode',
          nodeId: id,
          candidateImageSrc,
          phase: mediaPerformancePhase,
        },
        {
          counter: 'imageDeferredSrcChanges',
        },
      )
    }

    preloadImage.onload = handleReady
    preloadImage.onerror = () => {
      if (cancelled || pendingLoadedImageSrcRef.current !== candidateImageSrc) {
        return
      }

      pendingLoadedImageSrcRef.current = null
    }
    preloadImage.src = candidateImageSrc

    if (preloadImage.complete) {
      handleReady()
    }

    return () => {
      cancelled = true
      preloadImage.onload = null
      preloadImage.onerror = null
    }
  }, [candidateImageSrc, displayedImageSrc, mediaPerformancePhase, shouldResolveImageAsset])

  useEffect(() => {
    if (!shouldResolveImageAsset || !runtimeVisible || mediaPerformancePhase !== 'idle') {
      return
    }

    const pendingLoadedImageSrc = pendingLoadedImageSrcRef.current

    if (!pendingLoadedImageSrc || pendingLoadedImageSrc === displayedImageSrc) {
      return
    }

    pendingLoadedImageSrcRef.current = null
    setDisplayedImageSrc(pendingLoadedImageSrc)
  }, [displayedImageSrc, mediaPerformancePhase, runtimeVisible, shouldResolveImageAsset])

  const assetStatus = data.assetId ? (imageAsset ? 'ready' : 'loading') : data.imageSrc ? 'ready' : 'missing'
  const titleValue = data.title.trim() || '图片节点'
  const renderedStrokes = useMemo(
    () => (draftStroke ? [...data.overlayStrokes, draftStroke] : data.overlayStrokes),
    [data.overlayStrokes, draftStroke],
  )
  const shouldRenderLiveOverlay = activeTool !== null || draftStroke !== null
  const overlayPreviewSrc = useMemo(() => {
    if (shouldRenderLiveOverlay || data.overlayStrokes.length === 0) {
      return null
    }

    return createImageOverlayPreviewDataUrl(
      data.overlayStrokes,
      naturalWidth,
      naturalHeight,
    )
  }, [data.overlayStrokes, naturalHeight, naturalWidth, shouldRenderLiveOverlay])

  useEffect(() => {
    if (activeEditor !== 'title') {
      return
    }

    window.requestAnimationFrame(() => {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    })
  }, [activeEditor])

  useEffect(() => {
    if (!shouldRenderLiveOverlay) {
      return
    }

    const mediaElement = mediaRef.current

    if (!mediaElement) {
      return
    }

    const updateSize = () => {
      setCanvasSize({
        width: mediaElement.clientWidth,
        height: mediaElement.clientHeight,
      })
    }

    updateSize()

    const observer = new ResizeObserver(updateSize)
    observer.observe(mediaElement)

    return () => observer.disconnect()
  }, [shouldRenderLiveOverlay])

  useEffect(() => {
    if (!shouldRenderLiveOverlay) {
      return
    }

    const canvasElement = canvasRef.current

    if (!canvasElement || canvasSize.width === 0 || canvasSize.height === 0) {
      return
    }

    const devicePixelRatio = window.devicePixelRatio || 1
    canvasElement.width = Math.round(canvasSize.width * devicePixelRatio)
    canvasElement.height = Math.round(canvasSize.height * devicePixelRatio)
    canvasElement.style.width = `${canvasSize.width}px`
    canvasElement.style.height = `${canvasSize.height}px`

    const context = canvasElement.getContext('2d')

    if (!context) {
      return
    }

    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
    context.clearRect(0, 0, canvasSize.width, canvasSize.height)

    for (const stroke of renderedStrokes) {
      drawStoredImageOverlayStroke(context, stroke, canvasSize.width, canvasSize.height)
    }
  }, [canvasSize.height, canvasSize.width, renderedStrokes, shouldRenderLiveOverlay])

  function beginTitleEditing() {
    if (data.readOnly) {
      return
    }

    data.onEditStart?.()
    setDraftTitle(data.title)
    setActiveEditor('title')
  }

  function commitTitle(nextTitle = draftTitle) {
    data.onTitleChange(nextTitle)
  }

  function endEditing() {
    commitTitle()
    setActiveEditor(null)
    data.onEditEnd?.()
  }

  function toNormalizedPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()

    return {
      x: normalizeImageOverlayPoint((event.clientX - rect.left) / rect.width),
      y: normalizeImageOverlayPoint((event.clientY - rect.top) / rect.height),
    }
  }

  function handleCanvasPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (data.readOnly || !activeTool) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawingPointerIdRef.current = event.pointerId

    const point = toNormalizedPoint(event)
    setDraftStroke({
      id: `stroke-${Date.now()}`,
      mode: activeTool,
      color: activeTool === 'draw' ? '#eb6b2c' : '#000000',
      size: activeTool === 'draw' ? 0.018 : 0.045,
      points: [point],
    })
  }

  function handleCanvasPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!draftStroke || drawingPointerIdRef.current !== event.pointerId) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    const point = toNormalizedPoint(event)
    setDraftStroke((currentStroke) =>
      currentStroke
        ? {
            ...currentStroke,
            points: [...currentStroke.points, point],
          }
        : currentStroke,
    )
  }

  function finishStroke(event?: ReactPointerEvent<HTMLCanvasElement>) {
    if (event && drawingPointerIdRef.current === event.pointerId) {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    drawingPointerIdRef.current = null

    if (!draftStroke) {
      return
    }

    data.onOverlayChange([...data.overlayStrokes, draftStroke])
    setDraftStroke(null)
  }

  return (
    <div
      className={`editable-node image-node media-node${connectionHint ? ' editable-node--connection-target' : ''}${
        activeTool ? ' image-node--tool-active' : ''
      }`}
    >
      <div className="media-node__handle-layer media-node__handle-layer--hitboxes">
        <Handle className="media-node__handle-hitbox media-node__handle-hitbox--left" id="left-target" position={Position.Left} type="target" />
        <Handle className="media-node__handle-hitbox media-node__handle-hitbox--right" id="right-target" position={Position.Right} type="target" />
        <Handle className="media-node__handle-hitbox media-node__handle-hitbox--top" id="top-target" position={Position.Top} type="target" />
        <Handle className="media-node__handle-hitbox media-node__handle-hitbox--bottom" id="bottom-target" position={Position.Bottom} type="target" />
      </div>

      <div className="media-node__handle-layer media-node__handle-layer--buttons">
        <Handle className="media-node__handle-button media-node__handle-button--left" id="left-source" position={Position.Left} type="source" />
        <Handle className="media-node__handle-button media-node__handle-button--right" id="right-source" position={Position.Right} type="source" />
        <Handle className="media-node__handle-button media-node__handle-button--top" id="top-source" position={Position.Top} type="source" />
        <Handle className="media-node__handle-button media-node__handle-button--bottom" id="bottom-source" position={Position.Bottom} type="source" />
      </div>

      <div className="media-node__content-layer">
      {activeEditor === 'title' && !data.readOnly ? (
        <input
          ref={titleInputRef}
          className="image-node__title image-node__title--editing media-node__title-layer nodrag nopan"
          value={draftTitle}
          placeholder="输入图片标题"
          onBlur={endEditing}
          onChange={(event) => {
            const nextTitle = event.target.value
            setDraftTitle(nextTitle)

            if (!isTitleComposingRef.current) {
              commitTitle(nextTitle)
            }
          }}
          onCompositionStart={() => {
            isTitleComposingRef.current = true
          }}
          onCompositionEnd={(event) => {
            isTitleComposingRef.current = false
            const nextTitle = event.currentTarget.value
            setDraftTitle(nextTitle)
            commitTitle(nextTitle)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              titleInputRef.current?.blur()
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="image-node__title media-node__title-layer nodrag nopan"
          title="双击编辑图片标题"
          onDoubleClick={(event) => {
            event.stopPropagation()
            beginTitleEditing()
          }}
        >
          {titleValue}
        </button>
      )}

      <div
        ref={mediaRef}
        className="image-node__media-frame media-node__display-layer"
        onDoubleClick={(event) => {
          if (activeTool) {
            return
          }

          event.stopPropagation()
          data.onOpenViewer?.()
        }}
      >
        {displayedImageSrc ? (
          <img
            alt={titleValue}
            className="image-node__media"
            draggable={false}
            decoding="async"
            loading="lazy"
            ref={handleDisplayedImageElementRef}
            src={displayedImageSrc}
          />
        ) : (
          <div className="image-node__placeholder">
            {assetStatus === 'loading' ? '加载图片中…' : '图片暂不可用'}
          </div>
        )}

        {!shouldRenderLiveOverlay && overlayPreviewSrc ? (
          <img
            alt=""
            aria-hidden="true"
            className="image-node__overlay-preview"
            draggable={false}
            src={overlayPreviewSrc}
          />
        ) : null}

        {shouldRenderLiveOverlay ? (
          <canvas
            ref={canvasRef}
            className={`image-node__overlay${activeTool ? ' image-node__overlay--active' : ''}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
          />
        ) : null}
      </div>
      </div>
    </div>
  )
}

function areImageNodePropsEqual(prev: NodeProps<ImageNodeData>, next: NodeProps<ImageNodeData>) {
  return (
    prev.data.title === next.data.title &&
    prev.data.assetId === next.data.assetId &&
    prev.data.imageSrc === next.data.imageSrc &&
    prev.data.naturalWidth === next.data.naturalWidth &&
    prev.data.naturalHeight === next.data.naturalHeight &&
    prev.data.readOnly === next.data.readOnly &&
    prev.data.overlayStrokes === next.data.overlayStrokes
  )
}

export const ImageNode = memo(ImageNodeComponent, areImageNodePropsEqual)
