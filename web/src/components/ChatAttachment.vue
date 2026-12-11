<template>
  <div
    class="file-card"
    :class="{ 'is-image': image, 'is-inverted': inverted, 'is-pending': removable }"
    role="listitem"
  >
    <button
      type="button"
      class="file-card-open"
      :aria-label="image ? previewLabel : openLabel"
      :disabled="!file.url"
      @click="onOpen"
    >
      <img v-if="image && src" class="file-card-thumb" :src="src" alt="" />
      <span v-else class="file-card-icon" aria-hidden="true">{{ fileIcon(file) }}</span>
      <span class="file-card-meta">
        <span class="file-card-name" :title="file.name">{{ file.name }}</span>
        <span class="file-card-size">{{ formatSize(file.size) }}</span>
      </span>
    </button>
    <button
      v-if="removable"
      type="button"
      class="file-card-x"
      :title="t('workbench.composer.removePending')"
      :aria-label="removeLabel"
      @click.stop="emit('remove')"
    >
      ×
    </button>
    <el-image-viewer
      v-if="previewing && src"
      :url-list="[src]"
      teleported
      hide-on-click-modal
      @close="previewing = false"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import ElMessage from 'element-plus/es/components/message/index.mjs'
import { fetchAuthedBlob } from '../api.js'
import { authedObjectUrl } from '../composables/authedObjectUrl.js'
import { t } from '../i18n/index.js'
import { fileIcon, formatSize, isImageAttachment } from '../utils/fileMeta.js'

const props = defineProps({
  file: { type: Object, required: true },
  removable: { type: Boolean, default: false },
  inverted: { type: Boolean, default: false },
})

const emit = defineEmits(['remove'])

const src = ref('')
const previewing = ref(false)
const image = computed(() => isImageAttachment(props.file) && Boolean(props.file?.url))

watch(
  () => (image.value ? props.file.url : ''),
  async (url) => {
    src.value = ''
    previewing.value = false
    if (!url) return
    try {
      src.value = await authedObjectUrl(url)
    } catch {
      src.value = ''
    }
  },
  { immediate: true },
)

const previewLabel = computed(() =>
  t('a11y.attachPreview').replace('{name}', props.file?.name || ''),
)
const openLabel = computed(() =>
  t('a11y.attachOpen').replace('{name}', props.file?.name || ''),
)
const removeLabel = computed(() =>
  t('a11y.attachRemove').replace('{name}', props.file?.name || ''),
)

function onOpen() {
  if (!props.file?.url) return
  if (image.value) {
    if (src.value) previewing.value = true
    else ElMessage.warning(t('workbench.composer.attachOpenFail'))
    return
  }
  openStoredFile()
}

async function openStoredFile() {
  try {
    const blob = await fetchAuthedBlob(props.file.url)
    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.target = '_blank'
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  } catch (e) {
    ElMessage.error(e?.message || t('workbench.composer.attachOpenFail'))
  }
}
</script>

<style scoped>
.file-card {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 6px 8px 6px 6px;
  border-radius: 12px;
  background: var(--ecw-file-card-bg);
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: inherit;
}

.file-card.is-pending {
  max-width: 240px;
}

.file-card.is-inverted {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.28);
  color: #fff;
}

.file-card:hover {
  background: var(--ecw-file-card-hover);
}

.file-card.is-inverted:hover {
  background: rgba(255, 255, 255, 0.28);
}

.file-card-open {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.file-card-open:disabled {
  cursor: default;
}

.file-card-thumb {
  width: 44px;
  height: 44px;
  object-fit: cover;
  border-radius: 8px;
  flex: 0 0 auto;
  background: rgba(15, 23, 42, 0.06);
}

.file-card-icon {
  font-size: 18px;
  line-height: 1;
  width: 28px;
  text-align: center;
  flex: 0 0 auto;
}

.file-card-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.file-card-name {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 160px;
}

.file-card-size {
  font-size: 11px;
  opacity: 0.75;
}

.file-card-x {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
  border-radius: 4px;
}

.file-card-x:hover {
  color: var(--el-color-danger, #f56c6c);
  opacity: 1;
  background: rgba(245, 108, 108, 0.08);
}
</style>
