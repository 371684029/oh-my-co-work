<template>
  <aside class="furnace-buddy">
    <FurnaceAvatar size="lg" :mood="mood" :live="live" :title="title" />
    <div class="furnace-buddy-copy">
      <p class="furnace-buddy-line">{{ buddyLine }}</p>
      <p class="furnace-buddy-credit" :title="PET_COPYRIGHT">{{ PET_CREDIT_SHORT }}</p>
    </div>
  </aside>
</template>

<script setup>
import FurnaceAvatar from '../FurnaceAvatar.vue'
import { PET_COPYRIGHT, PET_CREDIT_SHORT } from '../../composables/furnacePetAtlas.js'

defineProps({
  mood: { type: String, default: '' },
  live: { type: Boolean, default: false },
  title: { type: String, default: '' },
  buddyLine: { type: String, default: '' },
})
</script>

<style scoped>
.furnace-buddy {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 8px 14px 8px 8px;
  text-align: left;
  border-radius: 22px;
  background: var(--ecw-glass);
  border: 0.5px solid var(--ecw-glass-edge);
  box-shadow: var(--ecw-shadow);
  backdrop-filter: saturate(160%) blur(18px);
}

.furnace-buddy-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.furnace-buddy-credit {
  margin: 0;
  font-size: 10px;
  line-height: 1.35;
  color: var(--ecw-text-3);
}

.furnace-buddy-line {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ecw-text-2);
}

@media (max-width: 820px) {
  .furnace-buddy {
    position: static;
    flex-direction: row;
    text-align: left;
    max-width: none;
  }
}
</style>
