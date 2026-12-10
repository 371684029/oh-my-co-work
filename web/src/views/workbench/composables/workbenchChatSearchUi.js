/** In-session chat search (FE-01 pure logic). */
import { t } from '../../../i18n/index.js'

export const WORKBENCH_CHAT_SEARCH_DEBOUNCE_MS = 200

export function nextChatSearchSeq(currentSeq) {
  return Number(currentSeq || 0) + 1
}

export function shouldApplyChatSearchResponse(responseSeq, latestSeq) {
  return responseSeq === latestSeq
}

export function chatSearchHitSenderLabel(hit) {
  return hit?.memberName || hit?.role || t('workbench.chatSearch.system')
}

export function canRunChatSearch(query) {
  return Boolean(String(query || '').trim())
}

/**
 * What a search-hit click should do.
 * `select` — workbench is already mounted; open the session in place.
 * `route` — another page; push `/workbench/:id` and let mount load it.
 * `scroll` — that session's chat is already on screen; scroll to the message.
 */
export function planChatSearchJump({
  activeSessionId,
  sessionId,
  messageId,
  onWorkbench,
  sessionOpen,
}) {
  const sid = String(sessionId || '').trim()
  if (!sid) return { type: 'noop', sessionId: '', messageId: '' }
  const msg = messageId ? String(messageId) : ''
  if (sessionOpen && String(activeSessionId || '') === sid) {
    return { type: 'scroll', sessionId: sid, messageId: msg }
  }
  return {
    type: onWorkbench ? 'select' : 'route',
    sessionId: sid,
    messageId: msg,
  }
}

/** Pending scroll target after global chat search navigation. */
let pendingMessageId = null
let searchTargetTimer = null

export function setPendingChatScrollMessageId(id) {
  pendingMessageId = id ? String(id) : null
}

export function consumePendingChatScrollMessageId() {
  const id = pendingMessageId
  pendingMessageId = null
  return id
}

export function scrollChatMessageIntoView(messageId) {
  if (!messageId || typeof document === 'undefined') return false
  const raw = String(messageId)
  const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(raw) : raw.replace(/"/g, '')
  const el = document.querySelector(`[data-msg-id="${esc}"]`)
  if (!el) return false
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  document.querySelectorAll('.is-chat-search-target').forEach((node) => {
    node.classList.remove('is-chat-search-target')
  })
  el.classList.add('is-chat-search-target')
  clearTimeout(searchTargetTimer)
  searchTargetTimer = setTimeout(() => {
    el.classList.remove('is-chat-search-target')
  }, 1800)
  return true
}

export async function scrollChatMessageIntoViewWhenReady(messageId) {
  if (scrollChatMessageIntoView(messageId)) return true
  await new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 16)
  })
  return scrollChatMessageIntoView(messageId)
}
