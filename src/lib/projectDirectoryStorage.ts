import {
  parseFlowProjectSnapshotInput,
  type StoredFlowDocument,
  type StoredFlowFolder,
  type StoredFlowProjectSnapshot,
  type StoredFlowSummary,
} from './flowStorage'
import {
  buildBoardFileName,
  deleteFileIfExists,
  ensureDirectoryHandle,
  getPathSegments,
  joinRelativePath,
  readBoardDocumentFile,
  sanitizePathSegment,
  writeBoardDocumentFile,
  writeTextFile,
} from './boardFileStorage'
import {
  WHITEBOARD_ASSETS_DIRECTORY,
  WHITEBOARD_BOARDS_DIRECTORY,
  WHITEBOARD_IMAGE_ASSET_BUNDLE_FILENAME,
  WHITEBOARD_PROJECT_MANIFEST_FILENAME,
  WHITEBOARD_VIDEO_ASSET_BUNDLE_FILENAME,
  createEmptyProjectManifest,
  normalizeProjectManifest,
  readProjectManifestFromHandle,
  type WhiteboardProjectManifest,
  type WhiteboardProjectManifestBoard,
  type WhiteboardProjectManifestFolder,
} from './projectManifestStorage'
import type { StoredImageAssetRecord } from './imageAssetStorage'
import type { PortableVideoAssetRecord } from './videoAssetStorage'

type DirectoryHandleWithEntries = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>
}

const LEGACY_PROJECT_FILE_EXTENSION = '.roleflow-project.json'
const LEGACY_PROJECT_FORMAT = 'role-flow-project-v1'

export type LoadedProjectDirectory = {
  manifest: WhiteboardProjectManifest
  snapshot: StoredFlowProjectSnapshot
  manifestHandle: FileSystemFileHandle
  imageAssets: StoredImageAssetRecord[]
  videoAssets: PortableVideoAssetRecord[]
  boardPathMap: Record<string, string>
}

type LegacyProjectFile = {
  format: typeof LEGACY_PROJECT_FORMAT
  project: StoredFlowProjectSnapshot
  assets?: StoredImageAssetRecord[]
  videoAssets?: PortableVideoAssetRecord[]
}

export type ParsedLegacyProject = {
  snapshot: StoredFlowProjectSnapshot
  imageAssets: StoredImageAssetRecord[]
  videoAssets: PortableVideoAssetRecord[]
}

function buildSummaryFromDocument(
  document: StoredFlowDocument,
  manifestBoard?: Partial<WhiteboardProjectManifestBoard>,
): StoredFlowSummary {
  return {
    id: document.id,
    title: document.title,
    updatedAt: document.updatedAt,
    pinned: !!manifestBoard?.pinned,
    order: typeof manifestBoard?.order === 'number' ? manifestBoard.order : 0,
    folderId: typeof manifestBoard?.folderId === 'string' && manifestBoard.folderId.trim().length > 0
      ? manifestBoard.folderId.trim()
      : undefined,
    canvasColor: document.canvasColor,
    nodeCount: document.nodes.length,
    edgeCount: document.edges.length,
    previewNodes: manifestBoard && 'previewNodes' in manifestBoard && Array.isArray((manifestBoard as { previewNodes?: unknown }).previewNodes)
      ? ((manifestBoard as { previewNodes?: StoredFlowSummary['previewNodes'] }).previewNodes ?? [])
      : [],
  }
}

async function readOptionalJsonFile<T>(rootHandle: FileSystemDirectoryHandle, relativePath: string) {
  try {
    const segments = getPathSegments(relativePath)
    const fileName = segments.at(-1)

    if (!fileName) {
      return null
    }

    let currentHandle = rootHandle
    for (const segment of segments.slice(0, -1)) {
      currentHandle = await currentHandle.getDirectoryHandle(segment)
    }

    const fileHandle = await currentHandle.getFileHandle(fileName)
    const file = await fileHandle.getFile()
    return JSON.parse(await file.text()) as T
  } catch {
    return null
  }
}

