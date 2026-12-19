<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import VuePdfEmbed, { usePdfDocument, usePdfSearch } from 'vue-pdf-embed'
import 'vue-pdf-embed/dist/styles/annotationLayer.css'
import 'vue-pdf-embed/dist/styles/textLayer.css'
import Icon from './Icon.vue'

const props = defineProps({
  src: { type: String, default: '' },
  fileName: { type: String, default: '' },
})

const displayName = computed(() => props.fileName || '文档.pdf')

// PDF.js 资源本地化（public/pdfjs），避免依赖 CDN；cMapPacked 默认开启，中文正常显示。
const pdfSource = computed(() => ({
  url: props.src,
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  wasmUrl: '/pdfjs/wasm/',
}))

// 用 composable 加载一次文档，doc 同时供组件渲染与搜索复用；错误/进度走回调。
const loading = ref(true)
const progress = ref(0)
const failed = ref(false)

const { doc, download: doDownload } = usePdfDocument({
  source: pdfSource,
  onProgress: (e) => {
    if (e && e.total) progress.value = Math.round((e.loaded / e.total) * 100)
  },
  onError: () => {
    failed.value = true
    loading.value = false
  },
})
const { find, findController } = usePdfSearch(doc)

const pageCount = ref(0)
const currentPage = ref(1)
// 适应宽度：以容器可用宽度渲染页面（而非固定 scale=1），页面铺满编辑区；缩放是在此基础上的倍率。
const fitWidth = ref(0)          // 容器可用宽度（px），由 ResizeObserver 计算
const zoom = ref(1)              // 相对适应宽度的倍率
const renderWidth = computed(() => fitWidth.value ? Math.round(fitWidth.value * zoom.value) : undefined)
const searchText = ref('')
const showSearch = ref(false)
const stageRef = ref(null)
const scrollRef = ref(null)
let resizeObserver = null

function measureWidth() {
  if (!scrollRef.value) return
  // 减去左右 padding(20*2) 与少量余量，避免恰好触发横向滚动
  const w = Math.max(240, scrollRef.value.clientWidth - 48)
  fitWidth.value = w
}
onMounted(() => {
  nextTick(() => {
    measureWidth()
    if (scrollRef.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureWidth)
      resizeObserver.observe(scrollRef.value)
    }
  })
})
onBeforeUnmount(() => { resizeObserver?.disconnect() })

watch(doc, (d) => {
  if (d && d.numPages) {
    pageCount.value = d.numPages
    currentPage.value = 1
    loading.value = false
    failed.value = false
    nextTick(measureWidth)
  }
})
function onRendered() { loading.value = false }

function zoomIn() { zoom.value = Math.min(3, +(zoom.value + 0.15).toFixed(2)) }
function zoomOut() { zoom.value = Math.max(0.4, +(zoom.value - 0.15).toFixed(2)) }
function resetZoom() { zoom.value = 1; nextTick(measureWidth) }
function gotoPage(n) {
  if (!pageCount.value) return
  currentPage.value = Math.min(pageCount.value, Math.max(1, Number(n) || 1))
}
function onSearch() {
  if (searchText.value) find(searchText.value)
}
function toggleFullscreen() {
  const el = stageRef.value
  if (!el) return
  if (document.fullscreenElement) document.exitFullscreen()
  else el.requestFullscreen?.()
}
function download() {
  doDownload(displayName.value)
}
</script>

