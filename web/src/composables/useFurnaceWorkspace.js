import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import {
  terminalOutputGetReplay,
  terminalOutputSubscribe,
} from './terminalOutputBridge.js'
import {
  buildFurnacePtyAttachText,
  furnaceGuiTranscript,
  furnaceGuiReadable,
  inferFurnaceAgent,
  inferFurnaceCliBanner,
  takeFurnaceAssistantDelta,
} from '@acw/shared'
import ElMessage from 'element-plus/es/components/message/index.mjs'
import { api } from '../api'
import { PET_CREDIT_SHORT } from './furnacePetAtlas.js'
import { furnaceWorkspaceOpen } from './furnaceUi.js'
import { isTerminalRunning, terminalStatusText, connectionStatusText } from './terminalStatus'
import { useLocalUploads } from './localUploads'
import { buildFurnaceSubmitSequence } from './bracketedPaste.js'
import {
  furnaceScopeKey,
  loadInputDraft,
  pushInputHistory,
  saveInputDraft,
  stepInputHistory,
} from './inputDraftHistory.js'
import {
  historyNavigationDelta,
  isHistoryNavigationKey,
  shouldSubmitOnEnter,
} from './inputIntent.js'
import {
  furnaceBuddyLine,
  furnaceWelcomeKicker,
  furnaceWelcomeTitle,
} from './furnaceWelcomeUi.js'
import {
  furnaceQuickChips,
  furnaceBuddyMood,
  furnaceFailHint,
  furnaceFooterHint,
} from './furnaceWorkspacePresentation.js'
import { resolveFurnaceComposerEl } from './furnaceComposerRefs.js'
import { subscribeFurnaceAcp } from './furnaceAcpEvents.js'

/**
 * 熔炉干活面（GUI/TUI 同一条 grok 进程）的状态与逻辑。
 * 从 FurnaceWorkspace.vue 抽出，保持原有函数签名、时序与文案不变。
 *
 * @param {object} props 组件 props
 * @param {(name: string, ...args: any[]) => void} emit 组件 emit
 * @param {object} refs 组件侧模板 ref 与 pagefill 状态
 */