async function scanBoardDirectory(
  directoryHandle: FileSystemDirectoryHandle,
  relativeDirectoryPath: string,
  collector: Array<{ path: string; document: StoredFlowDocument }>,
) {
  for await (const [entryName, handle] of (directoryHandle as DirectoryHandleWithEntries).entries()) {
    const entryPath = joinRelativePath(relativeDirectoryPath, entryName)

    if (handle.kind === 'directory') {
      await scanBoardDirectory(handle as FileSystemDirectoryHandle, entryPath, collector)
      continue
    }

    if (!entryName.toLowerCase().endsWith('.board.json')) {
      continue
    }

    const fileHandle = handle as FileSystemFileHandle
    const file = await fileHandle.getFile()
    const document = await readBoardDocumentFile(directoryHandle, entryPath)
    const fallbackUpdatedAt = new Date(file.lastModified).toISOString()
    collector.push({
      path: entryPath,
      document: {
        ...document,
        updatedAt:
          typeof document.updatedAt === 'string' && document.updatedAt.trim().length > 0
            ? document.updatedAt
            : fallbackUpdatedAt,
      },
    })
  }
}

async function clearManagedProjectDirectory(rootHandle: FileSystemDirectoryHandle) {
  const removableEntries = [
    WHITEBOARD_PROJECT_MANIFEST_FILENAME,
    WHITEBOARD_BOARDS_DIRECTORY,
    WHITEBOARD_ASSETS_DIRECTORY,
  ]

  const directoryHandle = rootHandle as DirectoryHandleWithEntries

  for (const entryName of removableEntries) {
    try {
      await directoryHandle.removeEntry(entryName, { recursive: true })
    } catch {
      // Ignore missing entries when resetting a project directory.
    }
  }
}

function resolveFolderIdFromPath(
  manifest: WhiteboardProjectManifest,
  boardPath: string,
) {
  const boardDirectory = joinRelativePath(...getPathSegments(boardPath).slice(0, -1))
  if (!boardDirectory || boardDirectory === WHITEBOARD_BOARDS_DIRECTORY) {
    return undefined
  }

  const matchedFolder = manifest.folders.find((folder) => folder.path === boardDirectory)
  return matchedFolder?.id
}

function sortBoardsForRuntime(boards: Array<{ summary: StoredFlowSummary; document: StoredFlowDocument }>) {
  return [...boards].sort((left, right) => {
    if (left.summary.pinned !== right.summary.pinned) {
      return left.summary.pinned ? -1 : 1
    }

    if (left.summary.order !== right.summary.order) {
      return left.summary.order - right.summary.order
    }

    return left.summary.title.localeCompare(right.summary.title, 'zh-Hans-CN') || left.summary.id.localeCompare(right.summary.id)
  })
}

function ensureUniqueFolderPath(
  desiredPath: string,
  usedPaths: Set<string>,
) {
  let nextPath = desiredPath
  let suffix = 2

  while (usedPaths.has(nextPath)) {
    nextPath = `${desiredPath}-${suffix}`
    suffix += 1
  }

  usedPaths.add(nextPath)
  return nextPath
}

function ensureUniqueBoardPath(
  desiredPath: string,
  usedPaths: Set<string>,
) {
  let nextPath = desiredPath
  let suffix = 2

  while (usedPaths.has(nextPath)) {
    nextPath = desiredPath.replace(/\.board\.json$/i, `-${suffix}.board.json`)
    suffix += 1
  }

  usedPaths.add(nextPath)
  return nextPath
}

export function parseLegacyProjectFile(input: unknown): ParsedLegacyProject | null {
  if (!input || typeof input !== 'object') {
    return null
  }

  const parsedProject = input as Partial<LegacyProjectFile>

  if (parsedProject.format !== LEGACY_PROJECT_FORMAT) {
    return null
  }

  const snapshot = parseFlowProjectSnapshotInput(parsedProject.project)

  if (!snapshot) {
    return null
  }

  return {
    snapshot,
    imageAssets: Array.isArray(parsedProject.assets) ? parsedProject.assets : [],
    videoAssets: Array.isArray(parsedProject.videoAssets) ? parsedProject.videoAssets : [],
  }
}

async function findLegacyProjectFileInDirectory(directoryHandle: FileSystemDirectoryHandle) {
  const legacyFiles: string[] = []

  for await (const [entryName, handle] of (directoryHandle as DirectoryHandleWithEntries).entries()) {
    if (handle.kind !== 'file' || !entryName.toLowerCase().endsWith(LEGACY_PROJECT_FILE_EXTENSION)) {
      continue
    }

    legacyFiles.push(entryName)
  }

  legacyFiles.sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'))

  for (const fileName of legacyFiles) {
    try {
      const fileHandle = await directoryHandle.getFileHandle(fileName)
      const file = await fileHandle.getFile()
      const legacyProject = parseLegacyProjectFile(JSON.parse(await file.text()))

      if (legacyProject) {
        return {
          fileName,
          legacyProject,
        }
      }
    } catch {
      // Ignore invalid legacy files and continue scanning.
    }
  }

  return null
}

