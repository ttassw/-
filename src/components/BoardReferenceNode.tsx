import { Handle, Position, type NodeProps } from 'reactflow'

export type BoardReferenceNodeData = {
  title: string
  boardId: string
  canvasColor?: string
  connectionHint?: boolean
  onPreviewBoard?: () => void
  onOpenBoard?: () => void
  readOnly?: boolean
}

export function BoardReferenceNode({ data }: NodeProps<BoardReferenceNodeData>) {
  return (
    <div className={`board-node${data.connectionHint ? ' editable-node--connection-target' : ''}`}>
      <Handle className="editable-node__target editable-node__target--left" id="left-target" position={Position.Left} type="target" />
      <Handle className="editable-node__target editable-node__target--right" id="right-target" position={Position.Right} type="target" />
      <Handle className="editable-node__target editable-node__target--top" id="top-target" position={Position.Top} type="target" />
      <Handle className="editable-node__target editable-node__target--bottom" id="bottom-target" position={Position.Bottom} type="target" />

      <Handle className="editable-node__action editable-node__action--left" id="left-source" position={Position.Left} type="source" />
      <Handle className="editable-node__action editable-node__action--right" id="right-source" position={Position.Right} type="source" />
      <Handle className="editable-node__action editable-node__action--top" id="top-source" position={Position.Top} type="source" />
      <Handle className="editable-node__action editable-node__action--bottom" id="bottom-source" position={Position.Bottom} type="source" />

      <button
        className={`board-node__preview board-node__preview--${data.canvasColor ?? 'mist'} nodrag nopan`}
        onClick={() => data.onPreviewBoard?.()}
        type="button"
      >
        <div className="board-node__badge">{'\u753b\u5e03'}</div>
        <div className="board-node__title">{data.title}</div>
      </button>
      <div className="board-node__footer">
        <span className="board-node__meta">{`ID \u00b7 ${data.boardId}`}</span>
        <button
          className="board-node__open nodrag nopan"
          onClick={() => data.onPreviewBoard?.()}
          type="button"
        >
          {'\u9884\u89c8'}
        </button>
      </div>
    </div>
  )
}
