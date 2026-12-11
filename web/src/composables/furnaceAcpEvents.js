/** Session-scoped grok ACP events from the workbench socket. */

const listeners = new Set()

export function publishFurnaceAcp(event) {
  for (const listener of listeners) listener(event)
}

export function subscribeFurnaceAcp(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
