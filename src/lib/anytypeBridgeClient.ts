import type { StoredFlowDocument } from './flowStorage'

export type AnytypeBridgeStatus = {
  connected: boolean
  anytypeVersion?: string
  baseUrl?: string
  appName?: string
}

export type AnytypeSpace = {
  id: string
  name: string
}

export type AnytypeSyncPayload = {
  flowId: string
  title: string
  directUrl: string
  embedUrl: string
  previewImageDataUrl?: string
  spaceId: string
  objectId?: string
  document: StoredFlowDocument
}

export type AnytypeSyncResult = {
  objectId: string
  spaceId: string
  title: string
  syncedAt: string
}

const bridgeBaseUrl = 'http://127.0.0.1:3210'

async function bridgeRequest<T>(pathname: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${bridgeBaseUrl}${pathname}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  const data = (await response.json()) as T & { error?: string }

  if (!response.ok) {
    throw new Error(data.error || 'Anytype bridge request failed.')
  }

  return data
}

export function getAnytypeBridgeBaseUrl() {
  return bridgeBaseUrl
}

export async function getAnytypeStatus() {
  return bridgeRequest<AnytypeBridgeStatus>('/status')
}

export async function startAnytypeAuth() {
  return bridgeRequest<{ challengeId: string; anytypeVersion?: string }>('/auth/start', {
    method: 'POST',
  })
}

export async function completeAnytypeAuth(challengeId: string, code: string) {
  return bridgeRequest<AnytypeBridgeStatus>('/auth/complete', {
    method: 'POST',
    body: JSON.stringify({ challengeId, code }),
  })
}

export async function listAnytypeSpaces() {
  const response = await bridgeRequest<{ spaces: AnytypeSpace[] }>('/spaces')
  return response.spaces
}

export async function syncFlowToAnytype(payload: AnytypeSyncPayload) {
  return bridgeRequest<AnytypeSyncResult>('/sync', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
