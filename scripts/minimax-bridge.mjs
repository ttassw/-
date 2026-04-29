import { createServer } from 'node:http'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import os from 'node:os'
import { randomUUID } from 'node:crypto'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const minimaxCliEntry = path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'node_modules', 'mmx-cli', 'dist', 'mmx.mjs')
const bridgePort = Number.parseInt(process.env.MINIMAX_BRIDGE_PORT ?? '3211', 10)
const bridgeHost = process.env.MINIMAX_BRIDGE_HOST ?? '127.0.0.1'
const generatedAssetsDir = path.join(projectRoot, '.minimax-bridge-assets')
const defaultTextModel = process.env.MINIMAX_TEXT_MODEL ?? 'MiniMax-M2.7'
const defaultVideoModel = process.env.MINIMAX_VIDEO_MODEL ?? 'MiniMax-Hailuo-2.3'
const defaultSpeechModel = process.env.MINIMAX_SPEECH_MODEL ?? 'speech-2.8-hd'
const mmxConfigPath = path.join(os.homedir(), '.mmx', 'config.json')

function jsonResponse(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

function fileResponse(response, statusCode, contentType, buffer) {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  })
  response.end(buffer)
}

async function readJsonBody(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  const rawBody = Buffer.concat(chunks).toString('utf8').trim()
  return rawBody ? JSON.parse(rawBody) : {}
}

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'asset'
}

function inferAspectRatio(size) {
  if (typeof size !== 'string' || !size.includes('x')) {
    return null
  }

  const [rawWidth, rawHeight] = size.split('x')
  const width = Number.parseInt(rawWidth, 10)
  const height = Number.parseInt(rawHeight, 10)

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }

  const gcd = (left, right) => (right === 0 ? left : gcd(right, left % right))
  const divisor = gcd(width, height)
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`
}

function guessContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase()

  switch (extension) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.mp4':
      return 'video/mp4'
    case '.mov':
      return 'video/quicktime'
    case '.webm':
      return 'video/webm'
    default:
      return 'application/octet-stream'
  }
}

async function ensureDir(directoryPath) {
  await fs.mkdir(directoryPath, { recursive: true })
}

async function readMiniMaxConfig() {
  let persisted = {}

  try {
    persisted = JSON.parse(await fs.readFile(mmxConfigPath, 'utf8'))
  } catch {
    persisted = {}
  }

  const region = process.env.MINIMAX_REGION ?? persisted.region ?? 'global'
  const baseUrl =
    process.env.MINIMAX_BASE_URL ??
    persisted.base_url ??
    (region === 'cn' ? 'https://api.minimaxi.com' : 'https://api.minimax.io')
  const apiKey = process.env.MINIMAX_API_KEY ?? persisted.api_key ?? null

  return {
    apiKey,
    region,
    baseUrl,
  }
}

function buildAssetUrl(relativePath) {
  return `http://${bridgeHost}:${bridgePort}/files/${relativePath.split(path.sep).join('/')}`
}

async function miniMaxJsonRequest(endpointPath, body) {
  const config = await readMiniMaxConfig()

  if (!config.apiKey) {
    throw new Error('MiniMax API key is not configured.')
  }

  const response = await fetch(`${config.baseUrl}${endpointPath}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const data = await response.json()

  if (!response.ok || (data?.base_resp?.status_code && data.base_resp.status_code !== 0)) {
    throw new Error(
      data?.base_resp?.status_msg ||
      data?.message ||
      `MiniMax request failed with status ${response.status}`,
    )
  }

  return data
}

async function miniMaxUploadVoiceCloneFile({ fileBuffer, filename, mimeType }) {
  const config = await readMiniMaxConfig()

  if (!config.apiKey) {
    throw new Error('MiniMax API key is not configured.')
  }

  const form = new FormData()
  form.set('purpose', 'voice_clone')
  form.set('file', new Blob([fileBuffer], { type: mimeType }), filename)

  const response = await fetch(`${config.baseUrl}/v1/files/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: form,
  })

  const data = await response.json()

  if (!response.ok || (data?.base_resp?.status_code && data.base_resp.status_code !== 0)) {
    throw new Error(
      data?.base_resp?.status_msg ||
      data?.message ||
      `MiniMax upload failed with status ${response.status}`,
    )
  }

  return data
}

async function saveHexAudioAsset({ hexAudio, prefix }) {
  const outputDir = path.join(generatedAssetsDir, 'audio')
  await ensureDir(outputDir)
  const fileName = `${prefix}-${Date.now()}.mp3`
  const absolutePath = path.join(outputDir, fileName)
  await fs.writeFile(absolutePath, Buffer.from(hexAudio, 'hex'))
  return {
    absolutePath,
    relativePath: path.relative(generatedAssetsDir, absolutePath),
  }
}