function buildFolderPath(name: string) {
  return joinRelativePath(WHITEBOARD_BOARDS_DIRECTORY, sanitizePathSegment(name))
}

function buildBoardPath(document: StoredFlowDocument, folderPath?: string) {
  return joinRelativePath(folderPath ?? WHITEBOARD_BOARDS_DIRECTORY, buildBoardFileName(document))
}

function buildSnapshotFromManifest(
  manifest: WhiteboardProjectManifest,
  boardEntries: Array<{ path: string; document: StoredFlowDocument }>,
): LoadedProjectDirectory {
  const boardEntriesById = new Map<string, { path: string; document: StoredFlowDocument }>(
    boardEntries.map((entry) => [entry.document.id, entry]),
  )
  const boardEntriesByPath = new Map<string, { path: string; document: StoredFlowDocument }>(
    boardEntries.map((entry) => [entry.path, entry]),
  )

  const runtimeBoards: Array<{ summary: StoredFlowSummary; document: StoredFlowDocument }> = []
  const boardPathMap: Record<string, string> = {}

  for (const manifestBoard of manifest.boards) {
    const matchedEntry = boardEntriesByPath.get(manifestBoard.path) ?? boardEntriesById.get(manifestBoard.id)

    if (!matchedEntry) {
      continue
    }

    boardPathMap[matchedEntry.document.id] = matchedEntry.path
    runtimeBoards.push({
      summary: buildSummaryFromDocument(matchedEntry.document, {
        ...manifestBoard,
        folderId: manifestBoard.folderId ?? resolveFolderIdFromPath(manifest, matchedEntry.path),
      }),
      document: matchedEntry.document,
    })

    boardEntriesById.delete(matchedEntry.document.id)
    boardEntriesByPath.delete(matchedEntry.path)
  }

  let nextOrder = runtimeBoards.length
  for (const entry of boardEntries) {
    if (boardPathMap[entry.document.id]) {
      continue
    }

    const folderId = resolveFolderIdFromPath(manifest, entry.path)
    boardPathMap[entry.document.id] = entry.path
    runtimeBoards.push({
      summary: buildSummaryFromDocument(entry.document, {
        id: entry.document.id,
        title: entry.document.title,
        updatedAt: entry.document.updatedAt,
        order: nextOrder,
        pinned: false,
        folderId,
        path: entry.path,
      }),
      document: entry.document,
    })
    nextOrder += 1
  }

  const sortedBoards = sortBoardsForRuntime(runtimeBoards)
  const snapshot: StoredFlowProjectSnapshot = {
    id: manifest.id,
    title: manifest.title,
    updatedAt: manifest.updatedAt,
    lastFlowId: manifest.lastBoardId ?? sortedBoards[0]?.document.id,
    folders: manifest.folders.map((folder, index) => ({
      id: folder.id,
      name: folder.name,
      order: typeof folder.order === 'number' ? folder.order : index,
    })),
    boards: sortedBoards,
  }

  return {
    manifest,
    snapshot,
    manifestHandle: null as unknown as FileSystemFileHandle,
    imageAssets: [],
    videoAssets: [],
    boardPathMap,
  }
}

