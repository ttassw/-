import { memo, useCallback, useEffect, useEffectEvent, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Handle, NodeResizeControl, Position, ResizeControlVariant, type NodeProps } from 'reactflow'
import { useVerifyNodeRenderDuringDrag } from './dragRenderVerification'
import { useNodeVisualState } from './nodeVisualInteractionStore'

export type NodeTone = 'mist' | 'stone' | 'slate' | 'smoke' | 'sage' | 'frost' | 'blush' | 'dusk'

type ColorOption = {
  name: string
  value: string
}

const textColorOptions: ColorOption[] = [
  { name: '??', value: '#2b2f36' },
  { name: '???', value: '#aeb3bb' },
  { name: '???', value: '#e0bf12' },
  { name: '???', value: '#f4ab31' },
  { name: '???', value: '#f25d2a' },
  { name: '???', value: '#d92d9c' },
  { name: '??', value: '#9c50d3' },
  { name: '???', value: '#4863e7' },
  { name: '???', value: '#2f9adf' },
  { name: '???', value: '#23b9b0' },
  { name: '??', value: '#63c400' },
]

const highlightColorOptions: ColorOption[] = [
  { name: '??', value: 'transparent' },
  { name: '???', value: '#f1f1f1' },
  { name: '???', value: '#fbf2c3' },
  { name: '???', value: '#fde8bf' },
  { name: '???', value: '#fbded6' },
  { name: '???', value: '#f6d5ea' },
  { name: '??', value: '#eadcf6' },
  { name: '???', value: '#dde3fb' },
  { name: '???', value: '#d8edfb' },
  { name: '???', value: '#d1efed' },
  { name: '??', value: '#dff2c9' },
]

type SelectionToolbarState = {
  visible: boolean
  left: number
  top: number
}

type ColorMenu = 'text' | 'highlight' | null
type EditorMode = 'title' | 'content' | null
type CaretPoint = { x: number; y: number } | null

export type EditableTextNodeData = {
  title: string
  contentHtml: string
  tone?: NodeTone
  onTitleChange: (nextValue: string) => void
  onContentChange: (nextValue: string) => void
  onEditStart?: () => void
  onEditEnd?: () => void
  readOnly?: boolean
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function plainTextToHtml(value: string) {
  return value
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => `<div>${escapeHtml(line)}</div>`)
    .join('')
}

function getPreviewHtml(contentHtml: string) {
  return contentHtml.trim() ? contentHtml : '<div>双击编辑内容</div>'
}

function placeCaretAtPoint(contentElement: HTMLElement, point: CaretPoint) {
  if (!point) {
    return false
  }

  const selection = window.getSelection()

  if (!selection) {
    return false
  }

  if (document.caretPositionFromPoint) {
    const caret = document.caretPositionFromPoint(point.x, point.y)

    if (caret && contentElement.contains(caret.offsetNode)) {
      const range = document.createRange()
      range.setStart(caret.offsetNode, caret.offset)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      return true
    }
  }

  if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(point.x, point.y)

    if (range && contentElement.contains(range.startContainer)) {
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      return true
    }
  }

  return false
}

