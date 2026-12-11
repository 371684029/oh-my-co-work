/** Newline-delimited JSON-RPC 2.0 over a child process stdio. */

export function attachJsonRpc(child) {
  let buffer = ''
  let nextId = 1
  const pending = new Map()
  const notificationHandlers = new Set()
  const requestHandlers = new Set()

  function failAll(error) {
    for (const [, slot] of pending) slot.reject(error)
    pending.clear()
  }

  function handleMessage(message) {
    if (!message || typeof message !== 'object') return
    if (message.id != null && (message.result !== undefined || message.error !== undefined)) {
      const slot = pending.get(message.id)
      if (!slot) return
      pending.delete(message.id)
      if (message.error) {
        const err = new Error(message.error.message || 'ACP 请求失败')
        err.code = message.error.code
        slot.reject(err)
      } else {
        slot.resolve(message.result)
      }
      return
    }
    if (message.id != null && message.method) {
      for (const handler of requestHandlers) handler(message)
      return
    }
    if (message.method) {
      for (const handler of notificationHandlers) handler(message)
    }
  }

  child.stdout?.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    let nl = buffer.indexOf('\n')
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      nl = buffer.indexOf('\n')
      if (!line) continue
      try {
        handleMessage(JSON.parse(line))
      } catch {
        /* ignore non-json noise on stdout */
      }
    }
  })
  child.on('close', () => failAll(new Error('grok 进程已退出')))
  child.on('error', (error) => failAll(error instanceof Error ? error : new Error(String(error))))

  function send(message) {
    if (!child.stdin || child.stdin.destroyed) {
      throw new Error('grok 进程未连接')
    }
    child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  return {
    request(method, params, timeoutMs = 20000) {
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        const timer =
          timeoutMs > 0
            ? setTimeout(() => {
                pending.delete(id)
                reject(new Error(`ACP ${method} 超时`))
              }, timeoutMs)
            : null
        pending.set(id, {
          resolve: (value) => {
            if (timer) clearTimeout(timer)
            resolve(value)
          },
          reject: (error) => {
            if (timer) clearTimeout(timer)
            reject(error)
          },
        })
        try {
          send({ jsonrpc: '2.0', id, method, params })
        } catch (error) {
          clearTimeout(timer)
          pending.delete(id)
          reject(error)
        }
      })
    },
    notify(method, params) {
      send({ jsonrpc: '2.0', method, params })
    },
    respond(id, result) {
      send({ jsonrpc: '2.0', id, result })
    },
    respondError(id, message) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message } })
    },
    onNotification(handler) {
      notificationHandlers.add(handler)
      return () => notificationHandlers.delete(handler)
    },
    onRequest(handler) {
      requestHandlers.add(handler)
      return () => requestHandlers.delete(handler)
    },
  }
}
