/**
 * grok build over ACP stable v1 (stdio).
 * Launch matches oh-my-cursor 2.2: `grok agent stdio`, no --model, no --always-approve.
 */
import { spawn } from 'node:child_process'
import { attachJsonRpc } from './jsonRpcStdio.js'

export const ACP_PROTOCOL_VERSION = 1
const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

export function pickGrokAuthMethod(methods) {
  const list = Array.isArray(methods) ? methods : []
  return (
    list.find((item) => item?.id === 'cached_token') ||
    list.find((item) => item?.id === 'xai.api_key') ||
    list.find((item) => /api_key|token/i.test(String(item?.id || ''))) ||
    list[0] ||
    null
  )
}

export function grokAcpArgv(command = 'grok') {
  const tokens = String(command || 'grok')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const cmd = tokens[0] || 'grok'
  const extra = tokens.slice(1)
  const already = extra[0] === 'agent' && extra[1] === 'stdio'
  const args = already ? extra : [...extra, 'agent', 'stdio']
  return { cmd, args }
}

function allowPermission(params) {
  const options = Array.isArray(params?.options) ? params.options : []
  const option =
    options.find((item) => item.kind === 'allow_always') ||
    options.find((item) => item.kind === 'allow_once')
  if (!option) return { outcome: { outcome: 'cancelled' } }
  return { outcome: { outcome: 'selected', optionId: option.optionId } }
}

function contentBlocks(text, images = []) {
  const blocks = []
  const body = String(text || '')
  if (body.trim()) blocks.push({ type: 'text', text: body })
  for (const image of images) {
    if (!image?.data || !IMAGE_MIME.has(String(image.mimeType || '').toLowerCase())) continue
    blocks.push({
      type: 'image',
      mimeType: image.mimeType,
      data: image.data,
    })
  }
  if (!blocks.length) blocks.push({ type: 'text', text: '' })
  return blocks
}

export async function openGrokAcp({
  command = 'grok',
  cwd,
  env,
  spawnImpl = spawn,
  onUpdate,
} = {}) {
  const launch = grokAcpArgv(command)
  let stderr = ''
  const child = spawnImpl(launch.cmd, launch.args, {
    cwd,
    env,
    shell: false,
    detached: process.platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stderr?.on('data', (chunk) => {
    stderr += chunk.toString('utf8')
    if (stderr.length > 8000) stderr = stderr.slice(-8000)
  })
  const rpc = attachJsonRpc(child)
  let sessionId = ''
  let busy = false
  let cancelRequested = false

  rpc.onRequest((message) => {
    if (message.method === 'session/request_permission') {
      rpc.respond(message.id, allowPermission(message.params))
      return
    }
    rpc.respondError(message.id, `oh-my-co-work 不提供 ${message.method}`)
  })
  rpc.onNotification((message) => {
    if (message.method !== 'session/update') return
    const update = message.params?.update
    if (update) onUpdate?.(update)
  })

  try {
    const init = await rpc.request('initialize', {
      protocolVersion: ACP_PROTOCOL_VERSION,
      clientInfo: { name: 'oh-my-co-work', title: 'oh-my-co-work', version: '6.14.1' },
      clientCapabilities: {},
    })
    if (Number(init?.protocolVersion) !== ACP_PROTOCOL_VERSION) {
      throw new Error(`不支持的 ACP 协议版本 ${init?.protocolVersion}`)
    }
    const methods = Array.isArray(init?.authMethods) ? init.authMethods : []
    const method = pickGrokAuthMethod(methods)
    if (method?.id) {
      await rpc.request('authenticate', { methodId: method.id })
    }
    const created = await rpc.request('session/new', { cwd })
    sessionId = String(created?.sessionId || '')
    if (!sessionId) throw new Error('grok 没有返回 ACP 会话')
  } catch (error) {
    try {
      child.kill('SIGTERM')
    } catch {
      /* already gone */
    }
    const detail = stderr.trim()
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(detail ? `${message}（${detail.slice(0, 400)}）` : message)
  }

  return {
    child,
    get sessionId() {
      return sessionId
    },
    get busy() {
      return busy
    },
    argv: [launch.cmd, ...launch.args],
    cancel() {
      if (!sessionId) return
      cancelRequested = true
      rpc.request('session/cancel', { sessionId }).catch(() => {})
    },
    kill() {
      try {
        child.kill('SIGTERM')
      } catch {
        /* already gone */
      }
    },
    async prompt({ text, images } = {}) {
      if (busy) {
        const error = new Error('熔炉正在回复')
        error.code = 'ACP_BUSY'
        throw error
      }
      busy = true
      cancelRequested = false
      try {
        const response = await rpc.request(
          'session/prompt',
          { sessionId, prompt: contentBlocks(text, images) },
          null,
        )
        return { stopReason: response?.stopReason || 'end_turn', cancelled: cancelRequested }
      } finally {
        busy = false
      }
    },
  }
}
