import { useFlowStore } from '../../../stores/flow.js'
import { ref, computed } from 'vue'
import ElMessage from 'element-plus/es/components/message/index.mjs'
import {
  inferFurnaceAgent,
  inferFurnaceCliBanner,
  isFurnaceMember,
  estimateFurnaceContext,
  formatFurnaceContextHint,
  canDeliverDesktopNotification,
  shouldDedupeNotification,
} from '@acw/shared'
import { isTerminalRunning } from '../../../composables/terminalStatus'
import {
  chunkTerminalInput,
  shouldChunkTerminalInput,
  DEFAULT_CHUNK_INTERVAL_MS,
} from '../../../composables/terminalInput'
import { chunkBracketedPaste, BRACKET_START } from '../../../composables/bracketedPaste.js'
import {
  terminalOutputAppend,
  terminalOutputReset,
  terminalOutputGetReplay,
  terminalOutputGetSeq,
  terminalOutputForgetAll,
} from '../../../composables/terminalOutputBridge.js'
import { api, connectSessionWs } from '../../../api'
import { publishFurnaceAcp } from '../../../composables/furnaceAcpEvents.js'
import { notificationPrefsRef, shouldNotifyLevel } from '../../../composables/useNotificationPrefs.js'
import { syncTrayStatus } from '../../../composables/syncTrayStatus.js'
import { refreshDocsForSession } from '../../docs/docsListStore.js'
import {
  buildFurnaceReopenConfirmCopy,
  estimateFromTerminalReplay,
  pickLiveFurnaceTerminal,
} from '../../../composables/furnaceReopen.js'
import { acwConfirm } from '../../../composables/acwConfirm.js'
import { createCoalescedAsync } from '../../../composables/coalescedReload.js'
import {
  recordNotificationInbox,
  getInboxEntry,
} from '../../../composables/notificationInbox.js'
import {
  terminalBridge,
  activeId,
  detail,
  members,
  loadDetail,
  terminalPrefs,
  sessions,
} from './useSessionDetail'

/**
 * 终端会话 / WS 重连 / replay 累积（256k 上限）/ seq 增量 / gap 处理 的模块级单例。
 * 依赖 useSessionDetail 的会话状态（单向），并经 terminalBridge 把终端能力回注给
 * selectSession / doDelete / bubbleList，避免循环 import。
 */

const terminalSessions = ref([])
const activeTerminalId = ref(null)
const terminalConnectionStatus = ref('connecting')
const lastTerminalSize = ref(null)
let ws = null
const furnaceCliNotifyKind = new Map()
const furnaceContextWarned = new Set()
const notifyLastSentAt = new Map()
const notifyRemindCount = new Map()

const scheduleDetailReload = createCoalescedAsync(async (sessionId) => {
  await loadDetail(sessionId)
}, 48)

function pushDesktopNotification(title, body, { id, deepLink, level = 'action', sessionId } = {}) {
  const t = String(title || '').trim()
  const b = String(body || '').trim()
  if (!t) return
  const link = String(deepLink || '')
  const sid =
    sessionId ||
    link.match(/^session:([A-Za-z0-9_-]+)/)?.[1] ||
    link.match(/^docs:([A-Za-z0-9_-]+):/)?.[1] ||
    null
  recordNotificationInbox({ id, title: t, body: b, deepLink, level, sessionId: sid })
  const prefs = notificationPrefsRef().value
  const viewingSameSession =
    sid && activeId.value === sid && !document.hidden && document.hasFocus()
  if (level === 'action' && viewingSameSession) {
    useFlowStore().bumpActionUnread()
  }
  const now = Date.now()
  const notifyId = String(id || `${t}\0${b}`)
  const inboxHit = getInboxEntry(notifyId)
  const delivery = canDeliverDesktopNotification({
    enabled: prefs.enabled && shouldNotifyLevel(level),
    levelAllowed: shouldNotifyLevel(level),
    now,
    quiet: prefs.quietHours,
    foreground: {
      onlyWhenUnfocused: prefs.onlyWhenUnfocused,
      documentHidden: document.hidden,
      documentHasFocus: document.hasFocus(),
      viewingSameSession,
      level,
    },
    throttleMs: Number(prefs.remindIntervalMs) || 30_000,
    lastSentAt: notifyLastSentAt.get(notifyId) || 0,
    remind: {
      sentCount: notifyRemindCount.get(notifyId) || 0,
      maxReminders: Number(prefs.maxReminders) || 3,
      readAt: inboxHit?.read ? inboxHit.handledAt || inboxHit.at : null,
      dismissedAt: inboxHit?.handledAt || null,
    },
    dedupe: shouldDedupeNotification(notifyId, now),
  })
  if (!delivery.ok) return
  notifyLastSentAt.set(notifyId, now)
  notifyRemindCount.set(notifyId, (notifyRemindCount.get(notifyId) || 0) + 1)
  capIterableState(notifyLastSentAt)
  capIterableState(notifyRemindCount)
  const desktop = window.__ACW_DESKTOP_API__
  if (desktop?.notify) {
    desktop.notify(t, {
      body: b,
      id,
      deepLink,
      level,
      sound: prefs.sound !== false,
    })
    return
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(t, { body: b })
    } catch {
      /* ignore */
    }
  }
}

