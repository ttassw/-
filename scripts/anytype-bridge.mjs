import { createServer } from 'node:http'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const configPath = path.join(projectRoot, '.anytype-bridge.json')
const previewDir = path.join(projectRoot, '.anytype-bridge-previews')
const bridgePort = Number.parseInt(process.env.ANYTYPE_BRIDGE_PORT ?? '3210', 10)
const anytypeBaseUrl = process.env.ANYTYPE_BASE_URL ?? 'http://127.0.0.1:31009'
const defaultApiVersion = process.env.ANYTYPE_VERSION ?? '2025-11-08'
const appName = process.env.ANYTYPE_APP_NAME ?? 'flow_whiteboard'

function jsonResponse(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(payload))
}

async function ensurePreviewDir() {
  await fs.mkdir(previewDir, { recursive: true })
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

async function readConfig() {
  try {
    const rawConfig = await fs.readFile(configPath, 'utf8')
    const parsedConfig = JSON.parse(rawConfig)
    return {
      apiKey: parsedConfig.apiKey ?? null,
      anytypeVersion: parsedConfig.anytypeVersion ?? defaultApiVersion,
    }
  } catch {
    return {
      apiKey: null,
      anytypeVersion: defaultApiVersion,
    }
  }
}

async function writeConfig(config) {
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8')
}

async function anytypeFetch(config, pathname, init = {}) {
  const headers = new Headers(init.headers ?? {})
  headers.set('Anytype-Version', config.anytypeVersion ?? defaultApiVersion)

  if (config.apiKey) {
    headers.set('Authorization', `Bearer ${config.apiKey}`)
  }

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${anytypeBaseUrl}${pathname}`, {
    ...init,
    headers,
  })

  const text = await response.text()
  const data = text ? JSON.parse(text) : null

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      `Anytype request failed with status ${response.status}`
    throw new Error(message)
  }

  return {
    data,
    headers: response.headers,
  }
}

function buildMarkdown({ title, flowId, directUrl, embedUrl, previewUrl, documentJson }) {
  const updatedAt = new Date().toISOString()

  return [
    `# ${title}`,
    '',
    previewUrl ? `![Whiteboard Preview](${previewUrl})` : '',
    previewUrl ? '' : '',
    `- Continue editing: [Open whiteboard](${directUrl})`,
    `- Embed view: [Open embed view](${embedUrl})`,
    `- Flow ID: \`${flowId}\``,
    `- Last synced at: ${updatedAt}`,
    '',
    '## JSON Snapshot',
    '',
    '```json',
    documentJson,
    '```',
    '',
  ].join('\n')
}

async function handleStatus(response) {
  const config = await readConfig()

  jsonResponse(response, 200, {
    connected: Boolean(config.apiKey),
    anytypeVersion: config.anytypeVersion,
    baseUrl: anytypeBaseUrl,
    appName,
  })
}

async function handleAuthStart(response) {
  const config = await readConfig()
  const { data, headers } = await anytypeFetch(config, '/v1/auth/challenges', {
    method: 'POST',
    body: JSON.stringify({ app_name: appName }),
  })

  jsonResponse(response, 200, {
    challengeId: data?.challenge_id,
    anytypeVersion: headers.get('anytype-version') ?? config.anytypeVersion ?? defaultApiVersion,
  })
}

async function handleAuthComplete(request, response) {
  const body = await readJsonBody(request)
  const challengeId = body.challengeId ?? body.challenge_id
  const code = body.code

  if (!challengeId || !code) {
    jsonResponse(response, 400, { error: 'challengeId and code are required.' })
    return
  }

  const currentConfig = await readConfig()
  const { data, headers } = await anytypeFetch(currentConfig, '/v1/auth/api_keys', {
    method: 'POST',
    body: JSON.stringify({
      challenge_id: challengeId,
      code,
    }),
  })

  const nextConfig = {
    apiKey: data?.api_key ?? null,
    anytypeVersion: headers.get('anytype-version') ?? currentConfig.anytypeVersion ?? defaultApiVersion,
  }

  await writeConfig(nextConfig)

  jsonResponse(response, 200, {
    connected: Boolean(nextConfig.apiKey),
    anytypeVersion: nextConfig.anytypeVersion,
  })
}

