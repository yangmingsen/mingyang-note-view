<script setup>
import { ref, watch, nextTick, computed } from 'vue'
import Icon from './Icon.vue'
import { state, formatDate, showToast } from '@/utils/app'

const emit = defineEmits([
  'content-change', 'manual-save', 'star-toggle', 'trash-note',
  'tags-change', 'share-change', 'more-menu',
])

const titleRef = ref(null)
const editorRef = ref(null)
const titleText = ref('')
const showTagModal = ref(false)
const showShareModal = ref(false)
const origin = window.location.origin
const fontColor = ref('#e64545')
const highlightColor = ref('#fff3a8')

const currentNote = computed(() => state.currentNote)

watch(() => currentNote.value?.id, async () => {
  await nextTick()
  titleText.value = currentNote.value?.title || ''
  if (editorRef.value) {
    editorRef.value.innerHTML = currentNote.value?.content || ''
  }
}, { immediate: true })

function onInput() {
  emit('content-change', {
    title: titleText.value,
    content: editorRef.value?.innerHTML || '',
  })
}

function exec(cmd, value = null) {
  editorRef.value?.focus()
  document.execCommand('styleWithCSS', false, true)
  document.execCommand(cmd, false, value)
  onInput()
}

function formatBlock(tag) {
  exec('formatBlock', tag)
}

function insertLink() {
  const url = window.prompt('请输入链接地址', 'https://')
  if (url) exec('createLink', url)
}