function maybeNotifyFurnaceCliState(terminal, sessionId) {
  if (!terminal || !isFurnaceTuiContext(terminal)) return
  const now = Date.now()
  const last = furnaceNotifyAt.get(terminal.id) || 0
  if (now - last < FURNACE_NOTIFY_MS) return
  furnaceNotifyAt.set(terminal.id, now)
  const replay = terminalOutputGetReplay(terminal.id) || terminal.replay || ''
  const banner = inferFurnaceCliBanner(replay, {
    status: terminal.status,
    exitCode: terminal.exitCode,
    lastError: terminal.lastError || terminal.error?.message,
  })
  const notifyKinds = new Set(['auth', 'approval', 'quota', 'error', 'network'])
  if (banner && notifyKinds.has(banner.kind)) {
    if (furnaceCliNotifyKind.get(terminal.id) === banner.kind) return
    furnaceCliNotifyKind.set(terminal.id, banner.kind)
    capIterableState(furnaceCliNotifyKind)
    const title = detail.value?.session?.title || '熔炉'
    pushDesktopNotification(`[${title}] ${banner.title}`, banner.hint, {
      id: `furnace-cli:${terminal.id}:${banner.kind}`,
      deepLink: `session:${sessionId}`,
      level: banner.kind === 'error' || banner.kind === 'quota' ? 'error' : 'action',
      sessionId,
    })
  }
  const est = estimateFurnaceContext(replay, {
    profile: terminal.furnaceAgent === 'cursor' ? 'cursor' : 'grok',
  })
  if (est.percent >= 85 && !furnaceContextWarned.has(terminal.id)) {
    furnaceContextWarned.add(terminal.id)
    capIterableState(furnaceContextWarned)
    const title = detail.value?.session?.title || '熔炉'
    pushDesktopNotification(`[${title}] 上下文接近上限`, formatFurnaceContextHint(est), {
      id: `furnace-ctx:${terminal.id}`,
      deepLink: `session:${sessionId}`,
      level: 'action',
      sessionId,
    })
  }
}

// CLI-13: collapse duplicate seq-gap re-attaches into one silent retry, only
// notifying the user when gaps keep happening.
let lastGapAt = 0
let gapStreak = 0
const truncatedToastShown = new Set()
const previewReplayAt = new Map()
const furnaceNotifyAt = new Map()
const backpressureToastAt = new Map()
const PREVIEW_REPLAY_MS = 500
const FURNACE_NOTIFY_MS = 2000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 5.x 内存修复：这些 Map/Set 以通知 id 为键（部分含 Date.now()，永不重复），
// 长会话下无界增长。超过上限后淘汰最旧的一半。
const NOTIFY_STATE_CAP = 800

function capIterableState(target) {
  if (target.size <= NOTIFY_STATE_CAP) return
  let drop = target.size - Math.floor(NOTIFY_STATE_CAP / 2)
  for (const key of target.keys()) {
    if (drop <= 0) break
    target.delete(key)
    drop -= 1
  }
}

