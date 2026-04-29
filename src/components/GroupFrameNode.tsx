import { memo, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Handle, Position, type NodeProps } from 'reactflow'
import { useVerifyNodeRenderDuringDrag } from './dragRenderVerification'

const groupFillOptions = [
  '#dfe5ea',
  '#d9e4ef',
  '#dce7dd',
  '#e9dfd4',
  '#e8ddd9',
  '#e1dced',
] as const

export type GroupFrameNodeData = {
  title: string
  fill?: string
  collapsed?: boolean
  expandedWidth?: number
  expandedHeight?: number
  readOnly?: boolean
  onTitleChange?: (nextValue: string) => void
  onFillChange?: (nextValue: string) => void
  onToggleCollapse?: (anchor?: { xRatio: number, yRatio: number }) => void
}

function hexToRgba(value: string, alpha: number) {
  const normalized = value.replace('#', '')

  if (normalized.length !== 6) {
    return `rgba(243, 245, 247, ${alpha})`
  }

  const red = Number.parseInt(normalized.slice(0, 2), 16)
  const green = Number.parseInt(normalized.slice(2, 4), 16)
  const blue = Number.parseInt(normalized.slice(4, 6), 16)

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`
}

function GroupFrameNodeComponent({ id, data, selected }: NodeProps<GroupFrameNodeData>) {
  const isComposingRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(data.title)
  const [isPaletteVisible, setIsPaletteVisible] = useState(false)
  useVerifyNodeRenderDuringDrag(id, 'GroupFrameNode')

  useEffect(() => {
    if (!isPaletteVisible) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target

      if (!(target instanceof Node)) {
        return
      }

      if (rootRef.current?.contains(target)) {
        return
      }

      setIsPaletteVisible(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [isPaletteVisible])

  function commitTitle(nextTitle = draftTitle) {
    if (nextTitle !== data.title) {
      data.onTitleChange?.(nextTitle)
    }
  }

  function handleDoubleClick() {
    if (data.readOnly) {
      return
    }

    setDraftTitle(data.title)
    setIsEditing(true)
  }

  function handleBlur() {
    commitTitle()
    setIsEditing(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitTitle()
      setIsEditing(false)
    }
  }

  function getCollapseAnchor(button: HTMLButtonElement | null) {
    if (!button || !rootRef.current) {
      return { xRatio: 0.64, yRatio: 0.12 }
    }

    const rootRect = rootRef.current.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()
    const centerX = buttonRect.left + buttonRect.width / 2
    const centerY = buttonRect.top + buttonRect.height / 2

    return {
      xRatio: Math.min(1, Math.max(0, (centerX - rootRect.left) / Math.max(rootRect.width, 1))),
      yRatio: Math.min(1, Math.max(0, (centerY - rootRect.top) / Math.max(rootRect.height, 1))),
    }
  }

  const fill = data.fill ?? '#dfe5ea'
  const colorStyle = {
    '--group-fill': fill,
    '--group-fill-bg': hexToRgba(fill, 0.9),
    '--group-fill-strong': hexToRgba(fill, 0.98),
    '--group-fill-soft': hexToRgba(fill, 0.97),
    '--group-fill-border': hexToRgba(fill, 0.28),
  } as CSSProperties

  return (
    <div
      className={`group-frame${selected ? ' group-frame--selected' : ''}${data.collapsed ? ' group-frame--collapsed' : ''}`}
      onDoubleClick={() => {
        if (data.readOnly) {
          return
        }

        setIsPaletteVisible(true)
      }}
      ref={rootRef}
    >
      <Handle className="editable-node__target editable-node__target--left" id="left-target" position={Position.Left} type="target" />
      <Handle className="editable-node__target editable-node__target--right" id="right-target" position={Position.Right} type="target" />
      <Handle className="editable-node__target editable-node__target--top" id="top-target" position={Position.Top} type="target" />
      <Handle className="editable-node__target editable-node__target--bottom" id="bottom-target" position={Position.Bottom} type="target" />

      <Handle className="editable-node__action editable-node__action--left" id="left-source" position={Position.Left} type="source" />
      <Handle className="editable-node__action editable-node__action--right" id="right-source" position={Position.Right} type="source" />
      <Handle className="editable-node__action editable-node__action--top" id="top-source" position={Position.Top} type="source" />
      <Handle className="editable-node__action editable-node__action--bottom" id="bottom-source" position={Position.Bottom} type="source" />

      <div className="group-frame__drag-handle" />
      <div className="group-frame__body" style={colorStyle} />

      <div className="group-frame__header" style={colorStyle}>
        <div className="group-frame__title-anchor">
          {isEditing && !data.readOnly ? (
            <input
              autoFocus
              className="group-frame__title group-frame__title--editing nodrag nopan"
              onBlur={handleBlur}
              onChange={(event) => {
                const nextTitle = event.target.value
                setDraftTitle(nextTitle)

                if (!isComposingRef.current) {
                  commitTitle(nextTitle)
                }
              }}
              onCompositionEnd={(event) => {
                isComposingRef.current = false
                const nextTitle = event.currentTarget.value
                setDraftTitle(nextTitle)
                commitTitle(nextTitle)
              }}
              onCompositionStart={() => {
                isComposingRef.current = true
              }}
              onKeyDown={handleKeyDown}
              style={colorStyle}
              value={draftTitle}
            />
          ) : (
            <button
              className="group-frame__title nodrag nopan"
              onDoubleClick={(event) => {
                event.stopPropagation()
                handleDoubleClick()
              }}
              style={colorStyle}
              type="button"
            >
              {data.title || '新分组'}
            </button>
          )}

          {!data.readOnly ? (
            <button
              className="group-frame__collapse nodrag nopan"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                setIsPaletteVisible(false)
                data.onToggleCollapse?.(getCollapseAnchor(event.currentTarget))
              }}
              style={colorStyle}
              type="button"
            >
              {data.collapsed ? '+' : '−'}
            </button>
          ) : null}
        </div>
      </div>

      {!data.readOnly && !data.collapsed ? (
        <button
          className="group-frame__color-toggle nodrag nopan"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setIsPaletteVisible((current) => !current)
          }}
          style={colorStyle}
          type="button"
        >
          调色
        </button>
      ) : null}

      {!data.readOnly && !data.collapsed && isPaletteVisible ? (
        <div className="group-frame__palette nodrag nopan">
          {groupFillOptions.map((fillOption) => (
            <button
              className={`group-frame__swatch${(data.fill ?? '#dfe5ea') === fillOption ? ' group-frame__swatch--active' : ''}`}
              key={fillOption}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                data.onFillChange?.(fillOption)
                setIsPaletteVisible(false)
              }}
              style={{ backgroundColor: fillOption }}
              type="button"
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function areGroupFrameNodePropsEqual(
  prev: NodeProps<GroupFrameNodeData>,
  next: NodeProps<GroupFrameNodeData>,
) {
  return (
    prev.id === next.id &&
    prev.selected === next.selected &&
    prev.data.title === next.data.title &&
    prev.data.fill === next.data.fill &&
    prev.data.collapsed === next.data.collapsed &&
    prev.data.expandedWidth === next.data.expandedWidth &&
    prev.data.expandedHeight === next.data.expandedHeight &&
    prev.data.readOnly === next.data.readOnly
  )
}

export const GroupFrameNode = memo(GroupFrameNodeComponent, areGroupFrameNodePropsEqual)