async function handleSpaces(response) {
  const config = await readConfig()

  if (!config.apiKey) {
    jsonResponse(response, 401, { error: 'Anytype is not connected yet.' })
    return
  }

  const { data } = await anytypeFetch(config, '/v1/spaces?limit=100')

  jsonResponse(response, 200, {
    spaces: Array.isArray(data?.data)
      ? data.data.map((space) => ({
          id: space.id,
          name: space.name,
        }))
      : [],
  })
}

async function handleSync(request, response) {
  const config = await readConfig()

  if (!config.apiKey) {
    jsonResponse(response, 401, { error: 'Anytype is not connected yet.' })
    return
  }

  const body = await readJsonBody(request)
  const {
    flowId,
    title,
    directUrl,
    embedUrl,
    previewImageDataUrl,
    spaceId,
    objectId,
    document,
  } = body

  if (!flowId || !title || !spaceId || !document || !directUrl || !embedUrl) {
    jsonResponse(response, 400, {
      error: 'flowId, title, spaceId, directUrl, embedUrl and document are required.',
    })
    return
  }

  const documentJson = JSON.stringify(document, null, 2)
  let previewUrl = null

  if (typeof previewImageDataUrl === 'string' && previewImageDataUrl.startsWith('data:image/png;base64,')) {
    await ensurePreviewDir()
    const base64 = previewImageDataUrl.replace('data:image/png;base64,', '')
    const previewPath = path.join(previewDir, `${flowId}.png`)
    await fs.writeFile(previewPath, Buffer.from(base64, 'base64'))
    previewUrl = `http://127.0.0.1:${bridgePort}/previews/${encodeURIComponent(flowId)}.png?ts=${Date.now()}`
  }

  const markdown = buildMarkdown({
    title,
    flowId,
    directUrl,
    embedUrl,
    previewUrl,
    documentJson,
  })

  const requestBody = objectId
    ? {
        name: title,
        markdown,
        type_key: 'page',
      }
    : {
        name: title,
        body: markdown,
        type_key: 'page',
      }

  const endpoint = objectId
    ? `/v1/spaces/${encodeURIComponent(spaceId)}/objects/${encodeURIComponent(objectId)}`
    : `/v1/spaces/${encodeURIComponent(spaceId)}/objects`

  const method = objectId ? 'PATCH' : 'POST'
  const { data } = await anytypeFetch(config, endpoint, {
    method,
    body: JSON.stringify(requestBody),
  })

  const syncedObject = data?.object

  jsonResponse(response, 200, {
    objectId: syncedObject?.id,
    spaceId,
    title: syncedObject?.name ?? title,
    syncedAt: new Date().toISOString(),
  })
}

const server = createServer(async (request, response) => {
  try {
    if (!request.url) {
      jsonResponse(response, 404, { error: 'Not found.' })
      return
    }

    const url = new URL(request.url, `http://127.0.0.1:${bridgePort}`)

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

    if (request.method === 'GET' && url.pathname.startsWith('/previews/')) {
      const previewName = decodeURIComponent(url.pathname.replace('/previews/', ''))
      const previewPath = path.join(previewDir, previewName)
      const previewBuffer = await fs.readFile(previewPath)
      fileResponse(response, 200, 'image/png', previewBuffer)
      return
    }

    if (request.method === 'POST' && url.pathname === '/auth/start') {
      await handleAuthStart(response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/auth/complete') {
      await handleAuthComplete(request, response)
      return
    }

    if (request.method === 'GET' && url.pathname === '/spaces') {
      await handleSpaces(response)
      return
    }

    if (request.method === 'POST' && url.pathname === '/sync') {
      await handleSync(request, response)
      return
    }

    jsonResponse(response, 404, { error: 'Not found.' })
  } catch (error) {
    jsonResponse(response, 500, {
      error: error instanceof Error ? error.message : 'Unknown bridge error.',
    })
  }
})

server.listen(bridgePort, '127.0.0.1', () => {
  console.log(`Anytype bridge listening on http://127.0.0.1:${bridgePort}`)
})