const activeTerminal = computed(
  () => terminalSessions.value.find((terminal) => terminal.id === activeTerminalId.value) || null,
)

function isFurnaceTuiContext(terminal) {
  if (terminal?.memberId) {
    const mem = members.value.find((x) => x.id === terminal.memberId)
    if (isFurnaceMember(mem)) return true
  }
  if (isFurnaceMember({ display_name: terminal?.label, name: terminal?.label })) return true
  const fromId = detail.value?.group?.config?.fromMemberId || ''
  if (fromId) {
    const mem = members.value.find((x) => x.id === fromId)
    if (isFurnaceMember(mem)) return true
  }
  if (terminal?.furnaceAgent === 'cursor' || terminal?.furnaceAgent === 'grok') return true
  return false
}

const furnaceTuiPagefill = computed(() => isFurnaceTuiContext(activeTerminal.value))

function upsertTerminal(next) {
  if (!next?.id) return
  const index = terminalSessions.value.findIndex((item) => item.id === next.id)
  if (index < 0) {
    terminalSessions.value = [...terminalSessions.value, next]
    return
  }
  const current = terminalSessions.value[index]
  const merged = {
    ...current,
    ...next,
    replay: next.replay ?? current.replay ?? '',
    previewReplay: next.previewReplay ?? current.previewReplay ?? '',
  }
  terminalSessions.value = terminalSessions.value.map((item, i) => (i === index ? merged : item))
}

function sendTerminalMessage(message) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    ElMessage.warning('终端连接尚未就绪')
    return false
  }
  ws.send(JSON.stringify(message))
  return true
}

function openTerminal(terminalId) {
  activeTerminalId.value = terminalId
  // 内存里已连续跟上该终端的 seq 时，切换 Tab 只显示已有 xterm，不重新拉 snapshot
  const current = terminalSessions.value.find((item) => item.id === terminalId)
  const localSeq = terminalOutputGetSeq(terminalId)
  if (localSeq > 0 && current && Number(current.seq || 0) <= localSeq) return
  sendTerminalMessage({ type: 'terminal.attach', terminalId })
}

function hideActiveTerminal() {
  activeTerminalId.value = null
}

function isLiveFurnaceAcp(terminal) {
  return (
    !!terminal &&
    terminal.transport === 'acp' &&
    isTerminalRunning(terminal.status) &&
    isFurnaceTuiContext(terminal)
  )
}

let ensuringFurnaceAcp = false
const furnaceAcpEnsured = new Set()

function revealFurnaceTui(terminalId) {
  const named = terminalId
    ? terminalSessions.value.find((t) => t.id === terminalId)
    : null
  const target = isLiveFurnaceAcp(named)
    ? named
    : terminalSessions.value.find((t) => isLiveFurnaceAcp(t))
  if (target) {
    if (activeTerminalId.value !== target.id) openTerminal(target.id)
    return
  }
  if (!terminalSessions.value.some((t) => isFurnaceTuiContext(t))) return
  void ensureLiveGrokAcp()
}

async function ensureLiveGrokAcp() {
  if (!activeId.value || ensuringFurnaceAcp || furnaceAcpEnsured.has(activeId.value)) return
  if (terminalSessions.value.some((t) => isLiveFurnaceAcp(t))) return
  ensuringFurnaceAcp = true
  furnaceAcpEnsured.add(activeId.value)
  try {
    const opened = await reopenFurnaceProcess({ skipConfirm: true, quiet: true, agent: 'grok' })
    if (!opened) furnaceAcpEnsured.delete(activeId.value)
  } finally {
    ensuringFurnaceAcp = false
  }
}

