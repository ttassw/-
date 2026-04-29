import { parseFlowDocumentInput, type StoredFlowDocument } from './flowStorage'

export const WHITEBOARD_BOARD_FILE_FORMAT = 'whiteboard-board-v1'
export const WHITEBOARD_BOARD_FILE_EXTENSION = '.board.json'

export type WhiteboardBoardFile = {
  format: typeof WHITEBOARD_BOARD_FILE_FORMAT
  document: StoredFlowDocument
}

function normalizeRelativePath(path: string) {
  return path
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\/$/, '')
}

export function joinRelativePath(...parts: Array<string | undefined>) {
  return normalizeRelativePath(parts.filter((part): part is string => !!part && part.trim().length > 0).join('/'))
}

export function getPathSegments(relativePath: string) {
  return normalizeRelativePath(relativePath)
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
}

function replaceControlCharacters(value: string) {
  let normalized = value
  for (let code = 0; code <= 31; code += 1) {
    normalized = normalized.replaceAll(String.fromCharCode(code), ' ')
  }
  return normalized
}

export function sanitizePathSegment(value: string) {
  const normalized = replaceControlCharacters(value)
    .trim()
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')

  return normalized.length > 0 ? normalized : 'untitled'
}

export function buildBoardFileName(document: Pick<StoredFlowDocument, 'id' | 'title'>) {
  const baseName = sanitizePathSegment(document.title || document.id)
  return `${baseName}-${document.id}${WHITEBOARD_BOARD_FILE_EXTENSION}`
}

export async function ensureDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  relativeDirectoryPath: string,
) {
  const segments = getPathSegments(relativeDirectoryPath)
  let currentHandle = rootHandle

  for (const segment of segments) {
    currentHandle = await currentHandle.getDirectoryHandle(segment, { create: true })
  }

  return currentHandle
}

async function getParentDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  relativeFilePath: string,
  create = false,
) {
  const segments = getPathSegments(relativeFilePath)
  const directorySegments = segments.slice(0, -1)

  if (directorySegments.length === 0) {
    return rootHandle
  }

  if (create) {
    return ensureDirectoryHandle(rootHandle, directorySegments.join('/'))
  }

  let currentHandle = rootHandle

  for (const segment of directorySegments) {
    currentHandle = await currentHandle.getDirectoryHandle(segment)
  }

  return currentHandle
}

export async function writeTextFile(
  rootHandle: FileSystemDirectoryHandle,
  relativeFilePath: string,
  content: string,
) {
  const normalizedPath = normalizeRelativePath(relativeFilePath)
  const segments = getPathSegments(normalizedPath)
  const fileName = segments[segments.length - 1]

  if (!fileName) {
    throw new Error('文件路径无效')
  }

  const directoryHandle = await getParentDirectoryHandle(rootHandle, normalizedPath, true)
  const fileHandle = await directoryHandle.getFileHandle(fileName, { create: true })
  const writable = await fileHandle.createWritable()
  await writable.write(content)
  await writable.close()
  return fileHandle
}

export async function readTextFile(rootHandle: FileSystemDirectoryHandle, relativeFilePath: string) {
  const normalizedPath = normalizeRelativePath(relativeFilePath)
  const segments = getPathSegments(normalizedPath)
  const fileName = segments[segments.length - 1]

  if (!fileName) {
    throw new Error('文件路径无效')
  }

  const directoryHandle = await getParentDirectoryHandle(rootHandle, normalizedPath, false)
  const fileHandle = await directoryHandle.getFileHandle(fileName)
  const file = await fileHandle.getFile()
  return file.text()
}

export async function deleteFileIfExists(rootHandle: FileSystemDirectoryHandle, relativeFilePath: string) {
  const normalizedPath = normalizeRelativePath(relativeFilePath)
  const segments = getPathSegments(normalizedPath)
  const fileName = segments[segments.length - 1]

  if (!fileName) {
    return
  }

  try {
    const directoryHandle = await getParentDirectoryHandle(rootHandle, normalizedPath, false)
    await directoryHandle.removeEntry(fileName)
  } catch {
    // Ignore missing files while syncing project structure.
  }
}

export async function writeBoardDocumentFile(
  rootHandle: FileSystemDirectoryHandle,
  relativeFilePath: string,
  document: StoredFlowDocument,
) {
  const boardFile: WhiteboardBoardFile = {
    format: WHITEBOARD_BOARD_FILE_FORMAT,
    document,
  }

  return writeTextFile(rootHandle, relativeFilePath, JSON.stringify(boardFile, null, 2))
}

export function parseBoardFileContent(
  relativePath: string,
  rawText: string,
) {
  const parsedJson = JSON.parse(rawText) as Partial<WhiteboardBoardFile> | Partial<StoredFlowDocument>

  const candidateDocument =
    parsedJson &&
    typeof parsedJson === 'object' &&
    'format' in parsedJson &&
    parsedJson.format === WHITEBOARD_BOARD_FILE_FORMAT &&
    'document' in parsedJson
      ? parsedJson.document
      : parsedJson

  const fileName = getPathSegments(relativePath).at(-1) ?? `flow-${crypto.randomUUID()}`
  const candidateDocumentId =
    candidateDocument &&
    typeof candidateDocument === 'object' &&
    'id' in candidateDocument &&
    typeof candidateDocument.id === 'string' &&
    candidateDocument.id.trim().length > 0
      ? candidateDocument.id.trim()
      : null
  const rawId = candidateDocumentId
    ? candidateDocumentId
    : fileName.replace(new RegExp(`${WHITEBOARD_BOARD_FILE_EXTENSION.replace('.', '\\.')}$`, 'i'), '')

  const document = parseFlowDocumentInput(rawId, candidateDocument ?? {})

  if (!document) {
    throw new Error(`白板文件无效：${relativePath}`)
  }

  return document
}

export async function readBoardDocumentFile(
  rootHandle: FileSystemDirectoryHandle,
  relativeFilePath: string,
) {
  const rawText = await readTextFile(rootHandle, relativeFilePath)
  return parseBoardFileContent(relativeFilePath, rawText)
}
