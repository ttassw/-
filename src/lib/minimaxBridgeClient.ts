export type MiniMaxBridgeStatus = {
  connected: boolean
  authMethod?: string | null
  region?: string | null
  baseUrl?: string | null
  defaultTextModel?: string | null
  defaultVideoModel?: string | null
  imageModel?: string | null
  bridgeUrl?: string
  error?: string
}

export type MiniMaxGenerateTextPayload = {
  prompt: string
  system?: string
  model?: string
}

export type MiniMaxGenerateTextResult = {
  text: string
  model?: string
}

export type MiniMaxGenerateImagePayload = {
  prompt: string
  size?: string
  aspectRatio?: string
}

export type MiniMaxGenerateVideoPayload = {
  prompt: string
  model?: string
}

export type MiniMaxVoiceDesignPayload = {
  prompt: string
  previewText: string
}

export type MiniMaxVoiceClonePayload = {
  sourceAudioDataUrl: string
  sourceFileName: string
  previewText: string
  voiceId?: string
}

export type MiniMaxSpeechPayload = {
  text: string
  voiceId: string
  model?: string
}

export type MiniMaxGeneratedAsset = {
  id?: string
  kind: 'image' | 'video' | 'audio'
  url: string
  mimeType?: string
  metadata?: Record<string, unknown>
}

const bridgeBaseUrl = 'http://127.0.0.1:3211'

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
    throw new Error(data.error || 'MiniMax bridge request failed.')
  }

  return data
}

export function getMiniMaxBridgeBaseUrl() {
  return bridgeBaseUrl
}

export async function getMiniMaxStatus() {
  return bridgeRequest<MiniMaxBridgeStatus>('/status')
}

export async function generateMiniMaxText(payload: MiniMaxGenerateTextPayload) {
  return bridgeRequest<MiniMaxGenerateTextResult>('/text', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function generateMiniMaxImage(payload: MiniMaxGenerateImagePayload) {
  return bridgeRequest<{ asset: MiniMaxGeneratedAsset }>('/image', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function generateMiniMaxVideo(payload: MiniMaxGenerateVideoPayload) {
  return bridgeRequest<{ asset: MiniMaxGeneratedAsset }>('/video', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function designMiniMaxVoice(payload: MiniMaxVoiceDesignPayload) {
  return bridgeRequest<{ voiceId: string; audio: MiniMaxGeneratedAsset }>('/voice-design', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function cloneMiniMaxVoice(payload: MiniMaxVoiceClonePayload) {
  return bridgeRequest<{ voiceId: string; audio: MiniMaxGeneratedAsset | null }>('/voice-clone', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function synthesizeMiniMaxSpeech(payload: MiniMaxSpeechPayload) {
  return bridgeRequest<{ audio: MiniMaxGeneratedAsset }>('/speech', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
