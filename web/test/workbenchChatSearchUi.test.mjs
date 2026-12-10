import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canRunChatSearch,
  consumePendingChatScrollMessageId,
  nextChatSearchSeq,
  setPendingChatScrollMessageId,
  shouldApplyChatSearchResponse,
} from '../src/views/workbench/composables/workbenchChatSearchUi.js'
import { shouldClearActiveSessionAfterDelete, workbenchPathAfterDelete } from '../src/views/workbench/composables/sessionDeleteNavUi.js'

test('chat search seq and apply guard', () => {
  assert.equal(nextChatSearchSeq(0), 1)
  assert.equal(shouldApplyChatSearchResponse(2, 2), true)
  assert.equal(shouldApplyChatSearchResponse(1, 2), false)
  assert.equal(canRunChatSearch(' hi '), true)
  assert.equal(canRunChatSearch('  '), false)
})

test('chat search jump keeps one pending message id', () => {
  setPendingChatScrollMessageId('msg_1')
  assert.equal(consumePendingChatScrollMessageId(), 'msg_1')
  assert.equal(consumePendingChatScrollMessageId(), null)
  setPendingChatScrollMessageId('')
  assert.equal(consumePendingChatScrollMessageId(), null)
})

test('session delete navigation', () => {
  assert.equal(shouldClearActiveSessionAfterDelete('a', 'a'), true)
  assert.equal(shouldClearActiveSessionAfterDelete('a', 'b'), false)
  assert.equal(workbenchPathAfterDelete('a', 'a'), '/workbench')
  assert.equal(workbenchPathAfterDelete('a', 'b'), null)
})
