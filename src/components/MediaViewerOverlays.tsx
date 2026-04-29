import { useEffect, useRef, useState } from 'react'

export type ImageViewerState = {
  nodeId: string
  assetId?: string
  title: string
  src: string
}

export type VideoViewerState = {
  nodeId: string
  assetId?: string
  title: string
  src: string
  posterSrc?: string
  duration: number
}

export type BoardViewerState = {
  boardId: string
  title: string
  src: string
}

function formatDuration(duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) {
    return '00:00'
  }

  const minutes = Math.floor(duration / 60)
  const seconds = Math.floor(duration % 60)
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
}

export function ImageViewerOverlay({
  viewer,
  onClose,
}: {
  viewer: ImageViewerState
  onClose: () => void
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function clampZoom(nextZoom: number) {
    return Math.min(Math.max(nextZoom, 1), 8)
  }

  return (
    <div
      className="image-viewer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      role="presentation"
    >
      <div
        className="image-viewer-overlay__meta"
        onMouseDown={(event) => {
          event.stopPropagation()
        }}
      >
        <h3 className="image-viewer-overlay__title" title={viewer.title}>
          {viewer.title}
        </h3>
        <button className="secondary-button image-viewer-overlay__close" onClick={onClose} type="button">
          关闭
        </button>
      </div>
      <div
        className="image-viewer-overlay__frame"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose()
          }
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
          draggingRef.current = null
          setZoom(1)
          setOffset({ x: 0, y: 0 })
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) {
            return
          }

          setOffset({
            x: draggingRef.current.originX + event.clientX - draggingRef.current.x,
            y: draggingRef.current.originY + event.clientY - draggingRef.current.y,
          })
        }}
        onPointerUp={() => {
          draggingRef.current = null
        }}
        onWheel={(event) => {
          event.preventDefault()

          const frameRect = frameRef.current?.getBoundingClientRect()

          if (!frameRect) {
            setZoom((currentZoom) => clampZoom(currentZoom * (event.deltaY > 0 ? 0.92 : 1.08)))
            return
          }

          const nextZoom = clampZoom(zoom * (event.deltaY > 0 ? 0.92 : 1.08))
          const ratio = nextZoom / zoom
          const pointerX = event.clientX - frameRect.left - frameRect.width / 2
          const pointerY = event.clientY - frameRect.top - frameRect.height / 2

          setOffset((currentOffset) => ({
            x: currentOffset.x - pointerX * (ratio - 1),
            y: currentOffset.y - pointerY * (ratio - 1),
          }))
          setZoom(nextZoom)
        }}
        ref={frameRef}
      >
        <div className="image-viewer-overlay__stage">
          <img
            alt={viewer.title}
            className={`image-viewer-overlay__image${zoom > 1 ? ' image-viewer-overlay__image--zoomed' : ''}`}
            onPointerDown={(event) => {
              if (zoom <= 1) {
                return
              }

              draggingRef.current = {
                x: event.clientX,
                y: event.clientY,
                originX: offset.x,
                originY: offset.y,
              }
            }}
            draggable={false}
            src={viewer.src}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            }}
          />
        </div>
      </div>
    </div>
  )
}

export function VideoViewerOverlay({
  viewer,
  onClose,
}: {
  viewer: VideoViewerState
  onClose: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = useState(true)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(viewer.duration)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    const videoElement = videoRef.current

    if (!videoElement) {
      return
    }

    const handleLoadedMetadata = () => {
      setDuration(Number.isFinite(videoElement.duration) ? Math.max(0, videoElement.duration) : viewer.duration)
    }
    const handleTimeUpdate = () => {
      setCurrentTime(videoElement.currentTime)
    }
    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => setIsPlaying(false)

    handleLoadedMetadata()

    videoElement.addEventListener('loadedmetadata', handleLoadedMetadata)
    videoElement.addEventListener('timeupdate', handleTimeUpdate)
    videoElement.addEventListener('play', handlePlay)
    videoElement.addEventListener('pause', handlePause)

    return () => {
      videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata)
      videoElement.removeEventListener('timeupdate', handleTimeUpdate)
      videoElement.removeEventListener('play', handlePlay)
      videoElement.removeEventListener('pause', handlePause)
    }
  }, [viewer.duration, viewer.src])

  function togglePlayback() {
    const videoElement = videoRef.current

    if (!videoElement) {
      return
    }

    if (videoElement.paused) {
      void videoElement.play().catch(() => undefined)
      return
    }

    videoElement.pause()
  }

  return (
    <div
      className="image-viewer-overlay video-viewer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      role="presentation"
    >
      <div
        className="image-viewer-overlay__meta"
        onMouseDown={(event) => {
          event.stopPropagation()
        }}
      >
        {viewer.posterSrc ? (
          <img
            alt=""
            aria-hidden="true"
            className="video-viewer-overlay__poster"
            src={viewer.posterSrc}
          />
        ) : null}
        <h3 className="image-viewer-overlay__title" title={viewer.title}>
          {viewer.title}
        </h3>
        <button className="secondary-button image-viewer-overlay__close" onClick={onClose} type="button">
          关闭
        </button>
      </div>
      <div
        className="image-viewer-overlay__frame video-viewer-overlay__frame"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose()
          }
        }}
      >
        <video
          autoPlay
          className="video-viewer-overlay__video"
          controls={false}
          poster={viewer.posterSrc}
          playsInline
          ref={videoRef}
          src={viewer.src}
        />
        <div
          className="video-viewer-overlay__controls"
          onMouseDown={(event) => {
            event.stopPropagation()
          }}
        >
          <button className="secondary-button video-viewer-overlay__toggle" onClick={togglePlayback} type="button">
            {isPlaying ? '暂停' : '播放'}
          </button>
          <span className="video-viewer-overlay__time">{formatDuration(currentTime)}</span>
          <input
            className="video-viewer-overlay__timeline"
            max={Math.max(duration, 0)}
            min={0}
            onChange={(event) => {
              const nextTime = Number(event.target.value)
              setCurrentTime(nextTime)

              if (videoRef.current) {
                videoRef.current.currentTime = nextTime
              }
            }}
            step={0.1}
            type="range"
            value={Math.min(currentTime, Math.max(duration, 0))}
          />
          <span className="video-viewer-overlay__time">{formatDuration(duration)}</span>
        </div>
      </div>
    </div>
  )
}

export function BoardViewerOverlay({
  viewer,
  onClose,
  onOpenBoard,
}: {
  viewer: BoardViewerState
  onClose: () => void
  onOpenBoard: (boardId: string) => void
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="image-viewer-overlay board-viewer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      role="presentation"
    >
      <div
        className="image-viewer-overlay__meta"
        onMouseDown={(event) => {
          event.stopPropagation()
        }}
      >
        <h3 className="image-viewer-overlay__title" title={viewer.title}>
          {viewer.title}
        </h3>
        <button className="secondary-button" onClick={() => onOpenBoard(viewer.boardId)} type="button">
          新窗口编辑
        </button>
        <button className="secondary-button image-viewer-overlay__close" onClick={onClose} type="button">
          关闭
        </button>
      </div>
      <div
        className="image-viewer-overlay__frame board-viewer-overlay__frame"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            onClose()
          }
        }}
      >
        <iframe
          className="board-viewer-overlay__frame-inner"
          src={viewer.src}
          title={`预览 ${viewer.title}`}
        />
      </div>
    </div>
  )
}