async function saveRemoteAudioAsset({ remoteUrl, prefix }) {
  const outputDir = path.join(generatedAssetsDir, 'audio')
  await ensureDir(outputDir)
  const response = await fetch(remoteUrl)

  if (!response.ok) {
    throw new Error(`Unable to download audio preview: HTTP ${response.status}`)
  }

  const contentType = response.headers.get('content-type') ?? 'audio/mpeg'
  const extension = contentType.includes('wav') ? 'wav' : contentType.includes('m4a') ? 'm4a' : 'mp3'
  const absolutePath = path.join(outputDir, `${prefix}-${Date.now()}.${extension}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  await fs.writeFile(absolutePath, buffer)
  return {
    absolutePath,
    relativePath: path.relative(generatedAssetsDir, absolutePath),
    mimeType: contentType,
  }
}

function decodeBase64DataUrl(dataUrl) {
  const match = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl)

  if (!match) {
    throw new Error('Invalid base64 data URL.')
  }

  return {
    mimeType: match[1],
    buffer: Buffer.from(match[2], 'base64'),
  }
}

function createVoiceId(prefix) {
  const compactId = randomUUID().replace(/-/g, '').slice(0, 12)
  return `${prefix}-${compactId}`
}

function runMmx(args, options = {}) {
  const timeoutMs = options.timeoutMs ?? 5 * 60 * 1000

  return new Promise((resolve, reject) => {
    const psEscape = (value) => `'${String(value).replace(/'/g, "''")}'`
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "[Console]::InputEncoding = [System.Text.Encoding]::UTF8",
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
      `$node = ${psEscape(process.execPath)}`,
      `$cli = ${psEscape(minimaxCliEntry)}`,
      `$argsList = @(${args.map((value) => psEscape(value)).join(', ')})`,
      '& $node $cli @argsList',
    ].join('\n')
    const encodedScript = Buffer.from(script, 'utf16le').toString('base64')
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedScript], {
      cwd: projectRoot,
      windowsHide: true,
      env: {
        ...process.env,
        FORCE_COLOR: '0',
      },
    })

    const stdout = []
    const stderr = []
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeoutMs)

    child.stdout.on('data', (chunk) => {
      stdout.push(chunk)
    })

    child.stderr.on('data', (chunk) => {
      stderr.push(chunk)
    })

    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('close', (code) => {
      clearTimeout(timer)

      const stdoutText = Buffer.concat(stdout).toString('utf8').trim()
      const stderrText = Buffer.concat(stderr).toString('utf8').trim()

      if (timedOut) {
        reject(new Error(`MiniMax bridge timed out while running: ${args.join(' ')}`))
        return
      }

      if (code !== 0) {
        reject(new Error(stderrText || stdoutText || `mmx exited with status ${code}`))
        return
      }

      resolve({
        stdout: stdoutText,
        stderr: stderrText,
      })
    })
  })
}

async function getStatusPayload() {
  try {
    const [authResult, configResult] = await Promise.all([
      runMmx(['auth', 'status', '--output', 'json', '--quiet', '--no-color', '--non-interactive'], {
        timeoutMs: 30 * 1000,
      }),
      runMmx(['config', 'show', '--output', 'json', '--quiet', '--no-color', '--non-interactive'], {
        timeoutMs: 30 * 1000,
      }),
    ])

    const auth = JSON.parse(authResult.stdout || '{}')
    const config = JSON.parse(configResult.stdout || '{}')

    return {
      connected: Boolean(auth?.key),
      authMethod: auth?.method ?? null,
      region: config?.region ?? null,
      baseUrl: config?.base_url ?? null,
      defaultTextModel,
      defaultVideoModel,
      defaultSpeechModel,
      imageModel: 'image-01',
      bridgeUrl: `http://${bridgeHost}:${bridgePort}`,
    }
  } catch (error) {
    return {
      connected: false,
      defaultTextModel,
      defaultVideoModel,
      defaultSpeechModel,
      imageModel: 'image-01',
      bridgeUrl: `http://${bridgeHost}:${bridgePort}`,
      error: error instanceof Error ? error.message : 'MiniMax bridge unavailable.',
    }
  }
}

async function handleStatus(response) {
  jsonResponse(response, 200, await getStatusPayload())
}