async function sendTerminalInput(data) {
  const terminalId = activeTerminalId.value
  if (!terminalId) return
  const text = String(data ?? '')
  if (!text) return
  // CLI-07: small input (typing) goes straight through; a large paste is split
  // into ≤4KiB pieces with a small gap so neither the server limit nor ConPTY's
  // one-shot write handling is hit.
  const multiline = text.includes('\n') || text.includes(BRACKET_START)
  if (!multiline && !shouldChunkTerminalInput(text)) {
    sendTerminalMessage({ type: 'terminal.input', terminalId, data: text })
    return
  }
  const chunks = multiline ? chunkBracketedPaste(text) : chunkTerminalInput(text)
  let warned = false
  for (const chunk of chunks) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (!warned) {
        ElMessage.warning('终端连接已断开，粘贴中断')
        warned = true
      }
      return
    }
    ws.send(JSON.stringify({ type: 'terminal.input', terminalId, data: chunk }))
    await sleep(DEFAULT_CHUNK_INTERVAL_MS)
  }
}

function resizeTerminal({ cols, rows }) {
  const c = Number(cols)
  const r = Number(rows)
  if (!activeTerminalId.value) return
  if (!Number.isFinite(c) || !Number.isFinite(r) || c < 20 || r < 8) return
  lastTerminalSize.value = { cols: c, rows: r }
  sendTerminalMessage({
    type: 'terminal.resize',
    terminalId: activeTerminalId.value,
    cols: c,
    rows: r,
  })
}

async function killTerminal(terminalId) {
  if (!activeId.value || !terminalId) return
  try {
    await api.sessions.killTerminal(activeId.value, terminalId)
  } catch (e) {
    ElMessage.error(e.message || '停止终端失败')
  }
}

async function closeFurnaceProcess() {
  if (!activeId.value) return
  const ok = await acwConfirm('furnace.close', {
    title: '关闭熔炉',
    message: '结束 Grok 进程，这一轮对话会丢掉。工作台会话还在。',
    confirmButtonText: '关闭',
    type: 'warning',
  })
  if (!ok) return
  try {
    await api.sessions.closeFurnace(activeId.value)
    await loadTerminals(activeId.value)
    ElMessage.success('已关闭熔炉')
  } catch (e) {
    ElMessage.error(e.message || '关闭熔炉失败')
  }
}

async function reopenFurnaceProcess({ skipConfirm = false, quiet = false, agent } = {}) {
  if (!activeId.value) return
  const furnaceAgent = inferFurnaceAgent({ furnaceAgent: agent })
  const liveTerminal = pickLiveFurnaceTerminal(terminalSessions.value, {
    agent: furnaceAgent,
    isFurnaceTuiContext,
    isTerminalRunning,
  })
  const liveSame = !!liveTerminal
  const estimate = liveTerminal ? estimateFromTerminalReplay(liveTerminal, furnaceAgent) : null
  if (liveSame && !skipConfirm) {
    const ok = await acwConfirm('furnace.reopen', {
      title: '新开熔炉',
      message: buildFurnaceReopenConfirmCopy({ furnaceAgent, estimate }),
      confirmButtonText: '新开并归档',
      type: 'warning',
    })
    if (!ok) return false
  }
  try {
    const r = await api.sessions.reopenFurnace(activeId.value, {
      agent: furnaceAgent,
      archiveTranscript: liveSame && !!liveTerminal?.id,
      terminalId: liveTerminal?.id || null,
    })
    await loadTerminals(activeId.value)
    if (r?.archived?.rel) {
      refreshDocsForSession(activeId.value)
    }
    const tid = r?.terminalId
    if (tid) revealFurnaceTui(tid)
    if (quiet) {
      if (!r?.ok && r?.summary) ElMessage.warning(r.summary)
      return !!r?.ok
    }
    if (r?.ok) {
      const archivedNote = r?.archived?.name ? '，旧对话已写入文档中心' : ''
      ElMessage.success(
        (furnaceAgent === 'cursor' ? '已新开 Cursor CLI' : '已新开熔炉，Grok 对话已清空') +
          archivedNote,
      )
      return true
    }
    ElMessage.warning(r?.summary || '新开熔炉未成功')
    return false
  } catch (e) {
    ElMessage.error(e.message || '新开熔炉失败')
    return false
  }
}

