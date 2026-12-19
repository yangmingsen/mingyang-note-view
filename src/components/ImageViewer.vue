<script setup>
import { ref, computed } from 'vue'
import { Viewer } from 'v-viewer'
import 'viewerjs/dist/viewer.css'
import Icon from './Icon.vue'

const props = defineProps({
  src: { type: String, default: '' },
  fileName: { type: String, default: '' },
})

const loaded = ref(false)
const failed = ref(false)
const displayName = computed(() => props.fileName || '图片')

function onLoad() { loaded.value = true; failed.value = false }
function onError() { failed.value = true; loaded.value = false }

// Viewer.js 配置：单图查看，保留工具栏（缩放/旋转/翻转/重置/下载），隐藏缩略图导航
const viewerOptions = {
  toolbar: {
    zoomIn: 1, zoomOut: 1, oneToOne: 1, reset: 1,
    prev: 0, play: 0, next: 0,
    rotateLeft: 1, rotateRight: 1, flipHorizontal: 1, flipVertical: 1,
  },
  navbar: false,
  title: false,
  tooltip: true,
  movable: true,
  zoomable: true,
  rotatable: true,
  scalable: true,
  transition: true,
  fullscreen: true,
  keyboard: true,
}
</script>

<template>
  <div class="image-viewer">
    <div class="image-toolbar">
      <span class="image-name" :title="displayName">{{ displayName }}</span>
      <span class="image-hint">点击查看大图，可缩放 / 旋转 / 翻转</span>
    </div>
    <div class="image-body">
      <div v-if="failed" class="image-fallback">
        <Icon name="image" :size="34" />
        <p>图片加载失败</p>
        <a v-if="src" class="btn btn-outline btn-sm" :href="src" target="_blank" rel="noopener">打开原图</a>
      </div>
      <div v-else class="image-stage" :class="{ ready: loaded }">
        <div v-if="!loaded" class="image-loading"><Icon name="cloud" :size="28" /><p>正在加载图片…</p></div>
        <Viewer :options="viewerOptions">
          <img :src="src" :alt="displayName" @load="onLoad" @error="onError" />
        </Viewer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.image-viewer {
  display: flex; flex-direction: column;
  height: 100%; min-height: 0;
  background: #fbfcfe;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.image-toolbar {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; flex: none;
  background: var(--bg-side);
  border-bottom: 1px solid var(--border);
}
.image-name { font-size: 12.5px; font-weight: 600; color: var(--text-main); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.image-hint { font-size: 11px; color: var(--text-muted); margin-left: auto; white-space: nowrap; }
.image-body { flex: 1; min-height: 0; }
.image-stage {
  position: relative; width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  background:
    linear-gradient(45deg, #f4f6fa 25%, transparent 25%),
    linear-gradient(-45deg, #f4f6fa 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #f4f6fa 75%),
    linear-gradient(-45deg, transparent 75%, #f4f6fa 75%);
  background-size: 20px 20px;
  background-position: 0 0, 0 10px, 10px -10px, -10px 0;
  padding: 24px;
  box-sizing: border-box;
}
.image-stage :deep(img) {
  max-width: 100%; max-height: 100%;
  object-fit: contain;
  display: block;
  cursor: zoom-in;
  box-shadow: 0 2px 16px rgba(0, 0, 0, 0.12);
  opacity: 0;
  transition: opacity 0.2s;
}
.image-stage.ready :deep(img) { opacity: 1; }
.image-loading {
  position: absolute; inset: 0; z-index: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--text-muted);
}
.image-loading p { margin: 0; font-size: 12px; }
.image-fallback {
  width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: #f0ad4e;
}
.image-fallback p { margin: 0; font-size: 13px; color: var(--text-main); }
</style>