async function handleText(request, response) {
  const body = await readJsonBody(request)
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  const system = typeof body.system === 'string' ? body.system.trim() : ''
  const model = typeof body.model === 'string' ? body.model.trim() : ''

  if (!prompt) {
    jsonResponse(response, 400, { error: 'prompt is required.' })
    return
  }

  const args = ['text', 'chat', '--message', prompt, '--quiet', '--no-color', '--non-interactive']

  if (system) {
    args.push('--system', system)
  }

  if (model) {
    args.push('--model', model)
  }

  const result = await runMmx(args, { timeoutMs: 2 * 60 * 1000 })

  jsonResponse(response, 200, {
    text: result.stdout,
    model: model || defaultTextModel,
  })
}

async function handleVoices(request, response) {
  const body = await readJsonBody(request)
  const voiceType = typeof body.voiceType === 'string' && body.voiceType.trim() ? body.voiceType.trim() : 'all'
  const data = await miniMaxJsonRequest('/v1/get_voice', {
    voice_type: voiceType,
  })

  jsonResponse(response, 200, data)
}

async function handleImage(request, response) {
  const body = await readJsonBody(request)
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  const requestedAspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio.trim() : ''
  const aspectRatio = requestedAspectRatio || inferAspectRatio(body.size) || '1:1'

  if (!prompt) {
    jsonResponse(response, 400, { error: 'prompt is required.' })
    return
  }

  const stamp = `${Date.now()}-${slugify(prompt)}`
  const outputDir = path.join(generatedAssetsDir, 'images', stamp)
  await ensureDir(outputDir)

  const args = [
    'image',
    'generate',
    '--prompt',
    prompt,
    '--n',
    '1',
    '--out-dir',
    outputDir,
    '--aspect-ratio',
    aspectRatio,
    '--quiet',
    '--no-color',
    '--non-interactive',
  ]

  const result = await runMmx(args, { timeoutMs: 10 * 60 * 1000 })
  const assetPath = result.stdout.split(/\r?\n/).map((entry) => entry.trim()).find(Boolean)

  if (!assetPath) {
    throw new Error('MiniMax image generation completed but did not return a file path.')
  }

  const resolvedPath = path.resolve(outputDir, path.basename(assetPath))
  const relativePath = path.relative(generatedAssetsDir, resolvedPath)

  jsonResponse(response, 200, {
    asset: {
      id: `minimax-image-${stamp}`,
      kind: 'image',
      mimeType: guessContentType(resolvedPath),
      url: buildAssetUrl(relativePath),
      metadata: {
        prompt,
        aspectRatio,
        provider: 'minimax',
        localPath: resolvedPath,
      },
    },
  })
}

async function handleVideo(request, response) {
  const body = await readJsonBody(request)
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : defaultVideoModel

  if (!prompt) {
    jsonResponse(response, 400, { error: 'prompt is required.' })
    return
  }

  const outputDir = path.join(generatedAssetsDir, 'videos')
  await ensureDir(outputDir)
  const stamp = `${Date.now()}-${slugify(prompt)}`
  const outputPath = path.join(outputDir, `${stamp}.mp4`)

  const args = [
    'video',
    'generate',
    '--prompt',
    prompt,
    '--model',
    model,
    '--download',
    outputPath,
    '--quiet',
    '--no-color',
    '--non-interactive',
  ]

  const result = await runMmx(args, { timeoutMs: 30 * 60 * 1000 })
  const assetPath = result.stdout.split(/\r?\n/).map((entry) => entry.trim()).find(Boolean) || outputPath
  const resolvedPath = path.resolve(assetPath)
  const relativePath = path.relative(generatedAssetsDir, resolvedPath)

  jsonResponse(response, 200, {
    asset: {
      id: `minimax-video-${stamp}`,
      kind: 'video',
      mimeType: guessContentType(resolvedPath),
      url: buildAssetUrl(relativePath),
      metadata: {
        prompt,
        model,
        provider: 'minimax',
        localPath: resolvedPath,
      },
    },
  })
}

async function handleVoiceDesign(request, response) {
  const body = await readJsonBody(request)
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  const previewText = typeof body.previewText === 'string' ? body.previewText.trim() : ''

  if (!prompt || !previewText) {
    jsonResponse(response, 400, { error: 'prompt and previewText are required.' })
    return
  }

  const data = await miniMaxJsonRequest('/v1/voice_design', {
    prompt,
    preview_text: previewText,
  })

  const savedAudio = await saveHexAudioAsset({
    hexAudio: data.trial_audio,
    prefix: 'voice-design',
  })

  jsonResponse(response, 200, {
    voiceId: data.voice_id,
    audio: {
      kind: 'audio',
      url: buildAssetUrl(savedAudio.relativePath),
      mimeType: 'audio/mpeg',
      metadata: {
        prompt,
        previewText,
        localPath: savedAudio.absolutePath,
      },
    },
  })
}