function moveCaretToEnd(contentElement: HTMLElement) {
  const selection = window.getSelection()

  if (!selection) {
    return
  }

  const range = document.createRange()
  range.selectNodeContents(contentElement)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

function EditableTextNodeComponent({
  id,
  data,
  selected,
}: NodeProps<EditableTextNodeData>) {
  const nodeRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const pendingCaretPointRef = useRef<CaretPoint>(null)
  const lastSelectionRangeRef = useRef<Range | null>(null)
  const isTitleComposingRef = useRef(false)
  const [activeEditor, setActiveEditor] = useState<EditorMode>(null)
  const [draftTitle, setDraftTitle] = useState(data.title)
  const [toolbarState, setToolbarState] = useState<SelectionToolbarState>({
    visible: false,
    left: 0,
    top: 0,
  })
  const [openColorMenu, setOpenColorMenu] = useState<ColorMenu>(null)
  useVerifyNodeRenderDuringDrag(id, 'EditableTextNode')
  const { connectionHint } = useNodeVisualState(id)

  useEffect(() => {
    const contentElement = contentRef.current

    if (!contentElement || activeEditor !== 'content') {
      return
    }

    const nextHtml = data.contentHtml || '<div><br></div>'

    if (contentElement.innerHTML !== nextHtml) {
      contentElement.innerHTML = nextHtml
    }
  }, [activeEditor, data.contentHtml])

  function hideToolbar() {
    setOpenColorMenu(null)
    lastSelectionRangeRef.current = null
    setToolbarState((currentState) =>
      currentState.visible ? { ...currentState, visible: false } : currentState,
    )
  }

  function syncSelectionToolbar() {
    if (activeEditor !== 'content') {
      hideToolbar()
      return
    }

    const selection = window.getSelection()
    const nodeElement = nodeRef.current

    if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !nodeElement) {
      hideToolbar()
      return
    }

    const range = selection.getRangeAt(0)

    if (!nodeElement.contains(range.commonAncestorContainer)) {
      hideToolbar()
      return
    }

    lastSelectionRangeRef.current = range.cloneRange()

    const rangeRect = range.getBoundingClientRect()
    const nodeRect = nodeElement.getBoundingClientRect()
    const toolbarTop = Math.max(rangeRect.top - nodeRect.top - 58, -46)

    setToolbarState({
      visible: true,
      left: rangeRect.left - nodeRect.left + rangeRect.width / 2,
      top: toolbarTop,
    })
  }

  const onSyncSelectionToolbar = useEffectEvent(syncSelectionToolbar)

  useEffect(() => {
    if (activeEditor === 'title') {
      window.requestAnimationFrame(() => {
        titleInputRef.current?.focus()
        titleInputRef.current?.select()
      })
      return
    }

    if (activeEditor === 'content') {
      window.requestAnimationFrame(() => {
        const contentElement = contentRef.current

        if (!contentElement) {
          return
        }

        contentElement.focus()

        const placed = placeCaretAtPoint(contentElement, pendingCaretPointRef.current)

        if (!placed) {
          moveCaretToEnd(contentElement)
        }

        pendingCaretPointRef.current = null
        window.requestAnimationFrame(onSyncSelectionToolbar)
      })
    }
  }, [activeEditor])

  useEffect(() => {
    function handleDocumentSelectionChange() {
      window.requestAnimationFrame(onSyncSelectionToolbar)
    }

    document.addEventListener('selectionchange', handleDocumentSelectionChange)
    return () => document.removeEventListener('selectionchange', handleDocumentSelectionChange)
  }, [])

  function beginEditing(mode: Exclude<EditorMode, null>, point?: CaretPoint) {
    if (data.readOnly) {
      return
    }

    if (mode === 'title') {
      setDraftTitle(data.title)
    }

    if (mode === 'content') {
      pendingCaretPointRef.current = point ?? null
    }

    if (activeEditor !== mode) {
      data.onEditStart?.()
      setActiveEditor(mode)
    }
  }

  const commitTitle = useCallback((nextTitle = draftTitle) => {
    if (nextTitle !== data.title) {
      data.onTitleChange(nextTitle)
    }
  }, [data, draftTitle])

  const endEditing = useCallback(() => {
    if (activeEditor === 'title') {
      commitTitle()
    }

    pendingCaretPointRef.current = null
    setActiveEditor(null)
    hideToolbar()
    data.onEditEnd?.()
  }, [activeEditor, commitTitle, data])

  useEffect(() => {
    function handleDocumentMouseDown(event: MouseEvent) {
      const target = event.target

      if (!(target instanceof Node)) {
        return
      }

      if (
        nodeRef.current?.contains(target) ||
        toolbarRef.current?.contains(target)
      ) {
        return
      }

      window.getSelection()?.removeAllRanges()
      hideToolbar()

      if (activeEditor) {
        endEditing()
      }
    }

    document.addEventListener('mousedown', handleDocumentMouseDown)
    return () => document.removeEventListener('mousedown', handleDocumentMouseDown)
  }, [activeEditor, endEditing])

  function handleContentInput() {
    data.onContentChange(contentRef.current?.innerHTML || '<div><br></div>')
    window.requestAnimationFrame(syncSelectionToolbar)
  }

  function handleSelectionChange() {
    window.requestAnimationFrame(syncSelectionToolbar)
  }

  function restoreSavedSelection() {
    const selection = window.getSelection()
    const savedRange = lastSelectionRangeRef.current

    if (!selection || !savedRange) {
      return false
    }

    const contentElement = contentRef.current

    if (!contentElement || !contentElement.contains(savedRange.commonAncestorContainer)) {
      return false
    }

    selection.removeAllRanges()
    selection.addRange(savedRange.cloneRange())
    return true
  }

  function applyCommand(command: 'bold' | 'foreColor' | 'hiliteColor', value?: string) {
    if (data.readOnly) {
      return
    }

    contentRef.current?.focus()
    restoreSavedSelection()
    document.execCommand(command, false, value)
    handleContentInput()
    window.requestAnimationFrame(syncSelectionToolbar)
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    event.preventDefault()
    const text = event.clipboardData.getData('text/plain')
    const html = plainTextToHtml(text)
    document.execCommand('insertHTML', false, html || '<div><br></div>')
    handleContentInput()
  }

  function handleColorMenuToggle(menu: ColorMenu) {
    contentRef.current?.focus()
    restoreSavedSelection()
    setOpenColorMenu((currentMenu) => (currentMenu === menu ? null : menu))
  }

  function handleToolbarPress(event: ReactMouseEvent, callback: () => void) {
    event.preventDefault()
    event.stopPropagation()
    callback()
  }

  function handleTitleDoubleClick(event: ReactMouseEvent) {
    event.stopPropagation()
    beginEditing('title')
  }

  function handleContentDoubleClick(event: ReactMouseEvent) {
    event.stopPropagation()
    beginEditing('content', { x: event.clientX, y: event.clientY })
  }

  function handlePreviewMouseDownCapture(event: ReactMouseEvent) {
    if (event.detail > 1) {
      event.stopPropagation()
    }
  }

  const isTitleEditing = activeEditor === 'title' && !data.readOnly
  const isContentEditing = activeEditor === 'content' && !data.readOnly
  const titleValue = data.title.trim() || '未命名阶段'

  return (
    <div
      className={`editable-node editable-node--${data.tone ?? 'mist'}${
        connectionHint ? ' editable-node--connection-target' : ''
      }`}
      ref={nodeRef}
    >
      {!data.readOnly ? (
        <>
          <NodeResizeControl
            className="editable-node__resize-handle"
            minHeight={120}
            minWidth={220}
            position="top-left"
            style={{ display: selected ? undefined : 'none' }}
            variant={ResizeControlVariant.Handle}
          />
          <NodeResizeControl
            className="editable-node__resize-handle"
            minHeight={120}
            minWidth={220}
            position="top-right"
            style={{ display: selected ? undefined : 'none' }}
            variant={ResizeControlVariant.Handle}
          />
          <NodeResizeControl
            className="editable-node__resize-handle"
            minHeight={120}
            minWidth={220}
            position="bottom-left"
            style={{ display: selected ? undefined : 'none' }}
            variant={ResizeControlVariant.Handle}
          />
          <NodeResizeControl
            className="editable-node__resize-handle"
            minHeight={120}
            minWidth={220}
            position="bottom-right"
            style={{ display: selected ? undefined : 'none' }}
            variant={ResizeControlVariant.Handle}
          />
        </>
      ) : null}

      <Handle className="editable-node__target editable-node__target--left" id="left-target" position={Position.Left} type="target" />
      <Handle className="editable-node__target editable-node__target--right" id="right-target" position={Position.Right} type="target" />
      <Handle className="editable-node__target editable-node__target--top" id="top-target" position={Position.Top} type="target" />
      <Handle className="editable-node__target editable-node__target--bottom" id="bottom-target" position={Position.Bottom} type="target" />

      <Handle className="editable-node__action editable-node__action--left" id="left-source" position={Position.Left} type="source" />
      <Handle className="editable-node__action editable-node__action--right" id="right-source" position={Position.Right} type="source" />
      <Handle className="editable-node__action editable-node__action--top" id="top-source" position={Position.Top} type="source" />
      <Handle className="editable-node__action editable-node__action--bottom" id="bottom-source" position={Position.Bottom} type="source" />

      {toolbarState.visible ? (
        <div
          className="node-toolbar nodrag nopan"
          onMouseDown={(event) => event.preventDefault()}
          ref={toolbarRef}
          style={{
            left: toolbarState.left,
            top: toolbarState.top,
          }}
        >
          <button
            className="node-toolbar__button"
            onMouseDown={(event) => handleToolbarPress(event, () => applyCommand('bold'))}
            type="button"
          >
            B
          </button>
          <button
            className={`node-toolbar__button${openColorMenu === 'text' ? ' node-toolbar__button--active' : ''}`}
            onMouseDown={(event) => handleToolbarPress(event, () => handleColorMenuToggle('text'))}
            type="button"
          >
            A
          </button>
          <button
            className={`node-toolbar__button${openColorMenu === 'highlight' ? ' node-toolbar__button--active' : ''}`}
            onMouseDown={(event) => handleToolbarPress(event, () => handleColorMenuToggle('highlight'))}
            type="button"
          >
            H
          </button>

          {openColorMenu ? (
            <div className="node-toolbar__menu">
              {(openColorMenu === 'text' ? textColorOptions : highlightColorOptions).map((option) => (
                <button
                  className="node-toolbar__swatch-button"
                  key={`${openColorMenu}-${option.value}`}
                  onMouseDown={(event) =>
                    handleToolbarPress(event, () => {
                      applyCommand(openColorMenu === 'text' ? 'foreColor' : 'hiliteColor', option.value)
                      setOpenColorMenu(null)
                    })
                  }
                  type="button"
                >
                  <span
                    className={`node-toolbar__swatch${option.value === 'transparent' ? ' node-toolbar__swatch--empty' : ''}`}
                    style={option.value === 'transparent' ? undefined : { backgroundColor: option.value }}
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {isTitleEditing ? (
        <input
          className="editable-node__title editable-node__title--editing nodrag nopan"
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
              commitTitle()
              titleInputRef.current?.blur()
            }
          }}
          placeholder="输入节点标题"
          ref={titleInputRef}
          value={draftTitle}
        />
      ) : (
        <div
          className="editable-node__title-text"
          onDoubleClickCapture={handleTitleDoubleClick}
          onMouseDownCapture={handlePreviewMouseDownCapture}
          onDoubleClick={handleTitleDoubleClick}
          title="双击编辑标题"
        >
          {titleValue}
        </div>
      )}

      {isContentEditing ? (
        <div
          className="editable-node__content editable-node__content--editing nodrag nopan"
          contentEditable
          onBlur={endEditing}
          onInput={handleContentInput}
          onKeyUp={handleSelectionChange}
          onMouseUp={handleSelectionChange}
          onPaste={handlePaste}
          ref={contentRef}
          suppressContentEditableWarning
        />
      ) : (
        <div
          className="editable-node__content editable-node__content--preview"
          dangerouslySetInnerHTML={{ __html: getPreviewHtml(data.contentHtml) }}
          onDoubleClickCapture={handleContentDoubleClick}
          onMouseDownCapture={handlePreviewMouseDownCapture}
          onDoubleClick={handleContentDoubleClick}
          title="双击编辑内容"
        />
      )}
    </div>
  )
}

function areEditableTextNodePropsEqual(
  prev: NodeProps<EditableTextNodeData>,
  next: NodeProps<EditableTextNodeData>,
) {
  return (
    prev.id === next.id &&
    prev.selected === next.selected &&
    prev.data.title === next.data.title &&
    prev.data.contentHtml === next.data.contentHtml &&
    prev.data.tone === next.data.tone &&
    prev.data.readOnly === next.data.readOnly
  )
}

export const EditableTextNode = memo(EditableTextNodeComponent, areEditableTextNodePropsEqual)
