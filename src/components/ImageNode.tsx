import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Handle, Position, type NodeProps } from 'reactflow'
import type { ImageAssetVariant } from '../lib/imageAssetStorage'
import type { StoredImageOverlayStroke } from '../lib/flowStorage'

export type ImageToolMode = 'draw' | 'erase' | null

type EditorMode = 'title' | null

export type ImageNodeData = {
  title: string
  assetId?: string
  imageSrc?: string
  resolvedImageSrc?: string
  naturalWidth: number
  naturalHeight: number
  overlayStrokes: StoredImageOverlayStroke[]
  assetStatus?: 'loading' | 'ready' | 'missing'
  renderVariant?: ImageAssetVariant
  connectionHint?: boolean
  activeTool?: ImageToolMode
  onTitleChange: (nextValue: string) => void
  onOverlayChange: (nextValue: StoredImageOverlayStroke[]) => void
  onToolChange?: (nextValue: ImageToolMode) => void
  onOpenViewer?: () => void
  onResizeStateChange?: (nextValue: boolean) => void
  onEditStart?: () => void
  onEditEnd?: () => void
  readOnly?: boolean
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: StoredImageOverlayStroke,
  width: number,
  height: number,
) {
  if (stroke.points.length === 0) {
    return
  }

  const lineWidth = Math.max(2, stroke.size * Math.min(width, height))

  context.save()
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = lineWidth
  context.globalCompositeOperation = stroke.mode === 'erase' ? 'destination-out' : 'source-over'
  context.strokeStyle = stroke.color

  if (stroke.points.length === 1) {
    const point = stroke.points[0]
    context.beginPath()
    context.arc(point.x * width, point.y * height, lineWidth / 2, 0, Math.PI * 2)
    context.fillStyle = stroke.mode === 'erase' ? '#000000' : stroke.color
    context.fill()
    context.restore()
    return
  }

  context.beginPath()
  stroke.points.forEach((point, index) => {
    const x = point.x * width
    const y = point.y * height

    if (index === 0) {
      context.moveTo(x, y)
    } else {
      context.lineTo(x, y)
    }
  })
  context.stroke()
  context.restore()
}

export function ImageNode({ data }: NodeProps<ImageNodeData>) {
  const titleInputRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isTitleComposingRef = useRef(false)
  const drawingPointerIdRef = useRef<number | null>(null)
  const [activeEditor, setActiveEditor] = useState<EditorMode>(null)
  const [draftTitle, setDraftTitle] = useState(data.title)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })
  const [draftStroke, setDraftStroke] = useState<StoredImageOverlayStroke | null>(null)

  const activeTool = data.activeTool ?? null
  const displayedImageSrc = data.resolvedImageSrc ?? data.imageSrc ?? ''
  const renderedStrokes = useMemo(
    () => (draftStroke ? [...data.overlayStrokes, draftStroke] : data.overlayStrokes),
    [data.overlayStrokes, draftStroke],
  )
  const shouldRenderOverlay = activeTool !== null || renderedStrokes.length > 0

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
    if (!shouldRenderOverlay) {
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
  }, [shouldRenderOverlay])

  useEffect(() => {
    if (!shouldRenderOverlay) {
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
      drawStroke(context, stroke, canvasSize.width, canvasSize.height)
    }
  }, [canvasSize.height, canvasSize.width, renderedStrokes, shouldRenderOverlay])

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
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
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

  const titleValue = data.title.trim() || '图片节点'

  return (
    <div
      className={`editable-node image-node${data.connectionHint ? ' editable-node--connection-target' : ''}${
        activeTool ? ' image-node--tool-active' : ''
      }`}
    >
      <Handle className="editable-node__target editable-node__target--left" id="left-target" position={Position.Left} type="target" />
      <Handle className="editable-node__target editable-node__target--right" id="right-target" position={Position.Right} type="target" />
      <Handle className="editable-node__target editable-node__target--top" id="top-target" position={Position.Top} type="target" />
      <Handle className="editable-node__target editable-node__target--bottom" id="bottom-target" position={Position.Bottom} type="target" />

      <Handle className="editable-node__action editable-node__action--left" id="left-source" position={Position.Left} type="source" />
      <Handle className="editable-node__action editable-node__action--right" id="right-source" position={Position.Right} type="source" />
      <Handle className="editable-node__action editable-node__action--top" id="top-source" position={Position.Top} type="source" />
      <Handle className="editable-node__action editable-node__action--bottom" id="bottom-source" position={Position.Bottom} type="source" />


      {activeEditor === 'title' && !data.readOnly ? (
        <input
          className="image-node__title image-node__title--editing nodrag nopan"
          onBlur={endEditing}
          onChange={(event) => {
            const nextTitle = event.target.value
            setDraftTitle(nextTitle)

            if (!isTitleComposingRef.current) {
              commitTitle(nextTitle)
            }
          }}
          onCompositionEnd={(event) => {
            isTitleComposingRef.current = false
            const nextTitle = event.currentTarget.value
            setDraftTitle(nextTitle)
            commitTitle(nextTitle)
          }}
          onCompositionStart={() => {
            isTitleComposingRef.current = true
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              titleInputRef.current?.blur()
            }
          }}
          placeholder="输入图片标题"
          ref={titleInputRef}
          value={draftTitle}
        />
      ) : (
        <button
          className="image-node__title nodrag nopan"
          onDoubleClick={(event) => {
            event.stopPropagation()
            beginTitleEditing()
          }}
          title="双击编辑图片标题"
          type="button"
        >
          {titleValue}
        </button>
      )}

      <div
        className="image-node__media-frame"
        onDoubleClick={(event) => {
          if (activeTool) {
            return
          }

          event.stopPropagation()
          data.onOpenViewer?.()
        }}
        ref={mediaRef}
      >
        {displayedImageSrc ? (
          <img
            alt={titleValue}
            className="image-node__media"
            draggable={false}
            src={displayedImageSrc}
          />
        ) : (
          <div className="image-node__placeholder">
            {data.assetStatus === 'loading' ? '加载图片中...' : '图片不可用'}
          </div>
        )}
        {shouldRenderOverlay ? (
          <canvas
            className={`image-node__overlay${activeTool ? ' image-node__overlay--active' : ''}`}
            onPointerCancel={finishStroke}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={finishStroke}
            ref={canvasRef}
          />
        ) : null}
      </div>
    </div>
  )
}
