<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import Icon from './Icon.vue'

const props = defineProps({
  show: { type: Boolean, default: false },
  modelValue: { type: String, default: '' },
  results: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  activeIndex: { type: Number, default: -1 },
  error: { type: String, default: '' },
  folderNames: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue', 'close', 'select', 'hover', 'move'])

const inputRef = ref(null)

watch(() => props.show, (show) => {
  if (!show) return
  nextTick(() => {
    inputRef.value?.focus()
    inputRef.value?.select()
  })
})

const typeMeta = {
  rich_text: { label: '文档', icon: 'file-text', cls: 'rich' },
  markdown: { label: 'Markdown', icon: 'code', cls: 'md' },
  mindmap: { label: '脑图', icon: 'mindmap', cls: 'mindmap' },
  whiteboard: { label: '白板', icon: 'whiteboard', cls: 'whiteboard' },
  sheet: { label: '表格', icon: 'table', cls: 'sheet' },
  file: { label: '文件', icon: 'attachment', cls: 'file' },
}

function meta(type) {
  return typeMeta[type] || typeMeta.rich_text
}

function folderName(id) {
  if (!id || id === '0') return '根目录'
  return props.folderNames[id] || '文件夹'
}

function formatTime(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const hasQuery = computed(() => props.modelValue.trim().length > 0)
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="gs-mask" @click.self="emit('close')">
      <div class="gs-dialog">
        <div class="gs-input-row">
          <Icon name="search" :size="17" class="gs-search-icon" />
          <input
            ref="inputRef"
            :value="modelValue"
            class="gs-input"
            placeholder="搜索标题、正文、脑图、表格、文件…"
            autocomplete="off"
            spellcheck="false"
            @input="emit('update:modelValue', $event.target.value)"
            @keydown.down.prevent.stop="emit('move', 1)"
            @keydown.up.prevent.stop="emit('move', -1)"
            @keydown.enter.prevent.stop="emit('move', 0)"
            @keydown.esc.prevent.stop="emit('close')"
          />
          <kbd class="gs-kbd">Esc</kbd>
        </div>

        <div class="gs-hints">
          <span><kbd>↑</kbd><kbd>↓</kbd> 切换</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Ctrl</kbd> + <kbd>K</kbd> 随时唤起</span>
        </div>

        <div class="gs-results">
          <div v-if="loading" class="gs-empty">搜索中…</div>
          <div v-else-if="error" class="gs-empty gs-error">{{ error }}</div>
          <div v-else-if="!hasQuery" class="gs-empty">输入关键词，搜索当前账号下的全部笔记</div>
          <div v-else-if="!results.length" class="gs-empty">没有找到匹配的笔记</div>

          <button
            v-for="(item, index) in results"
            v-else
            :key="item.noteId"
            class="gs-item"
            :class="{ active: index === activeIndex }"
            @click="emit('select', item)"
            @mouseenter="emit('hover', index)"
          >
            <div class="gs-item-top">
              <span class="gs-type" :class="'gs-type-' + meta(item.noteType).cls">
                <Icon :name="meta(item.noteType).icon" :size="12" />
                {{ meta(item.noteType).label }}
              </span>
              <span class="gs-title" v-html="item.highlightTitle || item.title"></span>
              <span class="gs-id">#{{ String(item.noteId || '').slice(-6) }}</span>
            </div>
            <div v-if="item.snippet" class="gs-snippet" v-html="item.snippet"></div>
            <div class="gs-meta">
              <span>{{ folderName(item.folderId) }}</span>
              <span v-if="formatTime(item.updateTime)">· {{ formatTime(item.updateTime) }}</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.gs-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(31, 35, 41, 0.28);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 10vh;
}
.gs-dialog {
  width: min(680px, calc(100vw - 32px));
  background: #fff;
  border: 1px solid #eceef2;
  border-radius: 14px;
  box-shadow: 0 18px 50px rgba(24, 28, 35, 0.16);
  overflow: hidden;
}
.gs-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px 12px;
  background: #fff;
  border-bottom: 1px solid #f1f2f4;
}
.gs-search-icon { color: #3478f6; flex: none; }
.gs-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #1f2329;
  font-size: 15px;
  line-height: 24px;
}
.gs-input::placeholder { color: #a1a6ad; }
.gs-kbd, .gs-hints kbd {
  display: inline-block;
  border: 1px solid #e5e7eb;
  background: #f7f8fa;
  border-radius: 5px;
  padding: 1px 6px;
  font-size: 11px;
  color: #8a9099;
  font-family: inherit;
}
.gs-hints {
  display: flex;
  justify-content: center;
  gap: 14px;
  padding: 8px 16px;
  background: #f7f8fa;
  color: #98a0aa;
  font-size: 11px;
  border-bottom: 1px solid #eef0f3;
}
.gs-results {
  min-height: 120px;
  max-height: min(56vh, 520px);
  overflow-y: auto;
  padding: 8px;
  background: #fff;
}
.gs-empty { padding: 34px 16px; text-align: center; color: #a1a6ad; font-size: 13px; }
.gs-error { color: #d93025; }
.gs-item {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
  color: #1f2329;
}
.gs-item:hover, .gs-item.active { background: #f2f6ff; border-color: #dce8ff; }
.gs-item-top { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gs-type {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
  font-size: 10px;
  line-height: 17px;
  padding: 0 6px;
  border-radius: 4px;
  color: #fff;
  background: #3478f6;
}
.gs-type-rich { background: #3478f6; }
.gs-type-md { background: #6b5bd2; }
.gs-type-mindmap { background: #e8912d; }
.gs-type-whiteboard { background: #7a8a99; }
.gs-type-sheet { background: #2eaa6d; }
.gs-type-file { background: #8a63c8; }
.gs-title { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gs-id { flex: none; color: #a1a6ad; font-size: 11px; }
.gs-snippet {
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.55;
  color: #646a73;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.gs-snippet :deep(mark), .gs-title :deep(mark) {
  background: #fff1a8;
  color: #b26a00;
  border-radius: 2px;
  padding: 0 1px;
}
.gs-meta { margin-top: 5px; font-size: 11px; color: #a1a6ad; }
</style>
