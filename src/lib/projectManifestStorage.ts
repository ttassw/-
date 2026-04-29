import type { StoredFlowFolder, StoredFlowSummary } from './flowStorage'

export const WHITEBOARD_PROJECT_MANIFEST_FILENAME = '.whiteboard-project.json'
export const WHITEBOARD_PROJECT_FORMAT = 'whiteboard-project-v1'
export const WHITEBOARD_BOARDS_DIRECTORY = 'boards'
export const WHITEBOARD_ASSETS_DIRECTORY = 'assets'
export const WHITEBOARD_IMAGE_ASSET_BUNDLE_FILENAME = 'image-assets.json'
export const WHITEBOARD_VIDEO_ASSET_BUNDLE_FILENAME = 'video-assets.json'

export type WhiteboardProjectManifestFolder = Pick<StoredFlowFolder, 'id' | 'name' | 'order'> & {
  path: string
}

export type WhiteboardProjectManifestBoard = Pick<
  StoredFlowSummary,
  'id' | 'title' | 'updatedAt' | 'pinned' | 'order' | 'folderId' | 'canvasColor'
> & {
  path: string
}

export type WhiteboardProjectManifest = {
  format: typeof WHITEBOARD_PROJECT_FORMAT
  id: string
  title: string
  createdAt: string
  updatedAt: string
  lastBoardId?: string
  lastBoardPath?: string
  folders: WhiteboardProjectManifestFolder[]
  boards: WhiteboardProjectManifestBoard[]
}

function normalizePath(path: string) {
  return path.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\.\//, '').replace(/\/$/, '')
}

function isManifestFolder(value: unknown): value is WhiteboardProjectManifestFolder {
  return !!value &&
    typeof value === 'object' &&
    typeof (value as WhiteboardProjectManifestFolder).id === 'string' &&
    typeof (value as WhiteboardProjectManifestFolder).name === 'string' &&
    typeof (value as WhiteboardProjectManifestFolder).path === 'string'
}

function isManifestBoard(value: unknown): value is WhiteboardProjectManifestBoard {
  return !!value &&
    typeof value === 'object' &&
    typeof (value as WhiteboardProjectManifestBoard).id === 'string' &&
    typeof (value as WhiteboardProjectManifestBoard).title === 'string' &&
    typeof (value as WhiteboardProjectManifestBoard).path === 'string'
}

export function createEmptyProjectManifest(options: {
  id: string
  title: string
  createdAt?: string
  updatedAt?: string
}): WhiteboardProjectManifest {
  const timestamp = options.updatedAt ?? options.createdAt ?? new Date().toISOString()

  return {
    format: WHITEBOARD_PROJECT_FORMAT,
    id: options.id.trim() || 'whiteboard-project',
    title: options.title.trim() || '白板项目',
    createdAt: options.createdAt ?? timestamp,
    updatedAt: timestamp,
    folders: [],
    boards: [],
  }
}

export function normalizeProjectManifest(
  manifestLike: unknown,
  fallback?: Partial<Pick<WhiteboardProjectManifest, 'id' | 'title' | 'createdAt' | 'updatedAt'>>,
): WhiteboardProjectManifest {
  const now = fallback?.updatedAt ?? new Date().toISOString()
  const manifest = (manifestLike && typeof manifestLike === 'object' ? manifestLike : {}) as Partial<WhiteboardProjectManifest>
  const folders = Array.isArray(manifest.folders) ? manifest.folders.filter(isManifestFolder) : []
  const boards = Array.isArray(manifest.boards) ? manifest.boards.filter(isManifestBoard) : []

  return {
    format: WHITEBOARD_PROJECT_FORMAT,
    id: typeof manifest.id === 'string' && manifest.id.trim().length > 0 ? manifest.id.trim() : (fallback?.id?.trim() || 'whiteboard-project'),
    title: typeof manifest.title === 'string' && manifest.title.trim().length > 0 ? manifest.title.trim() : (fallback?.title?.trim() || '白板项目'),
    createdAt: typeof manifest.createdAt === 'string' && manifest.createdAt.trim().length > 0
      ? manifest.createdAt
      : (fallback?.createdAt ?? now),
    updatedAt: typeof manifest.updatedAt === 'string' && manifest.updatedAt.trim().length > 0
      ? manifest.updatedAt
      : now,
    lastBoardId: typeof manifest.lastBoardId === 'string' && manifest.lastBoardId.trim().length > 0
      ? manifest.lastBoardId.trim()
      : undefined,
    lastBoardPath: typeof manifest.lastBoardPath === 'string' && manifest.lastBoardPath.trim().length > 0
      ? normalizePath(manifest.lastBoardPath)
      : undefined,
    folders: folders
      .map((folder, index) => ({
        id: folder.id.trim() || `folder-${index}`,
        name: folder.name.trim() || `新建文件夹 ${index + 1}`,
        order: Number.isFinite(folder.order) ? Number(folder.order) : index,
        path: normalizePath(folder.path),
      }))
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name, 'zh-Hans-CN')),
    boards: boards
      .map((board, index) => ({
        id: board.id.trim() || `flow-${index}`,
        title: board.title.trim() || `新建流程白板 ${index + 1}`,
        updatedAt: typeof board.updatedAt === 'string' && board.updatedAt.trim().length > 0 ? board.updatedAt : now,
        pinned: !!board.pinned,
        order: Number.isFinite(board.order) ? Number(board.order) : index,
        folderId: typeof board.folderId === 'string' && board.folderId.trim().length > 0 ? board.folderId.trim() : undefined,
        canvasColor: typeof board.canvasColor === 'string' ? board.canvasColor : undefined,
        path: normalizePath(board.path),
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
  }
}

export async function readProjectManifestFromHandle(handle: FileSystemFileHandle) {
  const file = await handle.getFile()
  const rawText = await file.text()
  return normalizeProjectManifest(JSON.parse(rawText))
}

export async function writeProjectManifestToHandle(
  handle: FileSystemFileHandle,
  manifest: WhiteboardProjectManifest,
) {
  const writable = await handle.createWritable()
  await writable.write(JSON.stringify(normalizeProjectManifest(manifest, manifest), null, 2))
  await writable.close()
}