async function handleVoiceClone(request, response) {
  const body = await readJsonBody(request)
  const sourceAudioDataUrl = typeof body.sourceAudioDataUrl === 'string' ? body.sourceAudioDataUrl.trim() : ''
  const previewText = typeof body.previewText === 'string' ? body.previewText.trim() : ''
  const voiceId = typeof body.voiceId === 'string' && body.voiceId.trim() ? body.voiceId.trim() : createVoiceId('voiceclone')
  const sourceFileName = typeof body.sourceFileName === 'string' && body.sourceFileName.trim() ? body.sourceFileName.trim() : `${voiceId}.wav`

  if (!sourceAudioDataUrl || !previewText) {
    jsonResponse(response, 400, { error: 'sourceAudioDataUrl and previewText are required.' })
    return
  }

  const decodedAudio = decodeBase64DataUrl(sourceAudioDataUrl)
  const upload = await miniMaxUploadVoiceCloneFile({
    fileBuffer: decodedAudio.buffer,
    filename: sourceFileName,
    mimeType: decodedAudio.mimeType,
  })

  const clone = await miniMaxJsonRequest('/v1/voice_clone', {
    file_id: upload.file.file_id,
    voice_id: voiceId,
    text: previewText,
    model: defaultSpeechModel,
  })

  const savedAudio = clone.demo_audio
    ? await saveRemoteAudioAsset({
        remoteUrl: clone.demo_audio,
        prefix: 'voice-clone',
      })
    : null

  jsonResponse(response, 200, {
    voiceId,
    audio: savedAudio
      ? {
          kind: 'audio',
          url: buildAssetUrl(savedAudio.relativePath),
          mimeType: savedAudio.mimeType,
          metadata: {
            previewText,
            localPath: savedAudio.absolutePath,
          },
        }
      : null,
  })
}

async function handleSpeechSynthesize(request, response) {
  const body = await readJsonBody(request)
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : ''
  const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : defaultSpeechModel

  if (!text || !voiceId) {
    jsonResponse(response, 400, { error: 'text and voiceId are required.' })
    return
  }

  const data = await miniMaxJsonRequest('/v1/t2a_v2', {
    model,
    text,
    voice_setting: {
      voice_id: voiceId,
    },
    audio_setting: {
      format: 'mp3',
      sample_rate: 32000,
      bitrate: 128000,
      channel: 1,
    },
    output_format: 'hex',
  })

  const savedAudio = await saveHexAudioAsset({
    hexAudio: data.data.audio,
    prefix: 'speech',
  })

  jsonResponse(response, 200, {
    audio: {
      kind: 'audio',
      url: buildAssetUrl(savedAudio.relativePath),
      mimeType: 'audio/mpeg',
      metadata: {
        voiceId,
        text,
        model,
        localPath: savedAudio.absolutePath,
      },
    },
  })
}

async function handleFile(response, pathname) {
  const relativePath = decodeURIComponent(pathname.replace('/files/', ''))
  const resolvedPath = path.resolve(generatedAssetsDir, relativePath)

  if (!resolvedPath.startsWith(generatedAssetsDir)) {
    jsonResponse(response, 403, { error: 'Forbidden.' })
    return
  }

  const buffer = await fs.readFile(resolvedPath)
  fileResponse(response, 200, guessContentType(resolvedPath), buffer)
}

const server = createServer(async (request, response) => {
  try {
    if (!request.url) {
      jsonResponse(response, 404, { error: 'Not found.' })
      return
    }

    const url = new URL(request.url, `http://${bridgeHost}:${bridgePort}`)

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      })
      response.end()
      return
    }

    if (request.method === 'GET' && url.pathname === '/status') {
      await handleStatus(response)
      return
    }

    if (request.method === 'GET' && url.pathname.startsWith('/files/')) {
      await handleFile(response, url.pathname)
      return
    }

    if (request.method === 'POST' && url.pathname === '/text') {
      await handleText(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/voices') {
      await handleVoices(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/image') {
      await handleImage(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/video') {
      await handleVideo(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/voice-design') {
      await handleVoiceDesign(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/voice-clone') {
      await handleVoiceClone(request, response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/speech') {
      await handleSpeechSynthesize(request, response)
      return
    }

    jsonResponse(response, 404, { error: 'Not found.' })
  } catch (error) {
    jsonResponse(response, 500, {
      error: error instanceof Error ? error.message : 'Unknown MiniMax bridge error.',
    })
  }
})

server.listen(bridgePort, bridgeHost, () => {
  console.log(`MiniMax bridge listening on http://${bridgeHost}:${bridgePort}`)
})