<template>
  <div class="pdf-viewer">
    <div class="pdf-toolbar">
      <span class="pdf-name" :title="displayName">{{ displayName }}</span>
      <span class="pdf-hint">PDF 预览</span>
      <div class="pdf-actions">
        <button class="pdf-btn" title="搜索" @click="showSearch = !showSearch"><Icon name="search" :size="15" /></button>
        <button class="pdf-btn" title="全屏" @click="toggleFullscreen"><Icon name="monitor" :size="15" /></button>
        <button class="pdf-btn" title="下载" @click="download"><Icon name="download" :size="15" /></button>
      </div>
    </div>

    <div v-if="showSearch" class="pdf-searchbar">
      <Icon name="search" :size="14" />
      <input v-model="searchText" placeholder="在文档中查找" @keydown.enter="onSearch" />
      <button class="pdf-btn sm" @click="onSearch">查找</button>
      <button class="pdf-btn sm" @click="showSearch = false">关闭</button>
    </div>

    <div class="pdf-pager" v-if="!failed && pageCount">
      <button class="pdf-btn" :disabled="currentPage <= 1" title="上一页" @click="gotoPage(currentPage - 1)">
        <Icon name="chevron-left" :size="14" />
      </button>
      <span class="pdf-page-info">
        第 <input class="pdf-page-input" type="number" :min="1" :max="pageCount"
                  :value="currentPage" @change="gotoPage($event.target.value)" /> 页 / 共 {{ pageCount }} 页
      </span>
      <button class="pdf-btn" :disabled="currentPage >= pageCount" title="下一页" @click="gotoPage(currentPage + 1)">
        <Icon name="chevron-right" :size="14" />
      </button>
      <span class="pdf-pager-sep"></span>
      <button class="pdf-btn" title="缩小" @click="zoomOut"><Icon name="hr" :size="14" /></button>
      <button class="pdf-zoom-label" title="适应宽度 / 重置缩放" @click="resetZoom">{{ Math.round(zoom * 100) }}%</button>
      <button class="pdf-btn" title="放大" @click="zoomIn"><Icon name="plus" :size="14" /></button>
    </div>

    <div ref="stageRef" class="pdf-stage">
      <div v-if="failed" class="pdf-fallback">
        <div class="warn-icon">!</div>
        <p>PDF 加载失败</p>
        <a v-if="src" class="btn btn-outline btn-sm" :href="src" target="_blank" rel="noopener">打开原文件</a>
      </div>
      <div ref="scrollRef" class="pdf-scroll">
        <div v-if="loading" class="pdf-loading">
          <Icon name="cloud" :size="28" />
          <p>正在加载 PDF…{{ progress ? ` ${progress}%` : '' }}</p>
        </div>
        <VuePdfEmbed
          v-if="doc && renderWidth"
          ref="pdfRef"
          :source="doc"
          :page="currentPage"
          :width="renderWidth"
          :find-controller="findController"
          text-layer
          annotation-layer
          image-resources-path="/pdfjs/images/"
          @rendered="onRendered"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pdf-viewer {
  display: flex; flex-direction: column;
  height: 100%; min-height: 0;
  background: #fbfcfe;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.pdf-toolbar {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; flex: none;
  background: var(--bg-side);
  border-bottom: 1px solid var(--border);
}
.pdf-name { font-size: 12.5px; font-weight: 600; color: var(--text-main); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pdf-hint { font-size: 11px; color: var(--text-muted); }
.pdf-actions { display: flex; gap: 4px; margin-left: auto; }
.pdf-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0;
  border: 1px solid transparent; border-radius: 5px;
  background: transparent; color: var(--text-main); cursor: pointer;
}
.pdf-btn:hover:not(:disabled) { background: var(--border); }
.pdf-btn:disabled { opacity: .35; cursor: not-allowed; }
.pdf-btn.sm { width: auto; height: 24px; padding: 0 8px; font-size: 12px; }
.pdf-searchbar {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px; flex: none;
  background: var(--bg-side); border-bottom: 1px solid var(--border);
  color: var(--text-muted);
}
.pdf-searchbar input {
  flex: 1; min-width: 0; padding: 4px 8px; font-size: 12px;
  border: 1px solid var(--border); border-radius: 5px;
  background: var(--bg-main); color: var(--text-main);
}
.pdf-pager {
  display: flex; align-items: center; justify-content: center; gap: 6px;
  padding: 6px 12px; flex: none;
  background: var(--bg-side); border-bottom: 1px solid var(--border);
}
.pdf-page-info { font-size: 12px; color: var(--text-main); white-space: nowrap; }
.pdf-page-input {
  width: 40px; padding: 2px 4px; text-align: center; font-size: 12px;
  border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg-main); color: var(--text-main);
}
.pdf-pager-sep { width: 1px; height: 18px; background: var(--border); margin: 0 6px; }
.pdf-zoom-label {
  min-width: 48px; padding: 4px 6px; font-size: 12px;
  border: none; border-radius: 5px; background: transparent;
  color: var(--text-main); cursor: pointer; text-align: center;
}
.pdf-zoom-label:hover { background: var(--border); }
.pdf-stage { flex: 1; min-height: 0; background: #e9ecf1; overflow: hidden; }
.pdf-scroll {
  position: relative;
  width: 100%; height: 100%; overflow: auto;
  padding: 20px 24px; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center;
}
.pdf-scroll :deep(.vue-pdf-embed) { display: flex; flex-direction: column; align-items: center; gap: 16px; }
.pdf-scroll :deep(.vue-pdf-embed__page) {
  box-shadow: 0 2px 16px rgba(0, 0, 0, .18);
  max-width: 100%;
}
.pdf-loading {
  position: absolute; inset: 0; z-index: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--text-muted); background: #e9ecf1;
}
.pdf-loading p { margin: 0; font-size: 12px; }
.pdf-fallback {
  width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: #f0ad4e;
}
.pdf-fallback p { margin: 0; font-size: 13px; color: var(--text-main); }
.warn-icon {
  width: 34px; height: 34px; line-height: 34px; text-align: center;
  border: 2px solid currentColor; border-radius: 50%; font-weight: 700; font-size: 18px;
}
</style>