async function ensureFurnaceAgent(agent) {
  if (!activeId.value) return
  const furnaceAgent = inferFurnaceAgent({ furnaceAgent: agent })
  const live = (terminalSessions.value || []).find(
    (t) =>
      isFurnaceTuiContext(t) &&
      isTerminalRunning(t.status) &&
      inferFurnaceAgent(t) === furnaceAgent,
  )
  if (live) {
    openTerminal(live.id)
    return live
  }
  if (furnaceAgent === 'cursor') {
    try {
      const probe = await api.grok.status()
      if (!probe?.cursor?.canRun && !probe?.cursor?.installed) {
        ElMessage.warning(
          `本机 PATH 里没有 Cursor CLI（${probe?.cursor?.command || 'cursor-agent'}）。可到设置填写启动命令。`,
        )
        return null
      }
    } catch {
      /* 探测失败仍尝试 spawn */
    }
  }
  return reopenFurnaceProcess({ skipConfirm: true, quiet: furnaceAgent === 'grok', agent: furnaceAgent })
}

function reattachForGap(terminalId) {
  const id = terminalId || activeTerminalId.value
  if (!id) return
  const now = Date.now()
  if (now - lastGapAt < 800) return
  gapStreak = now - lastGapAt < 4000 ? gapStreak + 1 : 1
  lastGapAt = now
  sendTerminalMessage({ type: 'terminal.attach', terminalId: id })
  if (gapStreak === 2) ElMessage.info('部分输出未回放，正在重新附着')
}

function onTerminalSeqGap() {
  reattachForGap(activeTerminalId.value)
}

async function downloadTerminalLog(terminalId) {
  if (!activeId.value || !terminalId) return
  try {
    await api.sessions.downloadTerminalLog(activeId.value, terminalId)
  } catch (e) {
    ElMessage.error(e.message || '无法下载日志')
  }
}

async function loadTerminals(id) {
  try {
    const result = await api.sessions.terminals(id)
    if (activeId.value !== id) return
    for (const terminal of result.terminals || []) {
      const current = terminalSessions.value.find((item) => item.id === terminal.id)
      if (!current || Number(terminal.seq || 0) >= Number(current.seq || 0)) {
        upsertTerminal({
          ...terminal,
          previewReplay: String(terminal.replay || '').slice(-12_000),
        })
      }
    }
    revealFurnaceTui()
  } catch {
    /* 保留 WebSocket 已收到的较新状态 */
  }
}

