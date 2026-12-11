import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const layoutCss = fs.readFileSync(path.join(root, 'src/components/terminal/furnaceLayout.css'), 'utf8')
const vueSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceWorkspace.vue'), 'utf8')
const headSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceWorkspaceHead.vue'), 'utf8')
const tuiDrawerSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceTuiDrawer.vue'), 'utf8')
const chatTurnsSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceChatTurns.vue'), 'utf8')
const chatComposerSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceChatComposer.vue'), 'utf8')
const chatThreadSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceChatThread.vue'), 'utf8')
const tuiSurfaceSrc = fs.readFileSync(path.join(root, 'src/components/terminal/FurnaceTuiSurface.vue'), 'utf8')
const hotkeysSrc = fs.readFileSync(
  path.join(root, 'src/components/terminal/composables/furnaceAgentHotkeys.js'),
  'utf8',
)
const viewSrc = fs.readFileSync(path.join(root, 'src/components/terminal/TerminalView.vue'), 'utf8')
const hookSrc = fs.readFileSync(path.join(root, 'src/composables/useFurnaceWorkspace.js'), 'utf8')
const presentationSrc = fs.readFileSync(
  path.join(root, 'src/composables/furnaceWorkspacePresentation.js'),
  'utf8',
)

test('打开熔炉就是 grok build 对话', () => {
  assert.match(vueSrc, /const guiEnabled = true/)
  assert.match(vueSrc, /const surface = ref\('chat'\)/)
  assert.doesNotMatch(headSrc, /role="tablist"/)
  assert.doesNotMatch(vueSrc, /FurnaceTuiSurface/)
})

test('GUI 对话区是独立滚动容器，不靠撑高整页', () => {
  assert.match(layoutCss, /\.furnace-log[\s\S]*flex:\s*1 1 0%/)
  assert.match(layoutCss, /\.furnace-log[\s\S]*overflow-y:\s*scroll/)
  assert.match(layoutCss, /\.furnace-log[\s\S]*min-height:\s*0/)
  assert.match(layoutCss, /\.furnace-log-scroll[\s\S]*min-height:\s*min-content/)
  assert.match(layoutCss, /\.furnace-chat[\s\S]*overflow:\s*hidden/)
  assert.match(vueSrc, /class="furnace-log"/)
  assert.match(chatTurnsSrc, /furnace-chat-turns/)
  assert.match(vueSrc, /furnaceLayout\.css/)
  assert.doesNotMatch(vueSrc, /furnace-tui-history/)
})

test('TUI 历史走右侧抽屉，不抢 Grok 滚轮、不垫顶栏', () => {
  assert.match(layoutCss, /\.furnace-tui \{[\s\S]*flex-direction:\s*row/)
  assert.match(layoutCss, /\.furnace-tui-stage[\s\S]*flex:\s*1 1 0%/)
  assert.match(layoutCss, /\.furnace-tui-drawer[\s\S]*overflow-y:\s*scroll/)
  assert.match(layoutCss, /\.furnace-tui-toggle[\s\S]*width:\s*22px/)
  assert.match(chatThreadSrc, /FurnaceChatTurns/)
  assert.match(vueSrc, /FurnaceChatComposer/)
  assert.match(chatComposerSrc, /class="furnace-composer"/)
  assert.match(chatTurnsSrc, /class="furnace-chat-turns"/)
  assert.match(tuiSurfaceSrc, /FurnaceTuiDrawer/)
  assert.match(tuiDrawerSrc, /class="furnace-tui-toggle"/)
  assert.match(tuiDrawerSrc, /class="furnace-tui-drawer"/)
  assert.doesNotMatch(vueSrc, /tuiHistoryOpen/)
  assert.match(vueSrc, /chatTurns/)
  assert.match(presentationSrc, /furnace\.footer\.tuiFocused/)
  assert.doesNotMatch(vueSrc, /preserve-history/)
  assert.doesNotMatch(vueSrc, /furnace-tui-history/)
  assert.doesNotMatch(viewSrc, /preserveHistory/)
  assert.doesNotMatch(viewSrc, /scrollLines/)
  assert.doesNotMatch(viewSrc, /1049/)
})

test('熔炉 Agent 快捷键只在熔炉内处理，并会 ensure-agent', () => {
  assert.match(hotkeysSrc, /isEventWithinFurnaceRoot/)
  assert.match(hotkeysSrc, /furnaceAgentFromHotkey/)
  assert.match(vueSrc, /setActiveAgent/)
  assert.match(vueSrc, /ensure-agent/)
  assert.doesNotMatch(headSrc, /furnaceAgentGrokTitle/)
})

test('TUI 仍节流解析 replay 供抽屉，并提供回到底部', () => {
  assert.match(
    hookSrc,
    /function scheduleTranscriptReplay\(\) \{\n {4}if \(transcriptThrottleTimer\) return/,
  )
  assert.match(hookSrc, /parsedTranscript/)
  assert.match(hookSrc, /function syncAssistantFromTranscript\(\) \{[\s\S]*parsedTranscript/)
  assert.match(hookSrc, /watch\(parsedTranscript/)
  assert.doesNotMatch(vueSrc, /scrollFurnaceTuiBottom/)
  assert.match(tuiSurfaceSrc, /defineExpose\(\{ scrollToBottom \}\)/)
})

test('xterm 尊重 prefs.scrollback 与 fontSize，不再强行抬到 10000', () => {
  assert.match(viewSrc, /Number\(prefs\.fontSize\) \|\| 13/)
  assert.match(viewSrc, /Number\(prefs\.scrollback\) > 0 \? Number\(prefs\.scrollback\) : 5000/)
  assert.doesNotMatch(viewSrc, /Math\.max\(10000/)
})