export async function initializeProjectDirectory(options: {
  directoryHandle: FileSystemDirectoryHandle
  projectId: string
  projectTitle: string
  initialDocument: StoredFlowDocument
}) {
  await clearManagedProjectDirectory(options.directoryHandle)
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_BOARDS_DIRECTORY)
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_ASSETS_DIRECTORY)

  const timestamp = new Date().toISOString()
  const manifest = createEmptyProjectManifest({
    id: options.projectId,
    title: options.projectTitle,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  const initialBoardPath = buildBoardPath(options.initialDocument)

  manifest.lastBoardId = options.initialDocument.id
  manifest.lastBoardPath = initialBoardPath
  manifest.boards = [
    {
      id: options.initialDocument.id,
      title: options.initialDocument.title,
      updatedAt: options.initialDocument.updatedAt,
      pinned: false,
      order: 0,
      path: initialBoardPath,
      canvasColor: options.initialDocument.canvasColor,
    },
  ]

  await writeBoardDocumentFile(options.directoryHandle, initialBoardPath, options.initialDocument)
  const manifestHandle = await writeTextFile(
    options.directoryHandle,
    WHITEBOARD_PROJECT_MANIFEST_FILENAME,
    JSON.stringify(manifest, null, 2),
  )

  const loaded = buildSnapshotFromManifest(manifest, [{ path: initialBoardPath, document: options.initialDocument }])
  return {
    ...loaded,
    manifestHandle,
    imageAssets: [],
    videoAssets: [],
  }
}

export async function migrateLegacyProjectToDirectory(options: {
  directoryHandle: FileSystemDirectoryHandle
  legacyProject: ParsedLegacyProject
  legacyFileName?: string
}) {
  await clearManagedProjectDirectory(options.directoryHandle)
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_BOARDS_DIRECTORY)
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_ASSETS_DIRECTORY)

  await saveProjectToDirectory({
    directoryHandle: options.directoryHandle,
    projectId: options.legacyProject.snapshot.id,
    projectTitle: options.legacyProject.snapshot.title,
    lastBoardId: options.legacyProject.snapshot.lastFlowId,
    folders: options.legacyProject.snapshot.folders,
    boardSummaries: options.legacyProject.snapshot.boards.map((board) => board.summary),
    documents: options.legacyProject.snapshot.boards.map((board) => board.document),
    imageAssets: options.legacyProject.imageAssets,
    videoAssets: options.legacyProject.videoAssets,
  })

  if (options.legacyFileName) {
    await deleteFileIfExists(options.directoryHandle, options.legacyFileName)
  }

  return loadProjectFromDirectory(options.directoryHandle)
}

export async function loadProjectFromDirectory(directoryHandle: FileSystemDirectoryHandle): Promise<LoadedProjectDirectory> {
  try {
    const manifestHandle = await directoryHandle.getFileHandle(WHITEBOARD_PROJECT_MANIFEST_FILENAME)
    const manifest = await readProjectManifestFromHandle(manifestHandle)
    const boardsDirectoryHandle = await directoryHandle.getDirectoryHandle(WHITEBOARD_BOARDS_DIRECTORY)
    const boardEntries: Array<{ path: string; document: StoredFlowDocument }> = []
    await scanBoardDirectory(boardsDirectoryHandle, WHITEBOARD_BOARDS_DIRECTORY, boardEntries)

    const loaded = buildSnapshotFromManifest(manifest, boardEntries)
    const imageAssets = (await readOptionalJsonFile<StoredImageAssetRecord[]>(
      directoryHandle,
      joinRelativePath(WHITEBOARD_ASSETS_DIRECTORY, WHITEBOARD_IMAGE_ASSET_BUNDLE_FILENAME),
    )) ?? []
    const videoAssets = (await readOptionalJsonFile<PortableVideoAssetRecord[]>(
      directoryHandle,
      joinRelativePath(WHITEBOARD_ASSETS_DIRECTORY, WHITEBOARD_VIDEO_ASSET_BUNDLE_FILENAME),
    )) ?? []

    return {
      ...loaded,
      manifestHandle,
      imageAssets: Array.isArray(imageAssets) ? imageAssets : [],
      videoAssets: Array.isArray(videoAssets) ? videoAssets : [],
    }
  } catch (error) {
    const legacyEntry = await findLegacyProjectFileInDirectory(directoryHandle)

    if (legacyEntry) {
      return migrateLegacyProjectToDirectory({
        directoryHandle,
        legacyProject: legacyEntry.legacyProject,
        legacyFileName: legacyEntry.fileName,
      })
    }

    throw error
  }
}

