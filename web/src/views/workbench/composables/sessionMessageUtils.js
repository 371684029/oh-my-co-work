/** Pure session message helpers (FE-01 split from useSessionDetail.js). */

export { formatSize, fileIcon, isImageAttachment } from '../../../utils/fileMeta.js'

export function messageText(m) {
  const t = m?.content?.text
  if (t != null && String(t).length) return String(t)
  if (m?.content?.attachments?.length) return ''
  if (m?.content && typeof m.content === 'object' && !m.content.text) {
    return JSON.stringify(m.content)
  }
  return ''
}

export function adapterChoices(m) {
  return Array.isArray(m?.content?.choices) ? m.content.choices.filter(Boolean) : []
}
