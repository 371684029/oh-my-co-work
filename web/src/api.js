import { formatUserFacingError } from '@acw/shared'

const BASE = '/api'
let accessTokenPromise = null

async function accessToken({ refresh = false } = {}) {
  if (refresh || !accessTokenPromise) {
    accessTokenPromise = fetch(`${BASE}/bootstrap`, {
      method: 'POST',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: '{}',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.token) throw new Error(data.error || '无法建立本地安全连接')
        return data.token
      })
      .catch((error) => {
        accessTokenPromise = null
        throw error
      })
  }
  return accessTokenPromise
}

async function req(path, options = {}) {
  const token = await accessToken()
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-ACW-Token': token,
      ...(options.headers || {}),
    },
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(formatUserFacingError({ message: data.error, code: data.code }, res.statusText))
    if (data.code) err.code = data.code
    if (data.conflicts) err.conflicts = data.conflicts
    err.status = res.status
    throw err
  }
  return data
}

/** GET a protected file (chat attachment) with the local access token. */
export async function fetchAuthedBlob(url) {
  const token = await accessToken()
  const res = await fetch(url, { headers: { 'X-ACW-Token': token } })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || res.statusText || '无法读取附件')
  }
  return res.blob()
}

export const api = {
  health: () => req('/health'),
  notify: (payload) => req('/notify', { method: 'POST', body: JSON.stringify(payload) }),
  docs: {
    list: (sort = 'group') => req(`/docs/list?sort=${encodeURIComponent(sort)}`),
    sessionSummary: (sessionId) =>
      req(`/docs/sessions/${encodeURIComponent(sessionId)}`),
    file: (sessionId, name) =>
      req(`/docs/file?sessionId=${encodeURIComponent(sessionId)}&name=${encodeURIComponent(name)}`),
    saveAnnouncement: (sessionId, markdown) =>
      req('/docs/announcement', {
        method: 'POST',
        body: JSON.stringify({ sessionId, markdown }),
      }),
    saveJournal: (sessionId, name, markdown) =>
      req('/docs/journal', {
        method: 'POST',
        body: JSON.stringify({ sessionId, name, markdown }),
      }),
    refine: (payload) => req('/docs/refine', { method: 'POST', body: JSON.stringify(payload) }),
    refinePrompt: (sessionId, kind) => {
      const q = new URLSearchParams()
      if (sessionId) q.set('sessionId', sessionId)
      if (kind) q.set('kind', kind)
      const qs = q.toString()
      return req(`/docs/refine-prompt${qs ? `?${qs}` : ''}`)
    },
    openPath: (path) =>
      req('/docs/open-path', { method: 'POST', body: JSON.stringify({ path }) }),
    search: (q) => req(`/docs/search?q=${encodeURIComponent(q)}`),
    exportGroupUrl: (groupId) => `/docs/export?groupId=${encodeURIComponent(groupId)}`,
    /** 群文档导出为 zip 下载（fetch 带 token → blob → 触发浏览器保存） */
    downloadDocsExport: async (groupId) => {
      const token = await accessToken()
      const res = await fetch(`${BASE}/docs/export?groupId=${encodeURIComponent(groupId)}`, {
        headers: { 'X-ACW-Token': token },
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `docs-${groupId}.zip`
      a.click()
      URL.revokeObjectURL(url)
      return { ok: true }
    },
    /** 全量文档导出为 zip 下载（包含全系统群报告与节点台账） */
    downloadAllDocsExport: async () => {
      const token = await accessToken()
      const res = await fetch(`${BASE}/docs/export-all`, {
        headers: { 'X-ACW-Token': token },
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const dateStr = new Date().toISOString().slice(0, 10)
      a.download = `oh-my-co-work-all-docs-${dateStr}.zip`
      a.click()
      URL.revokeObjectURL(url)
      return { ok: true }
    },
  },

  update: {
    check: () => req('/update/check'),
    backups: () => req('/update/backups'),
    backup: () => req('/update/backup', { method: 'POST', body: '{}' }),
    restore: (filename) =>
      req('/update/restore', { method: 'POST', body: JSON.stringify({ filename }) }),
  },
  messages: {
    find: (q, sessionId) =>
      req(`/messages/search?q=${encodeURIComponent(q || '')}${
        sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''
      }`),
  },
  restoreCenter: {
    list: (sessionId) =>
      req(`/restore-center${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''}`),
  },
  diagnostics: () => req('/diagnostics'),
  system: {
    dataDir: () => req('/system/data-dir'),
    migrateDataDir: () => req('/system/migrate-data-dir', { method: 'POST', body: '{}' }),
  },
  agentRegistry: {
    list: () => req('/agent-registry'),
    parseProfiles: () => req('/agent-registry/parse-profiles'),
    parseSamples: (agentId) =>
      req(`/agent-registry/parse-samples?agentId=${encodeURIComponent(agentId || 'generic-cli')}`),
    recordParseSample: (body) =>
      req('/agent-registry/parse-samples', { method: 'POST', body: JSON.stringify(body || {}) }),
  },
  members: {
    list: () => req('/members'),
    create: (body) => req('/members', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, body) =>
      req(`/members/${id}`, { method: 'PATCH', body: JSON.stringify(body || {}) }),
    clone: (id, body) => req(`/members/${id}/clone`, { method: 'POST', body: JSON.stringify(body || {}) }),
    remove: (id) => req(`/members/${id}`, { method: 'DELETE' }),
    restoreRefine: (id, { force = false, manifestId = '' } = {}) =>
      req(`/members/${id}/refine/restore`, {
        method: 'POST',
        body: JSON.stringify({ force: !!force, manifestId: manifestId || undefined }),
      }),
    refinePlan: (body) =>
      req('/members/refine/plan', { method: 'POST', body: JSON.stringify(body || {}) }),
    verify: (id, body) =>
      req(`/members/${id}/verify`, { method: 'POST', body: JSON.stringify(body || {}) }),
    refineVerifyPrompt: (id, { target, sessionId } = {}) => {
      const q = new URLSearchParams()
      if (target) q.set('target', target)
      if (sessionId) q.set('sessionId', sessionId)
      const qs = q.toString()
      return req(`/members/${id}/refine/verify-prompt${qs ? `?${qs}` : ''}`)
    },
    startSession: (id, body) =>
      req(`/members/${id}/sessions`, { method: 'POST', body: JSON.stringify(body || {}) }),
    exportTemplate: (id) => req(`/members/${id}/export-template`),
  },
  groups: {
    list: () => req('/groups'),
    create: (body) => req('/groups', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, body) =>
      req(`/groups/${id}`, { method: 'PATCH', body: JSON.stringify(body || {}) }),
    clone: (id, body) => req(`/groups/${id}/clone`, { method: 'POST', body: JSON.stringify(body || {}) }),
    remove: (id) => req(`/groups/${id}`, { method: 'DELETE' }),
    startSession: (id, body) =>
      req(`/groups/${id}/sessions`, { method: 'POST', body: JSON.stringify(body || {}) }),
    exportTemplate: (id) => req(`/groups/${id}/export-template`),
  },
  templates: {
    import: (pack, { onConflict = 'rename', vars = null } = {}) =>
      req('/templates/import', {
        method: 'POST',
        body: JSON.stringify({ pack, onConflict, vars }),
      }),
    listBuiltin: () => req('/templates/builtin'),
    applyBuiltin: (id, body = {}) =>
      req(`/templates/builtin/${encodeURIComponent(id)}/apply`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },
  usageStats: () => req('/usage-stats'),
  sessions: {
    list: (status) => req(status ? `/sessions?status=${status}` : '/sessions'),
    get: (id) => req(`/sessions/${id}`),
    timeline: (id, category = 'all') =>
      req(
        `/sessions/${id}/timeline?category=${encodeURIComponent(category)}`,
      ),
    rename: (id, title) => req(`/sessions/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
    pin: (id, pinned = true) =>
      req(`/sessions/${id}/pin`, { method: 'POST', body: JSON.stringify({ pinned: !!pinned }) }),
    remove: (id) => req(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    archive: (id, body = {}) =>
      req(`/sessions/${id}/archive`, { method: 'POST', body: JSON.stringify(body) }),
    /** 恢复：仍在本会话，可无限归档 */
    unarchive: (id) => req(`/sessions/${id}/unarchive`, { method: 'POST', body: '{}' }),
    terminals: (id) => req(`/sessions/${id}/terminals`),
    killTerminal: (id, terminalId) =>
      req(`/sessions/${id}/terminals/${terminalId}/kill`, {
        method: 'POST',
        body: '{}',
      }),
    closeFurnace: (id) => req(`/sessions/${id}/furnace/close`, { method: 'POST', body: '{}' }),
    reopenFurnace: (id, body = {}) =>
      req(`/sessions/${id}/furnace/reopen`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }),
    downloadTerminalLog: async (id, terminalId) => {
      const token = await accessToken()
      const res = await fetch(`${BASE}/sessions/${id}/terminals/${terminalId}/log`, {
        headers: { 'X-ACW-Token': token },
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || res.statusText)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `terminal_${terminalId}.log`
      a.click()
      URL.revokeObjectURL(url)
    },
    /** 从节点重开：统一追加克隆；{ nodeInstanceId } 或 { stepIndex } */
    restartFromNode: (id, body) =>
      req(`/sessions/${id}/restart-from-node`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }),
    downloadAudit: async (sessionId) => {
      const token = await accessToken()
      const res = await fetch(`${BASE}/sessions/${encodeURIComponent(sessionId)}/audit-export`, {
        headers: { 'X-ACW-Token': token },
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `audit-${sessionId}.md`
      a.click()
      URL.revokeObjectURL(url)
    },
    terminalLogPreview: (sessionId, terminalId) =>
      req(
        `/sessions/${sessionId}/terminals/${terminalId}/log?format=json`,
      ),
    previewStepRevert: (sessionId, nodeId) =>
      req(`/sessions/${sessionId}/nodes/${nodeId}/step-revert/preview`),
    applyStepRevert: (sessionId, nodeId, { force = false } = {}) =>
      req(`/sessions/${sessionId}/nodes/${nodeId}/step-revert`, {
        method: 'POST',
        body: JSON.stringify({ force }),
      }),
    message: (id, text, attachments = []) =>
      req(`/sessions/${id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text, attachments }),
      }),
    gate: (id, body) => req(`/sessions/${id}/gate`, { method: 'POST', body: JSON.stringify(body) }),
    announcement: (id) => req(`/sessions/${id}/announcement`),
    refreshAnnouncement: (id, body) =>
      req(`/sessions/${id}/announcement/refresh`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }),
    /** 系统默认程序打开 ANNOUNCEMENT.md */
    openAnnouncement: (id) =>
      req(`/sessions/${id}/announcement/open`, {
        method: 'POST',
        body: '{}',
      }),
    /** 会话备注（不覆盖自动进度） */
    saveNotes: (id, notes) =>
      req(`/sessions/${id}/notes`, {
        method: 'PUT',
        body: JSON.stringify({ notes: notes ?? '' }),
      }),
    uploadFiles: async (id, fileList) => {
      const fd = new FormData()
      for (const f of fileList) fd.append('files', f)
      const token = await accessToken()
      const res = await fetch(`${BASE}/sessions/${id}/files`, {
        method: 'POST',
        headers: { 'X-ACW-Token': token },
        body: fd,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || res.statusText)
      return data
    },
    uploadFurnaceFiles: async (id, fileList) => {
      const fd = new FormData()
      for (const f of fileList) fd.append('files', f)
      const token = await accessToken()
      const res = await fetch(`${BASE}/sessions/${id}/furnace-files`, {
        method: 'POST',
        headers: { 'X-ACW-Token': token },
        body: fd,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || res.statusText)
      return data
    },
  },
  support: () => req('/support'),
  about: () => req('/about'),
  runtime: () => req('/runtime'),
  heartbeat: () => req('/heartbeat', { method: 'POST', body: '{}' }),
  clientGone: () => req('/client-gone', { method: 'POST', body: '{}' }),
  shutdown: () => req('/shutdown', { method: 'POST', body: '{}' }),
  grok: {
    status: () => req('/grok/status'),
  },
  furnace: {
    focus: () => req('/furnace/focus'),
    setFocus: (body) =>
      req('/furnace/focus', { method: 'POST', body: JSON.stringify(body || {}) }),
    skills: () => req('/furnace/skills'),
    syncSkills: (body) =>
      req('/furnace/skills/sync', { method: 'POST', body: JSON.stringify(body || {}) }),
    prepare: (body) =>
      req('/furnace/prepare', { method: 'POST', body: JSON.stringify(body || {}) }),
  },
  appSettings: {
    get: () => req('/settings/app'),
    update: (body) =>
      req('/settings/app', { method: 'PATCH', body: JSON.stringify(body || {}) }),
    purgeDemo: () => req('/settings/purge-demo', { method: 'POST', body: '{}' }),
  },
  notificationInbox: {
    list: ({ unread = false, limit = 200 } = {}) =>
      req(`/notification/inbox?${unread ? 'unread=1&' : ''}limit=${Number(limit) || 200}`),
    record: (item) => req('/notification/inbox', { method: 'POST', body: JSON.stringify(item || {}) }),
    read: (body) =>
      req('/notification/inbox/read', { method: 'POST', body: JSON.stringify(body || {}) }),
    clear: () => req('/notification/inbox/clear', { method: 'POST', body: '{}' }),
  },
  resources: {
    list: () => req('/resources'),
    release: (sessionIds = []) =>
      req('/resources/release', {
        method: 'POST',
        body: JSON.stringify({ sessionIds }),
      }),
  },
  backup: Object.assign(
    (format) => req('/backup', { method: 'POST', body: JSON.stringify(format ? { format } : {}) }),
    {
      create: (format) => req('/backup', { method: 'POST', body: JSON.stringify(format ? { format } : {}) }),
      import: async (file) => {
        const token = await accessToken()
        const res = await fetch(`${BASE}/backup/import`, {
          method: 'POST',
          headers: { 'X-ACW-Token': token, 'Content-Type': 'application/octet-stream' },
          body: file,
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || res.statusText)
        return data
      },
      download: async (filename) => {
        const token = await accessToken()
        const query = filename ? `?filename=${encodeURIComponent(filename)}` : ''
        const res = await fetch(`${BASE}/backup/download${query}`, {
          headers: { 'X-ACW-Token': token },
        })
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename || `acw-backup-${new Date().toISOString().slice(0, 10)}.zip`
        a.click()
        URL.revokeObjectURL(url)
        return { ok: true }
      },
    },
  ),


  slashCommands: {
    list: () => req('/slash-commands'),
    save: (commands) =>
      req('/slash-commands', { method: 'PUT', body: JSON.stringify({ commands }) }),
    run: (id, body) =>
      req(`/slash-commands/${id}/run`, {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }),
  },
  /** 本机路径浏览（设置里选文件夹 / 脚本文件） */
  fs: {
    roots: () => req('/fs/roots'),
    list: (dirPath, { mode = 'all', extensions = [] } = {}) => {
      const q = new URLSearchParams()
      q.set('path', dirPath || '')
      q.set('mode', mode)
      if (extensions?.length) q.set('ext', extensions.join(','))
      return req(`/fs/list?${q.toString()}`)
    },
    stat: (p) => req(`/fs/stat?path=${encodeURIComponent(p || '')}`),
  },
}

export function connectSessionWs(sessionId, onEvent, { onOpen, onStatus } = {}) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  let socket = null
  let reconnectTimer = null
  let stopped = false
  let attempt = 0

  const client = {
    get readyState() {
      return socket?.readyState ?? WebSocket.CONNECTING
    },
    send(data) {
      if (socket?.readyState !== WebSocket.OPEN) return false
      socket.send(data)
      return true
    },
    close() {
      stopped = true
      window.clearTimeout(reconnectTimer)
      reconnectTimer = null
      socket?.close()
      socket = null
    },
  }

  async function connect() {
    try {
      const token = await accessToken({ refresh: attempt > 0 })
      if (stopped) return
      const query = new URLSearchParams({ sessionId, token })
      socket = new WebSocket(`${proto}://${location.host}/ws?${query}`)
      onStatus?.('connecting')
      socket.onopen = () => {
        attempt = 0
        onStatus?.('open')
        onOpen?.(client)
      }
      socket.onmessage = (ev) => {
        try {
          onEvent(JSON.parse(ev.data))
        } catch {
          /* ignore malformed server event */
        }
      }
      socket.onerror = () => onStatus?.('error')
      socket.onclose = () => {
        socket = null
        if (stopped) return
        onStatus?.('closed')
        const delay = Math.min(5000, 300 * 2 ** Math.min(attempt++, 4))
        reconnectTimer = window.setTimeout(connect, delay)
      }
    } catch {
      if (stopped) return
      onStatus?.('error')
      const delay = Math.min(5000, 300 * 2 ** Math.min(attempt++, 4))
      reconnectTimer = window.setTimeout(connect, delay)
    }
  }

  connect()
  return client
}
