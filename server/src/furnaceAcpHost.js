/**
 * One grok ACP process per workflow session.
 * Registered as a terminal row so the existing furnace shell can show it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { uid } from '@acw/shared'
import { DATA_ROOT } from './db.js'
import { getAppSettings } from './appSettings.js'
import { emitSession } from './bus.js'
import { prepareFurnaceGrokLaunch } from './furnaceSituation.js'
import { openGrokAcp } from './acp/grokAcp.js'
import { registerProcess, unregisterProcess } from './processRegistry.js'
import { adoptAcpTerminal, getTerminal } from './terminal/terminalService.js'
import { emitTerminal } from './terminal/terminalOutput.js'
import { publicTerminal } from './terminal/publicTerminal.js'
import { safeSessionFolder } from './uploads.js'

const hosts = new Map()
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i
const IMAGE_MAX = Math.floor(1.5 * 1024 * 1024)

function emitAcp(sessionId, payload) {
  emitSession(sessionId, { type: 'furnace.acp', payload })
}

function describeUpdate(update) {
  const kind = update?.sessionUpdate
  if (kind === 'agent_message_chunk' && update.content?.type === 'text' && update.content.text) {
    return { kind: 'delta', text: update.content.text }
  }
  if (kind === 'tool_call') {
    return { kind: 'tool', name: update.title || update.toolName || '工具' }
  }
  if (kind === 'notice' && update.title) {
    return { kind: 'delta', text: `${update.title}${update.description ? `\n${update.description}` : ''}` }
  }
  return null
}

function readInboxImage(sessionId, file) {
  const mime = String(file?.mime || '').toLowerCase()
  const name = String(file?.name || '')
  if (!mime.startsWith('image/') && !IMAGE_EXT.test(name)) return null
  const root = path.join(DATA_ROOT, 'furnace', 'inbox', safeSessionFolder(sessionId))
  const base = path.basename(String(file?.relPath || file?.storedName || name))
  if (!base) return null
  const full = path.join(root, base)
  if (!full.startsWith(root)) return null
  let stat
  try {
    stat = fs.statSync(full)
  } catch {
    return null
  }
  if (!stat.isFile() || stat.size > IMAGE_MAX) return null
  return {
    mimeType: mime.startsWith('image/') ? mime : 'image/png',
    data: fs.readFileSync(full).toString('base64'),
  }
}

export function furnaceAcpForSession(sessionId) {
  return hosts.get(sessionId) || null
}

export async function startFurnaceAcp({
  sessionId,
  memberId,
  nodeInstanceId,
  cwd,
  env,
  label = 'Grok',
  spawnImpl,
} = {}) {
  const prepared = prepareFurnaceGrokLaunch({ sessionId })
  const workDir = cwd || prepared.cwd
  const command = String(getAppSettings().grok?.command || 'grok').trim() || 'grok'
  const previous = hosts.get(sessionId)
  if (previous) {
    previous.handle.kill()
    hosts.delete(sessionId)
  }
  let handle
  try {
    handle = await openGrokAcp({
      command,
      cwd: workDir,
      env,
      spawnImpl,
      onUpdate: (update) => {
        const described = describeUpdate(update)
        if (described) emitAcp(sessionId, described)
      },
    })
  } catch (error) {
    return {
      ok: false,
      summary: error instanceof Error ? error.message : String(error),
      terminalId: null,
      furnaceAgent: 'grok',
    }
  }
  const id = uid('term')
  const runId = uid('run')
  const entry = adoptAcpTerminal({
    id,
    runId,
    sessionId,
    memberId: memberId || null,
    nodeInstanceId: nodeInstanceId || null,
    label,
    runtime: 'acp',
    command: handle.argv.join(' '),
    furnaceAgent: 'grok',
    transport: 'acp',
    cwd: workDir,
    status: 'running',
    pid: handle.child.pid,
    process: handle.child,
    startedAt: new Date().toISOString(),
  })
  registerProcess(sessionId, runId, {
    pid: handle.child.pid,
    kind: 'terminal',
    label,
    memberId,
    detach: true,
    child: handle.child,
  })
  hosts.set(sessionId, { handle, terminalId: id, runId })
  handle.child.on('close', (code) => {
    const current = hosts.get(sessionId)
    if (current?.terminalId !== id) return
    hosts.delete(sessionId)
    unregisterProcess(sessionId, runId)
    const live = getTerminal(id)
    if (live && (live.status === 'running' || live.status === 'starting')) {
      live.status = 'exited'
      live.exitCode = code ?? 1
      live.finishedAt = new Date().toISOString()
      emitTerminal(live, 'terminal.exited', { terminal: publicTerminal(live) })
    }
  })
  return {
    ok: true,
    summary: `【${label}】grok build 已就绪，在对话里直接发送`,
    terminalId: id,
    detached: true,
    keepAlive: true,
    furnaceAgent: 'grok',
    data: {
      terminalId: id,
      cwd: workDir,
      runtime: 'acp',
      label,
      executionMode: 'acp',
      keepAlive: true,
    },
  }
}

export async function promptFurnaceAcp(sessionId, { text = '', files = [] } = {}) {
  const host = hosts.get(sessionId)
  if (!host) {
    const error = new Error('熔炉还没打开')
    error.code = 'ACP_CLOSED'
    throw error
  }
  const images = []
  for (const file of Array.isArray(files) ? files : []) {
    const image = readInboxImage(sessionId, file)
    if (image) images.push(image)
  }
  const result = await host.handle.prompt({ text, images })
  emitAcp(sessionId, { kind: 'done', stopReason: result.stopReason })
  return { ok: true, ...result }
}

export function closeFurnaceAcp(sessionId) {
  const host = hosts.get(sessionId)
  if (!host) return false
  host.handle.kill()
  hosts.delete(sessionId)
  return true
}