function bindWs(sessionId) {
  if (ws) {
    ws.close()
    ws = null
  }
  ws = connectSessionWs(
    sessionId,
    async (ev) => {
      if (ev.type === 'external.notify') {
        const p = ev.payload || {}
        pushDesktopNotification(p.title, p.body, {
          id: p.id,
          deepLink: p.deepLink,
          level: p.level || 'action',
        })
        return
      }
      if (activeId.value !== sessionId) return
      if (ev.type === 'furnace.acp') {
        publishFurnaceAcp({ ...(ev.payload || {}), sessionId })
        return
      }
      if (ev.type === 'terminal.opened') {
        const terminal = ev.payload?.terminal
        upsertTerminal({
          ...terminal,
          previewReplay: String(terminal?.replay || '').slice(-12_000),
        })
        revealFurnaceTui(terminal?.id)
        return
      }
      if (ev.type === 'terminal.backpressure') {
        const terminalId = ev.payload?.terminalId || activeTerminalId.value
        const now = Date.now()
        const lastBp = backpressureToastAt.get(terminalId) || 0
        if (terminalId && now - lastBp > 5000) {
          backpressureToastAt.set(terminalId, now)
          ElMessage.warning('终端输出过快，已跳过部分广播；正在重新同步')
        }
        if (terminalId) reattachForGap(terminalId)
        return
      }
      if (ev.type === 'terminal.output') {
        const terminalId = ev.payload?.terminalId
        const current = terminalSessions.value.find((item) => item.id === terminalId)
        const nextSeq = Number(ev.payload?.seq)
        const prevSeq = Number(current?.seq || 0)
        if (current && nextSeq > prevSeq) {
          if (nextSeq > prevSeq + 1) {
            reattachForGap(terminalId)
          }
          const data = ev.payload.data || ''
          terminalOutputAppend(terminalId, { seq: nextSeq, data })
          const patch = {
            ...current,
            seq: ev.payload.seq,
            lastChunk: data,
          }
          const prevPreviewAt = previewReplayAt.get(terminalId) || 0
          const now = Date.now()
          if (now - prevPreviewAt >= PREVIEW_REPLAY_MS) {
            previewReplayAt.set(terminalId, now)
            patch.previewReplay = terminalOutputGetReplay(terminalId).slice(-12_000)
          }
          upsertTerminal(patch)
          maybeNotifyFurnaceCliState(patch, sessionId)
        }
        return
      }
      if (ev.type === 'terminal.snapshot') {
        const tid = ev.payload?.terminalId
        const snapSeq = Number(ev.payload?.seq || 0)
        const localSeq = terminalOutputGetSeq(tid)
        gapStreak = 0
        // 本地 xterm 已经完整跟到最新 seq，不必再用截断后的 snapshot 清屏重灌
        if (localSeq > 0 && localSeq >= snapSeq) {
          upsertTerminal({ ...(ev.payload?.terminal || {}), id: tid, seq: snapSeq })
          return
        }
        if (ev.payload?.truncated && tid && !truncatedToastShown.has(tid)) {
          truncatedToastShown.add(tid)
          ElMessage.info('回放已截断，仅显示最近输出')
        }
        terminalOutputReset(
          ev.payload?.terminalId,
          ev.payload?.data || '',
          ev.payload?.seq || 0,
        )
        upsertTerminal({
          ...(ev.payload?.terminal || {}),
          id: ev.payload?.terminalId,
          seq: ev.payload?.seq || 0,
          replay: ev.payload?.data || '',
          previewReplay: String(ev.payload?.data || '').slice(-12_000),
          snapshotKey: `${ev.payload?.seq || 0}:${Date.now()}`,
          lastChunk: '',
          replayTruncated: !!ev.payload?.truncated,
        })
        if (
          ev.payload?.truncated &&
          ev.payload?.terminalId === activeTerminalId.value &&
          lastTerminalSize.value
        ) {
          const { cols, rows } = lastTerminalSize.value
          sendTerminalMessage({
            type: 'terminal.resize',
            terminalId: ev.payload.terminalId,
            cols,
            rows,
          })
        }
        return
      }
      if (ev.type === 'terminal.exited') {
        const term = ev.payload?.terminal
        upsertTerminal({
          ...term,
          previewReplay: String(term?.replay || terminalOutputGetReplay(term?.id) || '').slice(
            -12_000,
          ),
        })
        const code = Number(term?.exitCode)
        if (Number.isFinite(code) && code !== 0) {
          const title = detail.value?.session?.title || '工作台'
          pushDesktopNotification(
            `[${title}] 终端异常退出`,
            `${term?.label || '终端'} · exit ${code}`,
            {
              id: `term-exit:${term?.id}:${code}`,
              deepLink: `session:${sessionId}`,
              level: 'error',
            },
          )
        }
        if (terminalPrefs.value.autoCollapseOnExit && activeTerminalId.value === term?.id) {
          activeTerminalId.value = null
        }
        return
      }
      if (ev.type === 'terminal.error' || ev.type === 'terminal.adapter_error') {
        ElMessage.warning(ev.payload?.message || '终端连接异常')
        const title = detail.value?.session?.title || '工作台'
        pushDesktopNotification(`[${title}] 终端异常`, ev.payload?.message || '连接异常', {
          id: `term-err:${sessionId}:${Date.now()}`,
          deepLink: `session:${sessionId}`,
          level: 'error',
        })
        return
      }
      if (ev.type === 'session.interrupted') {
        const title = detail.value?.session?.title || '工作台'
        pushDesktopNotification(`[${title}] 会话已中断`, '后台服务重启或异常，请检查流程状态', {
          id: `session-interrupted:${sessionId}`,
          deepLink: `session:${sessionId}`,
          level: 'error',
        })
      }
      if (ev.type === 'announcement.updated') {
        useFlowStore().bumpDocsUnread()
        refreshDocsForSession(sessionId).catch(() => {})
        ElMessage.info({ message: '群报告已更新 · 可在文档中心查看', duration: 5000, showClose: true })
        const title = detail.value?.session?.title || '工作台'
        pushDesktopNotification(`[${title}] 报告已更新`, '群报告或台账已刷新 · 点击查看', {
          id: `docs-updated:${sessionId}`,
          deepLink: `docs:${sessionId}:ANNOUNCEMENT.md`,
          level: 'done',
          sessionId,
        })
      }
      if (ev.type === 'gate.request') {
        syncTrayStatus({ pending: 1, status: 'action' })
        const title = detail.value?.session?.title || '工作台'
        pushDesktopNotification(`[${title}] 等你确认`, '流程需要你处理，点击返回应用', {
          id: `gate:${sessionId}:${ev.payload?.gateId || ev.payload?.id || 'x'}`,
          deepLink: `session:${sessionId}`,
          level: 'action',
        })
      }
      if (ev.type === 'node.status') {
        const st = ev.payload?.status || ev.payload?.node?.status
        if (st === 'failed') {
          const title = detail.value?.session?.title || '工作台'
          const nodeTitle = ev.payload?.node?.title || ev.payload?.title || '步骤'
          pushDesktopNotification(`[${title}] 步骤失败`, nodeTitle, {
            id: `node-fail:${sessionId}:${ev.payload?.node?.id || ev.payload?.nodeId || 'x'}`,
            deepLink: `session:${sessionId}`,
            level: 'error',
          })
        }
      }
      if (
        [
          'message',
          'node.status',
          'session.archived',
          'session.restart',
          'session.status',
          'session.interrupted',
          'gate.request',
          'announcement.updated',
        ].includes(ev.type)
      ) {
        await scheduleDetailReload(sessionId)
        // 默认保持「流程」Tab，不自动跳群报告
        // 群报告由节点 detail / # 参数驱动；备注在 context.notes
        if (ev.type === 'session.archived') {
          useFlowStore().bumpDocsUnread()
        } else if (ev.type === 'session.restart') {
          useFlowStore().rightTab = 'flow'
        }
        sessions.value = await api.sessions.list()
      }
    },
    {
      async onOpen() {
        if (activeId.value !== sessionId) return
        await loadTerminals(sessionId)
        if (activeTerminalId.value) {
          sendTerminalMessage({ type: 'terminal.attach', terminalId: activeTerminalId.value })
          if (lastTerminalSize.value) {
            sendTerminalMessage({
              type: 'terminal.resize',
              terminalId: activeTerminalId.value,
              ...lastTerminalSize.value,
            })
          }
        }
      },
      onStatus(status) {
        if (activeId.value === sessionId) terminalConnectionStatus.value = status
      },
    },
  )
}

