import { AudioNode } from './AudioNode'
import { MarkerType } from 'reactflow'
import { EditableTextNode } from './EditableTextNode'
import { GroupFrameNode } from './GroupFrameNode'
import { ImageNode } from './ImageNode'
import { BoardReferenceNode } from './BoardReferenceNode'
import { VideoNode } from './VideoNode'

export const flowNodeTypes = Object.freeze({
  editableText: EditableTextNode,
  audioNode: AudioNode,
  imageNode: ImageNode,
  videoNode: VideoNode,
  boardReference: BoardReferenceNode,
  groupFrame: GroupFrameNode,
})

export const flowEdgeTypes = Object.freeze({})

export const flowDefaultEdgeOptions = Object.freeze({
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
})

export const flowProOptions = Object.freeze({ hideAttribution: true })
