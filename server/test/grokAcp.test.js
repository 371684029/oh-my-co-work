import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { grokAcpArgv, openGrokAcp, pickGrokAuthMethod } from '../src/acp/grokAcp.js'

const FAKE = `
const readline = require('node:readline')
const rl = readline.createInterface({ input: process.stdin })
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\\n') }
let promptId = null
let hold = false
rl.on('line', (line) => {
  const msg = JSON.parse(line)
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, authMethods: [{ id: 'cached_token' }] } })
  } else if (msg.method === 'authenticate') {
    send({ jsonrpc: '2.0', id: msg.id, result: {} })
  } else if (msg.method === 'session/new') {
    send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 's1' } })
  } else if (msg.method === 'session/prompt') {
    promptId = msg.id
    const blocks = (msg.params && msg.params.prompt) || []
    const text = (blocks.find((block) => block.type === 'text') || {}).text || ''
    hold = text === 'hold'
    send({
      jsonrpc: '2.0',
      id: 90,
      method: 'session/request_permission',
      params: { options: [{ optionId: 'allow', kind: 'allow_once' }] },
    })
  } else if (msg.id === 90 && msg.result) {
    const optionId = msg.result.outcome && msg.result.outcome.optionId
    if (optionId !== 'allow') process.exit(2)
    if (hold) return
    send({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '你好' } } },
    })
    send({ jsonrpc: '2.0', id: promptId, result: { stopReason: 'end_turn' } })
  } else if (msg.method === 'session/cancel') {
    send({ jsonrpc: '2.0', id: msg.id, result: {} })
    if (hold && promptId != null) {
      send({ jsonrpc: '2.0', id: promptId, result: { stopReason: 'cancelled' } })
      promptId = null
    }
  }
})
`

test('auth prefers the token grok already stored, then an api key', () => {
  const method = pickGrokAuthMethod([
    { id: 'custom.api_key' },
    { id: 'xai.api_key' },
    { id: 'cached_token' },
  ])
  assert.equal(method.id, 'cached_token')
  assert.equal(pickGrokAuthMethod([{ id: 'openai.api_key' }]).id, 'openai.api_key')
})

test('grok argv is agent stdio without model flags', () => {
  const argv = grokAcpArgv('grok')
  assert.deepEqual(argv, { cmd: 'grok', args: ['agent', 'stdio'] })
  assert.equal(argv.args.includes('--model'), false)
  assert.equal(argv.args.includes('--always-approve'), false)
  assert.deepEqual(grokAcpArgv('grok agent stdio'), { cmd: 'grok', args: ['agent', 'stdio'] })
})

test('fake grok session streams text and auto-allows permission', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acw-acp-'))
  const script = path.join(dir, 'fake-acp.cjs')
  fs.writeFileSync(script, FAKE)
  const updates = []
  const handle = await openGrokAcp({
    command: 'grok',
    cwd: dir,
    spawnImpl: (_cmd, _args, opts) => spawn(process.execPath, [script], opts),
    onUpdate: (update) => updates.push(update),
  })
  try {
    assert.equal(handle.sessionId, 's1')
    const result = await handle.prompt({ text: 'ping' })
    assert.equal(result.stopReason, 'end_turn')
    assert.equal(updates[0]?.content?.text, '你好')
    const held = handle.prompt({ text: 'hold' })
    await new Promise((resolve) => setTimeout(resolve, 30))
    handle.cancel()
    const cancelled = await held
    assert.equal(cancelled.stopReason, 'cancelled')
    assert.equal(cancelled.cancelled, true)
  } finally {
    handle.kill()
  }
})