function resetTerminals() {
  activeTerminalId.value = null
  terminalSessions.value = []
  truncatedToastShown.clear()
  // 会话切换：释放所有终端的 replay 缓冲（重进时由服务端 snapshot 重建）
  terminalOutputForgetAll()
}

function closeWs() {
  if (ws) {
    try {
      ws.close()
    } catch {
      /* ignore */
    }
    ws = null
  }
}

export function initTerminalSessions() {
  resetTerminals()
  terminalConnectionStatus.value = 'connecting'
  lastTerminalSize.value = null
}

export function disposeTerminalSessions() {
  closeWs()
}

// ===== 终端桥：回注给 useSessionDetail（模块级单例，加载即注册）=====
Object.assign(terminalBridge, {
  terminalSessions,
  activeTerminalId,
  resetTerminals,
  closeWs,
  bindWs,
  loadTerminals,
  hideActiveTerminal,
  revealFurnaceTui,
})

export {
  terminalSessions,
  activeTerminalId,
  terminalConnectionStatus,
  lastTerminalSize,
  activeTerminal,
  furnaceTuiPagefill,
  isFurnaceTuiContext,
  upsertTerminal,
  sendTerminalMessage,
  openTerminal,
  revealFurnaceTui,
  sendTerminalInput,
  resizeTerminal,
  killTerminal,
  closeFurnaceProcess,
  reopenFurnaceProcess,
  ensureFurnaceAgent,
  onTerminalSeqGap,
  downloadTerminalLog,
  loadTerminals,
  bindWs,
  resetTerminals,
  closeWs,
}