export async function saveProjectToDirectory(options: {
  directoryHandle: FileSystemDirectoryHandle
  projectId: string
  projectTitle: string
  lastBoardId?: string
  folders: StoredFlowFolder[]
  boardSummaries: StoredFlowSummary[]
  documents: StoredFlowDocument[]
  imageAssets?: StoredImageAssetRecord[]
  videoAssets?: PortableVideoAssetRecord[]
}) {
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_BOARDS_DIRECTORY)
  await ensureDirectoryHandle(options.directoryHandle, WHITEBOARD_ASSETS_DIRECTORY)

  let previousManifest: WhiteboardProjectManifest | null = null
  try {
    const manifestHandle = await options.directoryHandle.getFileHandle(WHITEBOARD_PROJECT_MANIFEST_FILENAME)
    previousManifest = await readProjectManifestFromHandle(manifestHandle)
  } catch {
    previousManifest = null
  }

  const documentsById = new Map(options.documents.map((document) => [document.id, document]))
  const previousFoldersById = new Map(previousManifest?.folders.map((folder) => [folder.id, folder]) ?? [])
  const previousBoardsById = new Map(previousManifest?.boards.map((board) => [board.id, board]) ?? [])
  const usedFolderPaths = new Set<string>()

  const manifestFolders: WhiteboardProjectManifestFolder[] = options.folders.map((folder, index) => {
    const previousFolder = previousFoldersById.get(folder.id)
    const desiredPath = previousFolder && previousFolder.name === folder.name
      ? previousFolder.path
      : buildFolderPath(folder.name)
    const path = ensureUniqueFolderPath(desiredPath, usedFolderPaths)

    return {
      id: folder.id,
      name: folder.name,
      order: typeof folder.order === 'number' ? folder.order : index,
      path,
    }
  })
  const folderPathById = new Map(manifestFolders.map((folder) => [folder.id, folder.path]))
  const usedBoardPaths = new Set<string>()

  const manifestBoards: WhiteboardProjectManifestBoard[] = []
  const nextBoardPathsById = new Map<string, string>()

  for (const summary of options.boardSummaries) {
    const document = documentsById.get(summary.id)

    if (!document) {
      continue
    }

    const previousBoard = previousBoardsById.get(summary.id)
    const targetFolderPath = summary.folderId ? folderPathById.get(summary.folderId) : undefined
    const shouldKeepPreviousPath =
      previousBoard &&
      previousBoard.folderId === summary.folderId &&
      previousBoard.path &&
      previousBoard.path.startsWith(targetFolderPath ?? WHITEBOARD_BOARDS_DIRECTORY)

    const desiredBoardPath = shouldKeepPreviousPath
      ? previousBoard.path
      : buildBoardPath(document, targetFolderPath)
    const boardPath = ensureUniqueBoardPath(desiredBoardPath, usedBoardPaths)

    await writeBoardDocumentFile(options.directoryHandle, boardPath, document)
    manifestBoards.push({
      id: summary.id,
      title: document.title,
      updatedAt: document.updatedAt,
      pinned: summary.pinned,
      order: summary.order,
      folderId: summary.folderId,
      canvasColor: document.canvasColor,
      path: boardPath,
    })
    nextBoardPathsById.set(summary.id, boardPath)
  }

  for (const previousBoard of previousBoardsById.values()) {
    const nextPath = nextBoardPathsById.get(previousBoard.id)

    if (!nextPath || nextPath !== previousBoard.path) {
      await deleteFileIfExists(options.directoryHandle, previousBoard.path)
    }
  }

  const timestamp = new Date().toISOString()
  const manifest = normalizeProjectManifest(
    {
      id: options.projectId,
      title: options.projectTitle,
      createdAt: previousManifest?.createdAt ?? timestamp,
      updatedAt: timestamp,
      lastBoardId: options.lastBoardId,
      lastBoardPath: options.lastBoardId ? nextBoardPathsById.get(options.lastBoardId) : undefined,
      folders: manifestFolders,
      boards: manifestBoards,
    },
    {
      id: options.projectId,
      title: options.projectTitle,
      createdAt: previousManifest?.createdAt ?? timestamp,
      updatedAt: timestamp,
    },
  )

  const manifestHandle = await writeTextFile(
    options.directoryHandle,
    WHITEBOARD_PROJECT_MANIFEST_FILENAME,
    JSON.stringify(manifest, null, 2),
  )

  if (options.imageAssets) {
    await writeTextFile(
      options.directoryHandle,
      joinRelativePath(WHITEBOARD_ASSETS_DIRECTORY, WHITEBOARD_IMAGE_ASSET_BUNDLE_FILENAME),
      JSON.stringify(options.imageAssets, null, 2),
    )
  }

  if (options.videoAssets) {
    await writeTextFile(
      options.directoryHandle,
      joinRelativePath(WHITEBOARD_ASSETS_DIRECTORY, WHITEBOARD_VIDEO_ASSET_BUNDLE_FILENAME),
      JSON.stringify(options.videoAssets, null, 2),
    )
  }

  return {
    manifest,
    manifestHandle,
    boardPathMap: Object.fromEntries(nextBoardPathsById),
  }
}
