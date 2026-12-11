<template>
  <form
    class="furnace-composer"
    @submit.prevent="$emit('submit')"
    @dragover.prevent
    @drop.prevent="$emit('drop', $event)"
  >
    <input
      ref="fileInputEl"
      type="file"
      multiple
      class="furnace-file-input"
      @change="$emit('file-input-change', $event)"
    />
    <p v-if="showInputTips" class="furnace-input-tips">
      <span>{{ furnaceInputTipsDescription() }}</span>
      <button type="button" :title="furnaceInputTipsTitle()" @click="$emit('dismiss-tips')">×</button>
    </p>
    <div class="furnace-compose-main">
      <textarea
        ref="composerEl"
        :value="modelValue"
        rows="3"
        :disabled="!isRunning"
        :placeholder="furnaceChatPlaceholder()"
        @input="$emit('update:modelValue', $event.target.value)"
        @keydown="$emit('composer-keydown', $event)"
        @paste="$emit('paste', $event)"
      />
      <div v-if="pendingFiles.length" class="furnace-pending">
        <span
          v-for="(f, i) in pendingFiles"
          :key="f.id || f.relPath"
          class="furnace-pending-chip"
        >
          {{ f.name }}
          <button type="button" :title="furnaceRemovePendingTitle()" @click="$emit('remove-pending', i)">
            ×
          </button>
        </span>
      </div>
      <div class="furnace-compose-bar">
        <button
          type="button"
          class="furnace-btn"
          :disabled="!isRunning || uploading || !sessionId"
          :title="furnaceAttachmentTitle()"
          @click="$emit('pick-files')"
        >
          {{ furnaceAttachmentButtonLabel(uploading) }}
        </button>
        <span v-if="uploadError" class="furnace-upload-err">{{ uploadError }}</span>
        <span class="furnace-compose-hint">{{ furnaceComposeBarHint() }}</span>
        <button type="submit" class="furnace-send" :disabled="!canSend">{{ furnaceSendLabel() }}</button>
      </div>
    </div>
  </form>
</template>

<script setup>
import { ref } from 'vue'
import {
  furnaceAttachmentButtonLabel,
  furnaceAttachmentTitle,
  furnaceChatPlaceholder,
  furnaceComposeBarHint,
  furnaceInputTipsDescription,
  furnaceInputTipsTitle,
  furnaceRemovePendingTitle,
  furnaceSendLabel,
} from '../../composables/furnaceWorkspaceCopy.js'

defineProps({
  modelValue: { type: String, default: '' },
  pendingFiles: { type: Array, default: () => [] },
  uploading: { type: Boolean, default: false },
  uploadError: { type: String, default: '' },
  isRunning: { type: Boolean, default: false },
  sessionId: { type: String, default: '' },
  showInputTips: { type: Boolean, default: false },
  canSend: { type: Boolean, default: false },
})

defineEmits([
  'update:modelValue',
  'submit',
  'file-input-change',
  'drop',
  'paste',
  'composer-keydown',
  'remove-pending',
  'pick-files',
  'dismiss-tips',
])

const fileInputEl = ref(null)
const composerEl = ref(null)

defineExpose({
  fileInput: fileInputEl,
  composerEl,
})
</script>

<style scoped>
.furnace-composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(760px, calc(100% - 48px));
  margin: 4px auto 18px;
  padding: 12px 14px 10px;
  border-radius: 22px;
  background: var(--ecw-glass-strong);
  border: 0.5px solid var(--ecw-glass-edge-strong);
  box-shadow: var(--ecw-shadow-composer);
  backdrop-filter: saturate(180%) blur(28px);
  -webkit-backdrop-filter: saturate(180%) blur(28px);
}

.furnace-input-tips {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 6px 8px 6px 12px;
  border-radius: 12px;
  background: var(--ecw-accent-soft);
  border: 0.5px solid var(--ecw-accent-mid);
  color: var(--ecw-text-2);
  font-size: 12px;
  line-height: 1.45;
}

.furnace-input-tips span {
  flex: 1;
  min-width: 0;
}

.furnace-input-tips button {
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  color: var(--ecw-text-3);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.furnace-file-input {
  display: none;
}

.furnace-compose-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.furnace-composer textarea {
  flex: 1;
  width: 100%;
  resize: none;
  border: 0;
  outline: none;
  background: transparent;
  padding: 6px 8px 2px;
  font: inherit;
  font-size: 15px;
  line-height: 1.5;
  min-height: 52px;
  color: var(--ecw-text-1);
  box-sizing: border-box;
}

.furnace-composer textarea::placeholder {
  color: var(--ecw-text-3);
}

.furnace-pending {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.furnace-pending-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 16rem;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  color: var(--ecw-text-1);
  background: var(--ecw-glass);
  border: 0.5px solid var(--ecw-glass-edge);
}

.furnace-pending-chip button {
  border: 0;
  background: transparent;
  cursor: pointer;
  color: #6e6e73;
  font-size: 14px;
  line-height: 1;
  padding: 0;
}

.furnace-compose-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.furnace-btn {
  flex: 0 0 auto;
  border: 0.5px solid var(--ecw-glass-edge);
  border-radius: 999px;
  padding: 6px 12px;
  background: var(--ecw-control-bg);
  color: var(--ecw-text-2);
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
}

.furnace-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.furnace-compose-hint,
.furnace-upload-err {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--ecw-text-3);
}

.furnace-upload-err {
  color: #ff3b30;
}

.furnace-send {
  flex: 0 0 auto;
  margin-left: auto;
  border: 0;
  border-radius: 999px;
  padding: 8px 18px;
  background: var(--ecw-accent);
  color: #fff;
  font-size: 13px;
  letter-spacing: 0.02em;
  cursor: pointer;
  box-shadow: 0 6px 16px var(--ecw-glow);
}

.furnace-send:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