export function useFurnaceWorkspace(props, emit, refs) {
  const { surface, focused, isPagefill, logEl, fileInput, composerEl } = refs

  /** 首次进 TUI 再挂 xterm；之后用 v-show，避免每次切皮拆掉终端 */
  const tuiEverShown = ref(surface.value === 'tui')
  const draft = ref('')
  let furnaceHistIndex = -1
  const sent = ref([])
  const chatTurns = ref([])
  const pendingFiles = ref([])
  const uploading = ref(false)
  const uploadError = ref('')
  const stickBottom = ref(true)
  const transcriptReplay = shallowRef('')
  let transcriptUnsub = null
  let transcriptThrottleTimer = 0
  const transcriptThrottleMs = Math.max(
    100,
    Number(props.prefs?.guiTranscriptThrottleMs) || 400,
  )

  function refreshTranscriptReplay() {
    const id = props.terminal?.id
    if (!id) return
    transcriptReplay.value =
      terminalOutputGetReplay(id) || String(props.terminal.replay || '')
  }

  function scheduleTranscriptReplay() {
    if (transcriptThrottleTimer) return
    transcriptThrottleTimer = window.setTimeout(() => {
      transcriptThrottleTimer = 0
      refreshTranscriptReplay()
    }, transcriptThrottleMs)
  }

  const { addLocalFiles, onFileInputChange, removePending } = useLocalUploads({
    pendingFiles,
    uploading,
    getTargetId: () => props.sessionId,
    upload: (id, files) => api.sessions.uploadFurnaceFiles(id, files),
    noTargetAddMessage: '没有会话，没法上传',
    successMessage: (n) => `已放入熔炉目录 ${n} 个文件`,
    onStart: () => {
      uploadError.value = ''
    },
    onError: (e) => {
      uploadError.value = e.message || '上传失败'
      return uploadError.value
    },
  })

  const quickChips = computed(() => furnaceQuickChips())

  const isRunning = computed(() => isTerminalRunning(props.terminal.status))
  const isStopped = computed(() =>
    ['exited', 'failed', 'killed', 'timed_out'].includes(props.terminal.status),
  )
  const furnaceAgentKind = computed(() => inferFurnaceAgent(props.terminal))

  const parsedTranscript = computed(() =>
    furnaceGuiTranscript(transcriptReplay.value || '', {
      cols: props.terminal.cols || 120,
      rows: props.terminal.rows || 40,
      maxLines: 2000,
      profile: furnaceAgentKind.value === 'cursor' ? 'cursor' : 'grok',
    }),
  )

  const liveText = computed(() => (surface.value !== 'chat' ? '' : parsedTranscript.value))
  const showBody = computed(() => furnaceGuiReadable(liveText.value) || chatTurns.value.length > 0)
  const showFail = computed(() => isStopped.value && !showBody.value)
  const showWelcome = computed(() => !showBody.value && !showFail.value)
  const awaitingReply = computed(() => {
    if (!isRunning.value || !chatTurns.value.length) return false
    return chatTurns.value[chatTurns.value.length - 1].role === 'user'
  })
  const failHint = computed(() =>
    furnaceFailHint(props.terminal, furnaceAgentKind.value),
  )
  const canSend = computed(
    () =>
      isRunning.value &&
      !uploading.value &&
      (!!draft.value.trim() || pendingFiles.value.length > 0),
  )

  const cliBanner = computed(() => {
    if (props.terminal?.transport !== 'acp') return null
    return inferFurnaceCliBanner(
      transcriptReplay.value || props.terminal.previewReplay || props.terminal.replay || '',
      {
        status: props.terminal.status,
        exitCode: props.terminal.exitCode,
        lastError: props.terminal.lastError || props.terminal.error?.message,
      },
    )
  })

  /** 干活面换表情：交互中用工作态，等人/结束用等待态，其余闲置 */
  const buddyMood = computed(() =>
    furnaceBuddyMood(props.terminal.status, props.connectionStatus),
  )

  const buddyTitle = computed(() => {
    const base =
      buddyMood.value === 'working'
        ? '熔炉 · 在干活'
        : buddyMood.value === 'waiting'
          ? '熔炉 · 等人'
          : '熔炉 · 闲置'
    return `${base} · ${PET_CREDIT_SHORT}`
  })

  const agentBrand = computed(() =>
    furnaceAgentKind.value === 'cursor' ? 'Cursor CLI' : 'Grok',
  )

  const welcomeTitle = computed(() => furnaceWelcomeTitle(furnaceAgentKind.value))

  const buddyLine = computed(() =>
    furnaceBuddyLine({
      isRunning: isRunning.value,
      showBody: showBody.value,
      agentKind: furnaceAgentKind.value,
      agentBrand: agentBrand.value,
    }),
  )

  const welcomeKicker = computed(() =>
    furnaceWelcomeKicker({
      connectionStatus: props.connectionStatus,
      terminalStatus: props.terminal.status,
      isRunning: isRunning.value,
      agentBrand: agentBrand.value,
      agentKind: furnaceAgentKind.value,
    }),
  )

  const statusText = computed(() => {
    if (props.connectionStatus !== 'open') {
      return connectionStatusText(props.connectionStatus)
    }
    return terminalStatusText(props.terminal.status, 'furnace')
  })

  const footerHint = computed(() =>
    furnaceFooterHint({
      isRunning: isRunning.value,
      surface: surface.value,
      isPagefill: isPagefill.value,
      focused: focused.value,
    }),
  )

  function nextTurnId() {
    return `${Date.now()}-${chatTurns.value.length}-${Math.random().toString(36).slice(2, 7)}`
  }

  function priorAssistantText() {
    const items = chatTurns.value
    const last = items[items.length - 1]
    return items
      .filter((t, i) => t.role === 'assistant' && !(last?.role === 'assistant' && i === items.length - 1))
      .map((t) => t.text)
      .join('\n')
  }

  function collapseDupBlocks(text) {
    const parts = String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    const out = []
    for (const p of parts) {
      if (out[out.length - 1] === p) continue
      out.push(p)
    }
    return out.join('\n\n')
  }

  function stripUserEchoes(text) {
    let next = String(text || '')
    for (const item of sent.value) {
      const u = String(item.text || '').trim()
      if (!u) continue
      const escaped = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      next = next.replace(new RegExp(`^\\s*>\\s*${escaped}.*$`, 'gim'), '')
      next = next.split(u).join('')
    }
    next = next
      .split('\n')
      .filter((line) => !/^\s*你[：:]\s*/.test(line))
      .filter((line) => !/^\s*>\s*$/.test(line))
      .join('\n')
    return collapseDupBlocks(next.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim())
  }

  function syncAssistantFromTranscript() {
    if (props.terminal?.transport !== 'acp') return
    const text = parsedTranscript.value
    if (!furnaceGuiReadable(text)) return
    const last = chatTurns.value[chatTurns.value.length - 1]
    const body = collapseDupBlocks(stripUserEchoes(takeFurnaceAssistantDelta(text, priorAssistantText())))
    if (!body || !furnaceGuiReadable(body)) return
    if (last?.role === 'assistant') last.text = body
    else chatTurns.value.push({ id: nextTurnId(), role: 'assistant', text: body })
  }

  function scrollLog() {
    const el = logEl.value
    if (!el || !stickBottom.value) return
    el.scrollTop = el.scrollHeight
  }

  function jumpToLatest() {
    stickBottom.value = true
    nextTick(scrollLog)
  }

  function appendAssistant(text) {
    const body = String(text || '')
    if (!body) return
    const last = chatTurns.value[chatTurns.value.length - 1]
    if (last?.role === 'assistant' && last.streaming) last.text += body
    else chatTurns.value.push({ id: nextTurnId(), role: 'assistant', text: body, streaming: true })
  }

  async function sendAcp(payload) {
    chatTurns.value.push({ id: nextTurnId(), role: 'user', text: payload })
    stickBottom.value = true
    nextTick(scrollLog)
    try {
      await api.sessions.furnacePrompt(props.sessionId, {
        text: payload,
        files: pendingFiles.value.map((file) => ({
          name: file.name,
          mime: file.mime,
          relPath: file.relPath,
          storedName: file.storedName,
        })),
      })
    } catch (e) {
      chatTurns.value.push({
        id: nextTurnId(),
        role: 'assistant',
        text: e?.message || '发送失败',
      })
      ElMessage.warning(e?.message || '发送失败')
    }
  }

  function sendChat() {
    if (props.terminal?.transport === 'acp') {
      let payload
      try {
        payload = buildFurnacePtyAttachText(draft.value, pendingFiles.value, { agent: 'grok' })
      } catch (e) {
        ElMessage.warning(e?.message || '附件无效')
        return
      }
      if (!payload || !isRunning.value || uploading.value) return
      pushInputHistory(furnaceScopeKey(props.sessionId, 'grok'), payload)
      furnaceHistIndex = -1
      draft.value = ''
      saveInputDraft(furnaceScopeKey(props.sessionId, 'grok'), '')
      pendingFiles.value = []
      sendAcp(payload)
      return
    }
    let payload
    try {
      payload = buildFurnacePtyAttachText(draft.value, pendingFiles.value, {
        agent: furnaceAgentKind.value,
      })
    } catch (e) {
      ElMessage.warning(e?.message || '附件无效')
      return
    }
    if (!payload || !isRunning.value || uploading.value) return
    pushInputHistory(furnaceScopeKey(props.sessionId, furnaceAgentKind.value), payload)
    furnaceHistIndex = -1
    sent.value.push({ id: `${Date.now()}-${sent.value.length}`, text: payload })
    chatTurns.value.push({ id: nextTurnId(), role: 'user', text: payload })
    const { payload: ptyPayload, submit } = buildFurnaceSubmitSequence(payload)
    emit('input', ptyPayload)
    if (submit) {
      window.setTimeout(() => {
        if (isRunning.value) emit('input', submit)
      }, 50)
    }
    draft.value = ''
    saveInputDraft(furnaceScopeKey(props.sessionId, furnaceAgentKind.value), '')
    pendingFiles.value = []
    stickBottom.value = true
    nextTick(scrollLog)
  }

  function sendChip(text) {
    draft.value = text
    if (showBody.value) sendChat()
    else nextTick(() => resolveFurnaceComposerEl(composerEl)?.focus?.())
  }

  function onLogScroll() {
    const el = logEl.value
    if (!el) return
    stickBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 64
  }

  function pickFiles() {
    if (!props.sessionId) {
      ElMessage.warning('没有会话，没法落到熔炉目录')
      return
    }
    resolveFurnaceComposerEl(fileInput)?.click?.()
  }

  function onPaste(ev) {
    const files = ev.clipboardData?.files
    const text = String(ev.clipboardData?.getData('text') || '')
    if (files?.length && !text.trim()) {
      ev.preventDefault()
      addLocalFiles(files)
    }
  }

  function onDrop(ev) {
    const files = ev.dataTransfer?.files
    if (files?.length) addLocalFiles(files)
  }

  function onComposerKey(ev) {
    if (isHistoryNavigationKey(ev) && !String(draft.value || '').trim() && props.sessionId) {
      const step = stepInputHistory(furnaceScopeKey(props.sessionId, furnaceAgentKind.value), {
        index: furnaceHistIndex,
        delta: historyNavigationDelta(ev),
      })
      if (step) {
        ev.preventDefault()
        furnaceHistIndex = step.index
        draft.value = step.text
        return
      }
    }
    if (!shouldSubmitOnEnter(ev)) return
    ev.preventDefault()
    sendChat()
  }

  watch(draft, (v) => {
    if (!props.sessionId) return
    saveInputDraft(furnaceScopeKey(props.sessionId, furnaceAgentKind.value), v)
  })

  watch(
    () => [props.sessionId, furnaceAgentKind.value],
    () => {
      furnaceHistIndex = -1
      if (!props.sessionId) {
        draft.value = ''
        return
      }
      draft.value = loadInputDraft(furnaceScopeKey(props.sessionId, furnaceAgentKind.value))
    },
    { immediate: true },
  )

  watch(parsedTranscript, () => {
    syncAssistantFromTranscript()
    if (surface.value === 'chat') nextTick(scrollLog)
  })

  watch(
    () => props.terminal.id,
    (id) => {
      chatTurns.value = []
      sent.value = []
      transcriptUnsub?.()
      transcriptUnsub = null
      if (transcriptThrottleTimer) {
        clearTimeout(transcriptThrottleTimer)
        transcriptThrottleTimer = 0
      }
      refreshTranscriptReplay()
      if (id) {
        transcriptUnsub = terminalOutputSubscribe(id, () => scheduleTranscriptReplay())
      }
      nextTick(() => syncAssistantFromTranscript())
    },
    { immediate: true },
  )

  watch(surface, (mode) => {
    if (mode === 'tui') tuiEverShown.value = true
    if (mode === 'chat') {
      refreshTranscriptReplay()
      nextTick(() => {
        syncAssistantFromTranscript()
        resolveFurnaceComposerEl(composerEl)?.focus?.()
      })
    }
    // FUR-02: switching GUI/TUI must not resize the live PTY; fit on next frame only.
    nextTick(() => window.dispatchEvent(new Event('resize')))
  })

  watch(isRunning, (on) => {
    if (on && surface.value === 'chat') {
      nextTick(() => resolveFurnaceComposerEl(composerEl)?.focus?.())
    }
  })

  const showInputTips = ref(false)
  function dismissFurnaceTips() {
    showInputTips.value = false
    try {
      localStorage.setItem('acw.furnace.tips.v1', '1')
    } catch {
      /* ignore */
    }
  }

  let stopAcp = () => {}
  onMounted(() => {
    stopAcp = subscribeFurnaceAcp((event) => {
      if (!props.sessionId || event?.sessionId !== props.sessionId) return
      if (event.kind === 'delta') appendAssistant(event.text)
      else if (event.kind === 'tool') appendAssistant(`\n工具 · ${event.name || '工具'}\n`)
      else if (event.kind === 'done') {
        const last = chatTurns.value[chatTurns.value.length - 1]
        if (last?.streaming) last.streaming = false
      }
      stickBottom.value = true
      nextTick(scrollLog)
    })
    furnaceWorkspaceOpen.value = true
    try {
      showInputTips.value = localStorage.getItem('acw.furnace.tips.v1') !== '1'
    } catch {
      showInputTips.value = true
    }
    syncAssistantFromTranscript()
    nextTick(scrollLog)
  })

  onUnmounted(() => {
    stopAcp()
    furnaceWorkspaceOpen.value = false
    transcriptUnsub?.()
    transcriptUnsub = null
    if (transcriptThrottleTimer) {
      clearTimeout(transcriptThrottleTimer)
      transcriptThrottleTimer = 0
    }
  })

  return {
    tuiEverShown,
    draft,
    chatTurns,
    pendingFiles,
    uploading,
    uploadError,
    stickBottom,
    isRunning,
    isStopped,
    statusText,
    footerHint,
    buddyMood,
    buddyTitle,
    buddyLine,
    welcomeKicker,
    welcomeTitle,
    agentBrand,
    failHint,
    showBody,
    showFail,
    showWelcome,
    awaitingReply,
    canSend,
    quickChips,
    addLocalFiles,
    onFileInputChange,
    removePending,
    sendChat,
    sendChip,
    jumpToLatest,
    onLogScroll,
    onDrop,
    onPaste,
    onComposerKey,
    pickFiles,
    showInputTips,
    dismissFurnaceTips,
    cliBanner,
  }
}