function insertImage() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = () => {
    const file = input.files?.[0]
    if (!file) return
    if (file.size > 3 * 1024 * 1024) {
      showToast('图片大小不能超过 3MB', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => exec('insertImage', reader.result)
    reader.readAsDataURL(file)
  }
  input.click()
}

function setFontColor(e) {
  exec('foreColor', fontColor.value)
  e.target.blur()
}

function setHighlight(e) {
  exec('hiliteColor', highlightColor.value)
  e.target.blur()
}

function changeFontSize(ev) {
  const sizes = ['12px', '14px', '16px', '18px', '24px']
  exec('fontSize', sizes[ev.target.value] || '14px')
  ev.target.value = '1'
}

const saveStatusText = computed(() => {
  if (state.saveStatus === 'saving') return '保存中...'
  if (state.saveStatus === 'unsaved') return '未保存'
  return state.lastSavedAt ? `已保存 ${state.lastSavedAt}` : '已保存'
})

function openShare() {
  showShareModal.value = true
}

async function copyShare() {
  const url = `${origin}/?share=${state.shareToken}`
  try {
    await navigator.clipboard.writeText(url)
    showToast('分享链接已复制')
  } catch {
    showToast(url)
  }
}

const noteTags = computed(() => currentNote.value?.tagIds || [])

function toggleTag(tagId) {
  const next = noteTags.value.includes(tagId)
    ? noteTags.value.filter((id) => id !== tagId)
    : [...noteTags.value, tagId]
  emit('tags-change', next)
}

const shareToken = computed(() => state.shareToken || '')
</script>

<template>
  <section class="editor-pane">
    <template v-if="currentNote">
      <!-- 顶部标题栏 -->
      <div class="editor-topbar">
        <input
          ref="titleRef"
          v-model="titleText"
          class="title-input"
          placeholder="无标题笔记"
          @input="onInput"
        />
        <span class="save-status" :class="state.saveStatus">{{ saveStatusText }}</span>
        <div class="top-actions">
          <button class="btn btn-primary btn-sm save-btn" @click="emit('manual-save')">
            <Icon name="save" :size="13" /> 保存
          </button>
          <button class="icon-btn" :class="{ active: !!currentNote.starred }" title="加星"
                  @click="emit('star-toggle')">
            <Icon name="star" :size="16" :filled="!!currentNote.starred" />
          </button>
          <button class="icon-btn" title="分享" @click="openShare"><Icon name="share" :size="16" /></button>
          <button class="icon-btn" title="标签" @click="showTagModal = true"><Icon name="tag" :size="16" /></button>
          <button class="icon-btn" title="更多" @click="emit('more-menu', $event)"><Icon name="more" :size="16" /></button>
        </div>
      </div>

      <!-- 富文本工具栏 -->
      <div class="toolbar">
        <button class="tb-btn" title="撤销" @click="exec('undo')"><Icon name="undo" :size="15" /></button>
        <button class="tb-btn" title="重做" @click="exec('redo')"><Icon name="redo" :size="15" /></button>
        <button class="tb-btn" title="清除格式" @click="exec('removeFormat')"><Icon name="brush" :size="15" /></button>
        <button class="tb-btn" title="插入链接" @click="insertLink"><Icon name="link" :size="15" /></button>
        <i class="tb-sep" />

        <select class="tb-select" title="段落格式" @change="formatBlock($event.target.value)">
          <option value="p">正文</option>
          <option value="h1">标题 1</option>
          <option value="h2">标题 2</option>
          <option value="h3">标题 3</option>
        </select>
        <select class="tb-select tb-font-size" title="字号" @change="changeFontSize">
          <option value="1">14</option>
          <option value="2">12</option>
          <option value="3">16</option>
          <option value="4">18</option>
          <option value="5">24</option>
        </select>
        <i class="tb-sep" />

        <button class="tb-btn" title="加粗 Ctrl+B" @click="exec('bold')"><Icon name="bold" :size="15" /></button>
        <button class="tb-btn" title="斜体 Ctrl+I" @click="exec('italic')"><Icon name="italic" :size="15" /></button>
        <button class="tb-btn" title="下划线 Ctrl+U" @click="exec('underline')"><Icon name="underline" :size="15" /></button>
        <button class="tb-btn" title="删除线" @click="exec('strikeThrough')"><Icon name="strike" :size="15" /></button>
        <label class="tb-color" title="文字颜色">
          <Icon name="color" :size="15" />
          <input type="color" v-model="fontColor" @input="setFontColor" />
        </label>
        <label class="tb-color" title="高亮">
          <Icon name="highlighter" :size="15" />
          <input type="color" v-model="highlightColor" @input="setHighlight" />
        </label>
        <i class="tb-sep" />

        <button class="tb-btn" title="插入图片" @click="insertImage"><Icon name="image" :size="15" /></button>
        <button class="tb-btn" title="无序列表" @click="exec('insertUnorderedList')"><Icon name="list-ul" :size="15" /></button>
        <button class="tb-btn" title="有序列表" @click="exec('insertOrderedList')"><Icon name="list-ol" :size="15" /></button>
        <button class="tb-btn" title="左对齐" @click="exec('justifyLeft')"><Icon name="align-left" :size="15" /></button>
        <button class="tb-btn" title="居中" @click="exec('justifyCenter')"><Icon name="align-center" :size="15" /></button>
        <button class="tb-btn" title="右对齐" @click="exec('justifyRight')"><Icon name="align-right" :size="15" /></button>
      </div>

      <!-- 编辑区 -->
      <div class="editor-scroll" @click="editorRef?.focus()">
        <div class="editor-meta">
          <span>{{ formatDate(currentNote.updateTime, true) }}</span>
          <span v-for="tid in noteTags" :key="tid" class="meta-tag">
            # {{ state.tags.find(t => t.id === tid)?.name }}
          </span>
        </div>
        <div
          ref="editorRef"
          class="note-content"
          contenteditable="true"
          data-placeholder="在这里开始记录..."
          @input="onInput"
        />
      </div>
    </template>

    <!-- 空状态（对应有道云笔记文件夹选中无笔记时的占位） -->
    <div v-else class="editor-empty">
      <Icon name="folder-open" :size="72" />
      <p>选择一篇笔记开始阅读或编辑</p>
    </div>

    <!-- 标签弹窗 -->
    <div v-if="showTagModal" class="modal-mask" @click.self="showTagModal = false">
      <div class="modal-box">
        <div class="modal-header">
          <span>设置标签</span>
          <button class="icon-btn" @click="showTagModal = false"><Icon name="close" :size="16" /></button>
        </div>
        <div class="modal-body">
          <div class="tag-grid">
            <button v-for="tag in state.tags" :key="tag.id" class="tag-chip"
                    :class="{ active: noteTags.includes(tag.id) }" @click="toggleTag(tag.id)">
              <Icon name="tag" :size="12" /> {{ tag.name }}
              <Icon v-if="noteTags.includes(tag.id)" name="check" :size="12" />
            </button>
          </div>
          <p v-if="!state.tags.length" class="tip">暂无标签，请先在左侧"标签"中新建。</p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary" @click="showTagModal = false">完成</button>
        </div>
      </div>
    </div>

    <!-- 分享弹窗 -->
    <div v-if="showShareModal" class="modal-mask" @click.self="showShareModal = false">
      <div class="modal-box">
        <div class="modal-header">
          <span>分享笔记</span>
          <button class="icon-btn" @click="showShareModal = false"><Icon name="close" :size="16" /></button>
        </div>
        <div class="modal-body">
          <template v-if="shareToken">
            <p class="tip">任何获得链接的人都可以只读查看这篇笔记：</p>
            <div class="share-link">
              <input class="input" :value="`${origin}/?share=${shareToken}`" readonly />
              <button class="btn btn-primary btn-sm" @click="copyShare"><Icon name="copy" :size="13" /> 复制</button>
            </div>
            <button class="btn btn-danger btn-sm" style="margin-top: 12px" @click="emit('share-change', 'cancel')">
              取消分享
            </button>
          </template>
          <button v-else class="btn btn-primary" @click="emit('share-change', 'create')">
            生成分享链接
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.editor-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; background: #fff; }
.editor-topbar {
  display: flex; align-items: center; gap: 12px;
  height: 56px; padding: 0 24px;
  border-bottom: 1px solid var(--border);
}
.title-input {
  flex: 1; min-width: 0; height: 36px;
  border: none; background: transparent;
  font-size: 19px; font-weight: 600; color: var(--text-main);
}
.title-input::placeholder { color: #c4c9d2; }
.save-status { font-size: 11.5px; color: var(--text-muted); white-space: nowrap; }
.save-status.unsaved { color: #e69500; }
.save-status.saving { color: var(--primary); }
.top-actions { display: flex; align-items: center; gap: 4px; }
.save-btn { height: 28px; margin-right: 6px; }

.toolbar {
  display: flex; align-items: center; gap: 1px;
  height: 38px; padding: 0 20px;
  border-bottom: 1px solid var(--border);
  background: #fcfcfd;
  overflow-x: auto;
}
.tb-btn, .tb-color {
  width: 27px; height: 26px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 5px; color: #5c626b;
}
.tb-btn:hover, .tb-color:hover { background: var(--bg-hover); color: var(--text-main); }
.tb-sep { width: 1px; height: 16px; background: var(--border-strong); margin: 0 7px; flex: none; }
.tb-select {
  height: 25px; border: none; background: transparent;
  font-size: 12px; color: #5c626b; cursor: pointer; padding: 0 2px;
}
.tb-select:hover { background: var(--bg-hover); border-radius: 4px; }
.tb-font-size { width: 34px; }
.tb-color { position: relative; cursor: pointer; }
.tb-color input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }

.editor-scroll { flex: 1; overflow-y: auto; padding: 22px 32px 80px; }
.editor-meta { max-width: 860px; margin: 0 auto 16px; display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--text-muted); }
.meta-tag { background: #f2f5fb; color: #6284c7; padding: 2px 7px; border-radius: 4px; }
.note-content { max-width: 860px; margin: 0 auto; }

.editor-empty {
  flex: 1; display: flex; flex-direction: column;
  align-items: center; justify-content: center; color: #e0e3e9; gap: 14px;
}
.editor-empty p { margin: 0; font-size: 13px; color: var(--text-muted); }

.tag-grid { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 0; }
.tag-chip {
  display: inline-flex; align-items: center; gap: 5px;
  height: 30px; padding: 0 11px; border-radius: 6px;
  border: 1px solid var(--border-strong); font-size: 12.5px; color: var(--text-sub);
}
.tag-chip:hover { border-color: var(--primary); }
.tag-chip.active { background: var(--primary-light); border-color: var(--primary); color: var(--primary); }
.tip { font-size: 12px; color: var(--text-muted); margin: 6px 0; }
.share-link { display: flex; gap: 8px; align-items: center; }
</style>
