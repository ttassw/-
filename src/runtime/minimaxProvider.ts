import { generateMiniMaxImage, generateMiniMaxText, generateMiniMaxVideo } from '../lib/minimaxBridgeClient'
import type { AIProvider } from './types'

function inferAspectRatio(size?: string) {
  if (!size || !size.includes('x')) {
    return undefined
  }

  const [rawWidth, rawHeight] = size.split('x')
  const width = Number.parseInt(rawWidth, 10)
  const height = Number.parseInt(rawHeight, 10)

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined
  }

  const gcd = (left: number, right: number): number => (right === 0 ? left : gcd(right, left % right))
  const divisor = gcd(width, height)
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`
}

export function createMiniMaxAiProvider(): AIProvider {
  return {
    id: 'minimax',
    label: 'MiniMax',
    async generateText(input) {
      const result = await generateMiniMaxText({
        prompt: input.prompt,
        model: input.model,
      })

      return {
        text: result.text,
        metadata: {
          provider: 'minimax',
          model: result.model,
        },
      }
    },
    async generateImage(input) {
      const result = await generateMiniMaxImage({
        prompt: input.prompt,
        size: input.size,
        aspectRatio: inferAspectRatio(input.size),
      })

      return {
        asset: {
          id: result.asset.id ?? `minimax-image-${Date.now()}`,
          kind: 'image',
          url: result.asset.url,
          mimeType: result.asset.mimeType,
          metadata: result.asset.metadata,
        },
        metadata: {
          provider: 'minimax',
        },
      }
    },
    async generateVideo(input) {
      const result = await generateMiniMaxVideo({
        prompt: input.prompt,
        model: input.model,
      })

      return {
        asset: {
          id: result.asset.id ?? `minimax-video-${Date.now()}`,
          kind: 'video',
          url: result.asset.url,
          mimeType: result.asset.mimeType,
          metadata: result.asset.metadata,
        },
        metadata: {
          provider: 'minimax',
        },
      }
    },
  }
}
