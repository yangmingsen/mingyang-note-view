<script setup>
import { ref, computed, defineAsyncComponent, h, nextTick, onMounted, onBeforeUnmount } from 'vue'
import Icon from './Icon.vue'
import '@vue-office/docx/lib/index.css'
import '@vue-office/excel/lib/index.css'

const props = defineProps({
  src: { type: String, default: '' },
  fileName: { type: String, default: '' },
  // word / excel / ppt，由 NoteEditor 根据扩展名归类后传入
  kind: { type: String, default: 'word' },
})

const displayName = computed(() => props.fileName || '文档')
const kindLabel = computed(() => ({ word: 'Word', excel: 'Excel', ppt: 'PPT' }[props.kind] || 'Office'))

const rendered = ref(false)
const failed = ref(false)

// 按需加载：只有打开对应类型的笔记时才拉取对应解析引擎（docx-preview / exceljs / pptx-preview），
// 避免首屏一次性引入全部 Office 解析库导致体积暴涨。
const loading = () => h('div', { class: 'office-loading' }, [
  h(Icon, { name: 'cloud', size: 28 }),
  h('p', null, '正在加载文档…'),
])
const Docx = defineAsyncComponent({
  loader: () => import('@vue-office/docx').then(m => m.default),
  loadingComponent: loading,
  delay: 200,
})
const Excel = defineAsyncComponent({
  loader: () => import('@vue-office/excel').then(m => m.default),
  loadingComponent: loading,
  delay: 200,
})
const Pptx = defineAsyncComponent({
  loader: () => import('@vue-office/pptx').then(m => m.default),
  loadingComponent: loading,
  delay: 200,
})
const activeComp = computed(() => ({ word: Docx, excel: Excel, ppt: Pptx }[props.kind] || Docx))

function onRendered() { rendered.value = true; failed.value = false; nextTick(captureDocxFit) }
function onError() { failed.value = true; rendered.value = false }

// ---- Word 适应宽度 ----
// docx-preview 把每页渲染成固定 794px(A4) 的 <section>，不像 PDF 能按宽度重排。
// 用 CSS zoom 整体放大 section 铺满容器（zoom 影响布局，多页不会重叠；transform:scale 会导致重叠）。
const stageRef = ref(null)
const docxScale = ref(1)
let docxBaseWidth = 0
let resizeObserver = null

// 读取 section 未缩放时的原始宽度（pt→px），不受当前 zoom 影响
function baseSectionWidth(section) {
  const w = section.style.width || ''
  let m = w.match(/([\d.]+)\s*pt/i)
  if (m) return parseFloat(m[1]) * 96 / 72
  m = w.match(/([\d.]+)\s*px/i)
  if (m) return parseFloat(m[1])
  return section.getBoundingClientRect().width / (docxScale.value || 1)
}

function fitStage() {
  if (props.kind !== 'word' || !stageRef.value || !docxBaseWidth) return
  const avail = stageRef.value.clientWidth - 36 // 左右 padding 各 16px + 4px 余量
  if (avail > 0) docxScale.value = Math.max(0.5, Math.min(4, +(avail / docxBaseWidth).toFixed(3)))
}

function captureDocxFit() {
  if (props.kind !== 'word' || !stageRef.value) return
  const section = stageRef.value.querySelector('.docx-wrapper section')
  if (!section) { setTimeout(captureDocxFit, 120); return }
  docxBaseWidth = baseSectionWidth(section)
  fitStage()
}

onMounted(() => {
  nextTick(() => {
    if (stageRef.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(fitStage)
      resizeObserver.observe(stageRef.value)
    }
  })
})
onBeforeUnmount(() => { resizeObserver?.disconnect() })
</script>

<template>
  <div class="office-viewer">
    <div class="office-toolbar">
      <span class="office-name" :title="displayName">{{ displayName }}</span>
      <span class="office-tag">{{ kindLabel }} 预览</span>
      <a class="office-open" :href="src" target="_blank" rel="noopener" download title="打开 / 下载">
        <Icon name="download" :size="15" />
      </a>
    </div>
    <div class="office-body">
      <div v-if="failed" class="office-fallback">
        <Icon name="file" :size="34" />
        <p>文档预览失败，可打开原文件查看</p>
        <a v-if="src" class="btn btn-outline btn-sm" :href="src" target="_blank" rel="noopener" download>打开 / 下载</a>
      </div>
      <div v-else ref="stageRef" class="office-stage" :style="{ '--docx-zoom': docxScale }">
        <div v-if="!rendered" class="office-loading-cover"><Icon name="cloud" :size="28" /><p>正在解析文档…</p></div>
        <component
          :is="activeComp"
          :src="src"
          class="office-doc"
          @rendered="onRendered"
          @error="onError"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.office-viewer {
  display: flex; flex-direction: column;
  height: 100%; min-height: 0;
  background: #fbfcfe;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.office-toolbar {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; flex: none;
  background: var(--bg-side);
  border-bottom: 1px solid var(--border);
}
.office-name { font-size: 12.5px; font-weight: 600; color: var(--text-main); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.office-tag { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.office-open { margin-left: auto; color: var(--text-sub); display: inline-flex; padding: 2px 4px; }
.office-open:hover { color: var(--primary); }
.office-body { flex: 1; min-height: 0; }
.office-stage { position: relative; width: 100%; height: 100%; }
.office-doc { width: 100%; height: 100%; }
.office-loading-cover {
  position: absolute; inset: 0; z-index: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 8px; color: var(--text-muted); background: #fbfcfe;
}
.office-loading-cover p { margin: 0; font-size: 12px; }
.office-loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; height: 100%; color: var(--text-muted); }
.office-loading p { margin: 0; font-size: 12px; }
.office-fallback {
  width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: #f0ad4e;
}
.office-fallback p { margin: 0; font-size: 13px; color: var(--text-main); }

/* vue-office 内部渲染区默认浅色，限制滚动条与宽度避免溢出 */
.office-stage :deep(vue-office-docx),
.office-stage :deep(vue-office-excel),
.office-stage :deep(vue-office-pptx) { display: block; }
.office-stage :deep(.docx-wrapper) {
  background: #fff; padding: 16px;
  /* 适应宽度：整体放大 docx 页面铺满容器；zoom 影响布局，多页垂直排列不重叠 */
  zoom: var(--docx-zoom, 1);
}
.office-stage :deep(.docx-wrapper > section) { box-sizing: border-box; }
</style>
