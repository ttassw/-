import { useEffect, useRef, useState } from 'react'
import { Handle, Position, type NodeProps } from 'reactflow'

export type VideoNodeData = {
  title: string
  assetId?: string
  posterSrc?: string
  resolvedVideoSrc?: string
  naturalWidth: number
  naturalHeight: number
  duration: number
  connectionHint?: boolean
  autoplayEnabled?: boolean
  onTitleChange: (nextValue: string) => void
  onOpenViewer?: () => void
  onHoverChange?: (hovered: boolean) => void
  onResizeStateChange?: (nextValue: boolean) => void
  onEditStart?: () => void
  onEditEnd?: () => void
  readOnly?: boolean
}

function formatDuration(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '00:00'
  }

  const minutes = Math.floor(duration / 60)
  const seconds = Math.floor(duration % 60)
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
}

export function VideoNode({ data }: NodeProps<VideoNodeData>) {
  const titleInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const isTitleComposingRef = useRef(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState(data.title)
  const [hovered, setHovered] = useState(false)

  const titleValue = data.title.trim() || '视频节点'
  const canPreview = hovered && !!data.resolvedVideoSrc && !!data.autoplayEnabled

  useEffect(() => {
    if (!editingTitle) {
      return
    }

    window.requestAnimationFrame(() => {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    })
  }, [editingTitle])

  useEffect(() => {
    const element = videoRef.current

    if (!element) {
      return
    }

    if (!canPreview) {
      element.pause()
      element.currentTime = 0
      return
    }

    void element.play().catch(() => undefined)
  }, [canPreview])

  function beginTitleEditing() {
    if (data.readOnly) {
      return
    }

    data.onEditStart?.()
    setDraftTitle(data.title)
    setEditingTitle(true)
  }

  function commitTitle(nextTitle = draftTitle) {
    data.onTitleChange(nextTitle)
  }

  function finishTitleEditing() {
    commitTitle()
    setEditingTitle(false)
    data.onEditEnd?.()
  }

  function handleHoverChange(nextHovered: boolean) {
    setHovered(nextHovered)
    data.onHoverChange?.(nextHovered)
  }

  return (
    <div className={`editable-node video-node${data.connectionHint ? ' editable-node--connection-target' : ''}`}>
      <Handle className="editable-node__target editable-node__target--left" id="left-target" position={Position.Left} type="target" />
      <Handle className="editable-node__target editable-node__target--right" id="right-target" position={Position.Right} type="target" />
      <Handle className="editable-node__target editable-node__target--top" id="top-target" position={Position.Top} type="target" />
      <Handle className="editable-node__target editable-node__target--bottom" id="bottom-target" position={Position.Bottom} type="target" />

      <Handle className="editable-node__action editable-node__action--left" id="left-source" position={Position.Left} type="source" />
      <Handle className="editable-node__action editable-node__action--right" id="right-source" position={Position.Right} type="source" />
      <Handle className="editable-node__action editable-node__action--top" id="top-source" position={Position.Top} type="source" />
      <Handle className="editable-node__action editable-node__action--bottom" id="bottom-source" position={Position.Bottom} type="source" />

      {editingTitle && !data.readOnly ? (
        <input
          className="video-node__title video-node__title--editing nodrag nopan"
          onBlur={finishTitleEditing}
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
          placeholder="输入视频标题"
          ref={titleInputRef}
          value={draftTitle}
        />
      ) : (
        <button
          className="video-node__title nodrag nopan"
          onDoubleClick={(event) => {
            event.stopPropagation()
            beginTitleEditing()
          }}
          title="双击编辑视频标题"
          type="button"
        >
          {titleValue}
        </button>
      )}

      <div
        className="video-node__media-frame"
        onDoubleClick={(event) => {
          event.stopPropagation()
          data.onOpenViewer?.()
        }}
        onMouseEnter={() => handleHoverChange(true)}
        onMouseLeave={() => handleHoverChange(false)}
      >
        {canPreview ? (
          <video
            className="video-node__media"
            loop
            muted
            playsInline
            poster={data.posterSrc}
            preload="metadata"
            ref={videoRef}
            src={data.resolvedVideoSrc}
          />
        ) : data.posterSrc ? (
          <img
            alt={titleValue}
            className="video-node__media"
            draggable={false}
            src={data.posterSrc}
          />
        ) : (
          <div className="video-node__placeholder">视频暂不可预览</div>
        )}

        <div className="video-node__footer">
          <span className="video-node__duration">{formatDuration(data.duration)}</span>
        </div>
      </div>
    </div>
  )
}
