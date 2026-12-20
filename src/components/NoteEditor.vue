<script setup>
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue'
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import Icon from './Icon.vue'
import CodeViewer from './CodeViewer.vue'
import ImageViewer from './ImageViewer.vue'
import PdfViewer from './PdfViewer.vue'
import OfficeViewer from './OfficeViewer.vue'
import MindMapEditor from './MindMapEditor.vue'
import WhiteboardEditor from './WhiteboardEditor.vue'
import SheetEditor from './SheetEditor.vue'
import ColorPickerPopover from './ColorPickerPopover.vue'
import { api } from '@/api'
import { apiUrl, expandApiUrls, collapseApiUrls } from '@/api/request'
import { state, formatDate, showToast } from '@/utils/app'
import { fileCategory } from '@/utils/fileIcon'
import { pdfPreviewMaxMB, officePreviewMaxMB } from '@/config/systemConfig'

const emit = defineEmits([
  'content-change', 'file-change', 'manual-save', 'star-toggle', 'trash-note',
  'tags-change', 'share-change', 'more-menu',
])

const titleRef = ref(null)
const editorRef = ref(null)
const mdWrapRef = ref(null)
const titleText = ref('')
const mdText = ref('') // Markdown 源码
const mindmapText = ref('') // 脑图 JSON（simple-mind-map 全量数据）
const whiteboardText = ref('') // 白板 JSON（Excalidraw 场景）
const sheetText = ref('') // 表格 JSON（Univer 工作簿快照）
let loadingNote = false // 切换笔记时不触发自动保存
const showTagModal = ref(false)
const showShareModal = ref(false)
const origin = window.location.origin
const fontColor = ref('#e64545')
const highlightColor = ref('#fff3a8')

// 工具栏浮层：'' | 'fore'（文字颜色） | 'back'（高亮） | 'insert'（插入菜单）
const activePopover = ref('')
const showTableGrid = ref(false)
const GRID_SIZE = 8
const tableHover = ref({ r: 0, c: 0 })
const gridCells = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => ({
  k: i,
  r: Math.floor(i / GRID_SIZE) + 1,
  c: (i % GRID_SIZE) + 1,
}))

// 单文件大小上限与后端保持一致（20MB）
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

// md-editor-v3 工具栏：保留组件完整能力（格式/插入/撤销/目录/预览/分屏/主题/全屏/保存等）
const mdToolbars = [
  'bold', 'underline', 'italic', 'strikeThrough', '-',
  'title', 'sub', 'sup', 'quote', 'unorderedList', 'orderedList', 'task', '-',
  'codeRow', 'code', 'link', 'image', 'table', 'mermaid', 'katex', '-',
  'revoke', 'next', 'save', '=',
  'prettier', 'pageFullscreen', 'fullscreen', 'preview', 'previewOnly', 'htmlPreview', 'catalog',
]

const currentNote = computed(() => state.currentNote)
const noteType = computed(() => currentNote.value?.noteType || 'rich_text')
const fileUrl = computed(() => currentNote.value?.fileId
  ? apiUrl(`/files/${encodeURIComponent(currentNote.value.fileId)}`) : '')
// 图片类型笔记走 ImageViewer，不走文本探测
const isImageNote = computed(() => noteType.value === 'file'
  && fileCategory(currentNote.value?.fileName || currentNote.value?.title || '') === 'image')

// PDF 类型笔记走 PdfViewer；超过系统参数上限（默认 50MB）时不预览，只给下载入口。
const isPdfNote = computed(() => noteType.value === 'file'
  && fileCategory(currentNote.value?.fileName || currentNote.value?.title || '') === 'pdf')
const pdfMaxBytes = computed(() => pdfPreviewMaxMB() * 1024 * 1024)
const pdfTooLarge = computed(() => {
  const size = Number(currentNote.value?.fileSize || 0)
  return size > 0 && size > pdfMaxBytes.value
})
const pdfLimitMB = computed(() => pdfPreviewMaxMB())

// Office 类型笔记（docx/xlsx/xls/pptx）走 OfficeViewer；老格式 doc/ppt 纯前端不支持，只给下载入口。
// 超过系统参数上限（默认 50MB）同样不预览，只给下载入口。
const officeCategory = computed(() => noteType.value === 'file'
  ? fileCategory(currentNote.value?.fileName || currentNote.value?.title || '') : '')
const officeKind = computed(() => ({ word: 'word', excel: 'excel', ppt: 'ppt' }[officeCategory.value] || ''))
// 老格式不支持在线预览：doc（非 docx）、ppt（非 pptx）、xls（BIFF 二进制，exceljs 底层不支持，会报 zip 错误）
const officeUnsupported = computed(() => {
  if (noteType.value !== 'file') return false
  const ext = String(currentNote.value?.fileName || currentNote.value?.title || '').toLowerCase().split('.').pop()
  return ext === 'doc' || ext === 'ppt' || ext === 'xls'
})
const isOfficeNote = computed(() => !!officeKind.value && !officeUnsupported.value)
const officeMaxBytes = computed(() => officePreviewMaxMB() * 1024 * 1024)
const officeTooLarge = computed(() => {
  const size = Number(currentNote.value?.fileSize || 0)
  return size > 0 && size > officeMaxBytes.value
})
const officeLimitMB = computed(() => officePreviewMaxMB())

// file 类型笔记的文本预览：null=尚未加载/不支持，对象={text:true,...}
const textPreview = ref(null)
const textLoading = ref(false)
async function loadTextPreview() {
  const note = currentNote.value
  if (!note || note.noteType !== 'file' || !note.fileId || isImageNote.value || isPdfNote.value || officeKind.value) { textPreview.value = null; return }
  textLoading.value = true
  textPreview.value = null
  try {
    const res = await api.fileTextPreview(note.fileId, note.fileName || note.title || '')
    textPreview.value = res?.text ? res : null
  } catch (_) {
    textPreview.value = null
  } finally {
    textLoading.value = false
  }
}
// 上传时带上业务归属，后端会写入 t_file_resource
function uploadCtx(bizType) {
  return { bizType, bizId: currentNote.value?.id }
}

/* ===== 选区记忆：点击工具栏/弹层后仍能把内容插到原来的光标位置 ===== */
let savedRange = null

// 打开 Markdown 笔记默认进入「仅预览」模式（像阅读一样）；顶部栏「编辑」按钮可切回编辑模式。
// 组件的 previewOnly 状态未在实例上暴露，改为点击工具栏「仅预览」按钮 toggle；带重试等待组件挂载完成。
const mdIsPreviewOnly = ref(false)

// 找到工具栏「仅预览」按钮（title 随语言，中文环境下为「仅预览」）
function findMdPreviewBtn() {
  const root = mdWrapRef.value
  if (!root) return null
  return root.querySelector('.md-editor-toolbar-item[title="仅预览"]')
    || root.querySelector('.md-editor-toolbar-item[title="Preview only"]')
}

function enterMdPreviewOnly(tries = 8) {
  if (noteType.value !== 'markdown') return
  const btn = findMdPreviewBtn()
  if (btn) {
    // active 表示当前已是仅预览；未 active 则点击一次进入
    if (!btn.classList.contains('md-editor-toolbar-active')) btn.click()
    mdIsPreviewOnly.value = true
    return
  }
  if (tries > 0) setTimeout(() => enterMdPreviewOnly(tries - 1), 60)
}

// 从「仅预览」切回编辑模式：点击工具栏「仅预览」按钮 toggle 掉 active
function enterMdEdit(tries = 8) {
  if (noteType.value !== 'markdown') return
  const btn = findMdPreviewBtn()
  if (btn) {
    if (btn.classList.contains('md-editor-toolbar-active')) btn.click()
    mdIsPreviewOnly.value = false
    return
  }
  if (tries > 0) setTimeout(() => enterMdEdit(tries - 1), 60)
}

// 用户手动点 md-editor-v3 工具栏切换预览/编辑时，同步「编辑」按钮的显示状态
function syncMdPreviewState() {
  if (noteType.value !== 'markdown') return
  nextTick(() => {
    const btn = findMdPreviewBtn()
    if (btn) mdIsPreviewOnly.value = btn.classList.contains('md-editor-toolbar-active')
  })
}

watch(() => currentNote.value?.id, async () => {
  loadingNote = true
  await nextTick()
  savedRange = null
  activePopover.value = ''
  showTableGrid.value = false
  titleText.value = currentNote.value?.title || ''
  const content = expandApiUrls(currentNote.value?.content || '')
  mdText.value = noteType.value === 'markdown' ? content : ''
  mindmapText.value = noteType.value === 'mindmap' ? (currentNote.value?.content || '') : ''
  whiteboardText.value = noteType.value === 'whiteboard' ? (currentNote.value?.content || '') : ''
  sheetText.value = noteType.value === 'sheet' ? (currentNote.value?.content || '') : ''
  if (noteType.value === 'rich_text' && editorRef.value) {
    editorRef.value.innerHTML = content
  }
  await nextTick()
  loadingNote = false
  if (noteType.value === 'markdown') enterMdPreviewOnly()
  if (noteType.value === 'file') loadTextPreview()
}, { immediate: true })

// Markdown 内容随 v-model 变化进入自动保存链路
watch(mdText, () => {
  if (!loadingNote && noteType.value === 'markdown') onInput()
})

// 脑图画布数据变化（MindMapEditor 触发 update:modelValue）进入同一条自动保存链路
watch(mindmapText, () => {
  if (!loadingNote && noteType.value === 'mindmap') onInput()
})

// 白板场景变化走同一条自动保存链路
watch(whiteboardText, () => {
  if (!loadingNote && noteType.value === 'whiteboard') onInput()
})

// 表格工作簿变化走同一条自动保存链路
watch(sheetText, () => {
  if (!loadingNote && noteType.value === 'sheet') onInput()
})

function saveSelection() {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || !editorRef.value) return
  const range = sel.getRangeAt(0)
  if (editorRef.value.contains(range.commonAncestorContainer)) {
    savedRange = range.cloneRange()
  }
}

function restoreSelection() {
  if (!editorRef.value) return
  editorRef.value.focus()
  if (savedRange) {
    try {
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(savedRange)
    } catch {
      /* 选区失效时忽略，直接在当前光标处插入 */
    }
  }
}

function onInput() {
  const type = noteType.value
  const raw = type === 'markdown'
    ? mdText.value
    : type === 'mindmap'
      ? mindmapText.value
      : type === 'whiteboard'
        ? whiteboardText.value
        : type === 'sheet'
          ? sheetText.value
          : type === 'file' ? '' : (editorRef.value?.innerHTML || '')
  // 展示/编辑态是完整 URL，存库前收敛回相对路径，保持正文与 API 域名解耦
  const content = collapseApiUrls(raw)
  emit('content-change', { title: titleText.value, content, noteType: type })
}

// 兜底粘贴处理：若编辑器内置上传未接管，则在这里上传并插入 Markdown 图片语法
function onMdPaste(e) {
  if (e.defaultPrevented) return // 编辑器已处理
  const items = e.clipboardData?.items
  if (!items) return
  const files = []
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  if (!files.length) return
  e.preventDefault()
  const textarea = document.querySelector('.md-wrap textarea')
  const start = textarea?.selectionStart ?? mdText.value.length
  const end = textarea?.selectionEnd ?? mdText.value.length
  Promise.all(files.map(async (file) => {
    try {
      const res = await api.uploadFile(file, uploadCtx('markdown_image'))
      return `![](${apiUrl(`/files/${encodeURIComponent(res.fileId)}`)})`
    } catch (err) {
      showToast('图片上传失败：' + (err.message || '未知错误'), 'error')
      return ''
    }
  })).then((lines) => {
    const insert = lines.filter(Boolean).join('\n')
    if (!insert) return
    const before = mdText.value.slice(0, start)
    const after = mdText.value.slice(end)
    const prefix = start > 0 && !before.endsWith('\n') ? '\n' : ''
    const suffix = after && !after.startsWith('\n') ? '\n' : ''
    mdText.value = before + prefix + insert + suffix + after
    showToast('图片已插入')
  })
}

// md-editor-v3 的图片上传回调（onUploadImg）：粘贴/拖拽/工具栏选图都走文件服务器。
// 新签名为 (files, callback)，callback 接收 {url, alt, title}[] 后由编辑器自动插入。
async function onMdUploadImage(files, callback) {
  const inserted = []
  for (const file of files || []) {
    if (!file.type?.startsWith('image/')) continue
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('图片大小不能超过 20MB', 'error')
      continue
    }
    showToast('图片上传中…')
    try {
      const res = await api.uploadFile(file, uploadCtx('markdown_image'))
      const url = apiUrl(`/files/${encodeURIComponent(res.fileId)}`)
      inserted.push({ url, alt: file.name, title: file.name })
    } catch (e) {
      showToast('图片上传失败：' + (e.message || '未知错误'), 'error')
    }
  }
  if (inserted.length) {
    callback?.(inserted)
    showToast('图片已插入')
  }
}

// md-editor-v3 工具栏「保存」按钮：(text, htmlPromise) → 触发与页面保存按钮一致的手动保存
function onMdSave() {
  emit('manual-save')
}

function exec(cmd, value = null) {
  restoreSelection()
  document.execCommand('styleWithCSS', false, true)
  document.execCommand(cmd, false, value)
  saveSelection()
  onInput()
}

function formatBlock(tag) {
  exec('formatBlock', tag)
}

function togglePopover(name) {
  saveSelection()
  activePopover.value = activePopover.value === name ? '' : name
  if (name === 'insert') showTableGrid.value = false
  tableHover.value = { r: 0, c: 0 }
}

function closePopover() {
  activePopover.value = ''
  showTableGrid.value = false
}

/* ===== 文字颜色 / 高亮：仿有道云取色面板 ===== */
function applyForeColor(color) {
  fontColor.value = color
  closePopover()
  exec('foreColor', color)
}

function applyBackColor(color) {
  highlightColor.value = color
  closePopover()
  restoreSelection()
  document.execCommand('styleWithCSS', false, true)
  const cmd = document.queryCommandSupported('hiliteColor') ? 'hiliteColor' : 'backColor'
  document.execCommand(cmd, false, color)
  saveSelection()
  onInput()
}

/* ===== 插入类功能 ===== */
function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]))
}

function insertHtml(html) {
  restoreSelection()
  document.execCommand('styleWithCSS', false, false)
  document.execCommand('insertHTML', false, html)
  saveSelection()
  onInput()
}

function insertLink() {
  closePopover()
  const url = window.prompt('请输入链接地址', 'https://')
  if (url) exec('createLink', url)
}

// 弹出系统文件选择框（先记住光标位置，避免选完文件后插入位置丢失）
function pickFile(accept, onPicked) {
  saveSelection()
  const input = document.createElement('input')
  input.type = 'file'
  if (accept) input.accept = accept
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onPicked(file)
  }
  input.click()
}

// 插入图片：先上传到后端文件服务器（storage-sdk），正文只保存 /api/files/{fileId}
function insertImage() {
  closePopover()
  pickFile('image/*', (file) => uploadAndInsertImage(file))
}

async function uploadAndInsertImage(file) {
  if (!file.type || !file.type.startsWith('image/')) {
    showToast('请选择图片文件', 'error')
    return
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    showToast('图片大小不能超过 20MB', 'error')
    return
  }
  showToast('图片上传中…')
  try {
    const res = await api.uploadFile(file, uploadCtx('editor_image'))
    const src = apiUrl(`/files/${encodeURIComponent(res.fileId)}`)
    const alt = escapeHtml((file.name || 'image').replace(/\.[^.]+$/, ''))
    insertHtml(`<img src="${src}" alt="${alt}" />`)
    showToast('图片已插入')
  } catch (e) {
    showToast('图片上传失败：' + (e.message || '未知错误'), 'error')
  }
}

// Ctrl+V 粘贴图片（截图/复制的图片文件）：拦截后上传文件服务器再插入
function onPaste(e) {
  const items = e.clipboardData?.items
  if (!items) return
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) {
        e.preventDefault()
        saveSelection()
        uploadAndInsertImage(file)
        return
      }
    }
  }
}

function insertTable(rows, cols) {
  let html = '<table class="note-table"><tbody>'
  for (let r = 0; r < rows; r++) {
    html += '<tr>'
    for (let c = 0; c < cols; c++) html += '<td><br></td>'
    html += '</tr>'
  }
  html += '</tbody></table><p><br></p>'
  closePopover()
  insertHtml(html)
}

function insertCodeBlock() {
  closePopover()
  insertHtml('<pre><code>在此输入代码</code></pre><p><br></p>')
}

function insertHr() {
  closePopover()
  exec('insertHorizontalRule')
}

function insertBlockquote() {
  closePopover()
  exec('formatBlock', 'blockquote')
}

// 目录：扫描正文中的 h1~h3 生成锚点目录
function insertToc() {
  closePopover()
  const root = editorRef.value
  if (!root) return
  const headings = [...root.querySelectorAll('h1, h2, h3')]
  if (!headings.length) {
    showToast('正文还没有标题，先添加标题后再插入目录', 'error')
    return
  }
  const stamp = Date.now().toString(36)
  let html = '<div class="note-toc" contenteditable="false"><div class="note-toc-title">目录</div><ul>'
  headings.forEach((h, i) => {
    const id = `note-toc-${stamp}-${i + 1}`
    h.id = id
    const level = Number(h.tagName.slice(1))
    const text = escapeHtml((h.textContent || '').trim() || '未命名标题')
    html += `<li class="toc-l${level}" style="margin-left:${(level - 1) * 14}px"><a href="#${id}">${text}</a></li>`
  })
  html += '</ul></div><p><br></p>'
  insertHtml(html)
}

// 目录锚点点击：平滑滚动到对应标题
function onEditorClick(e) {
  const link = e.target?.closest?.('a[href^="#"]')
  if (!link || !editorRef.value) return
  e.preventDefault()
  const id = link.getAttribute('href').slice(1)
  const target = id ? editorRef.value.querySelector(`#${CSS.escape(id)}`) : null
  target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// 附件：上传到文件服务器后插入下载链接
function insertAttachment() {
  closePopover()
  pickFile('', async (file) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('附件大小不能超过 20MB', 'error')
      return
    }
    showToast('附件上传中…')
    try {
      const res = await api.uploadFile(file, uploadCtx('editor_attachment'))
      const url = apiUrl(`/files/${encodeURIComponent(res.fileId)}`)
      const name = escapeHtml(file.name || '附件')
      insertHtml(`<p><a class="note-attachment" href="${url}" target="_blank" rel="noopener" download="${name}">${name}</a></p>`)
      showToast('附件已插入')
    } catch (e) {
      showToast('附件上传失败：' + (e.message || '未知错误'), 'error')
    }
  })
}

function changeFontSize(ev) {
  const sizes = ['12px', '14px', '16px', '18px', '24px']
  exec('fontSize', sizes[ev.target.value] || '14px')
  ev.target.value = '1'
}

/* ===== 浮层关闭：点击空白处 / ESC ===== */
function onDocClick() {
  if (activePopover.value) closePopover()
}
function onDocKeydown(e) {
  if (e.key === 'Escape' && activePopover.value) closePopover()
}
onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKeydown)
})
onUnmounted(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onDocKeydown)
})

const saveStatusText = computed(() => {
  if (state.saveStatus === 'saving') return '保存中...'
  if (state.saveStatus === 'unsaved') return '未保存'
  return state.lastSavedAt ? `已保存 ${state.lastSavedAt}` : '已保存'
})

function openShare() {
  showShareModal.value = true
}

async function copyShare() {
  const url = state.shareUrl || `${origin}/?share=${state.shareToken}`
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
  <section class="editor-pane" :class="{ 'no-note': !currentNote, 'file-mode': noteType === 'file' }">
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
        <span v-if="noteType !== 'file'" class="save-status" :class="state.saveStatus">{{ saveStatusText }}</span>
        <div class="top-actions">
          <button v-if="noteType === 'markdown' && mdIsPreviewOnly" class="btn btn-primary btn-sm edit-btn" title="切换到编辑模式" @click="enterMdEdit">
            <Icon name="edit" :size="13" /> 编辑
          </button>
          <button v-if="noteType !== 'file'" class="btn btn-primary btn-sm save-btn" @click="emit('manual-save')">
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

      <!-- 富文本工具栏（仅富文本笔记显示；Markdown 使用自带工具栏） -->
      <div v-if="noteType === 'rich_text'" class="toolbar">
        <button class="tb-btn" title="撤销" @mousedown.prevent @click="exec('undo')"><Icon name="undo" :size="15" /></button>
        <button class="tb-btn" title="重做" @mousedown.prevent @click="exec('redo')"><Icon name="redo" :size="15" /></button>
        <button class="tb-btn" title="清除格式" @mousedown.prevent @click="exec('removeFormat')"><Icon name="brush" :size="15" /></button>
        <button class="tb-btn" title="插入链接" @mousedown.prevent @click="insertLink"><Icon name="link" :size="15" /></button>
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

        <button class="tb-btn" title="加粗 Ctrl+B" @mousedown.prevent @click="exec('bold')"><Icon name="bold" :size="15" /></button>
        <button class="tb-btn" title="斜体 Ctrl+I" @mousedown.prevent @click="exec('italic')"><Icon name="italic" :size="15" /></button>
        <button class="tb-btn" title="下划线 Ctrl+U" @mousedown.prevent @click="exec('underline')"><Icon name="underline" :size="15" /></button>
        <button class="tb-btn" title="删除线" @mousedown.prevent @click="exec('strikeThrough')"><Icon name="strike" :size="15" /></button>

        <!-- 文字颜色：预设色块 + 自定义颜色 -->
        <div class="tb-pop-wrap" @click.stop>
          <button class="tb-btn tb-color-btn" :class="{ active: activePopover === 'fore' }" title="文字颜色"
                  @mousedown.prevent @click="togglePopover('fore')">
            <Icon name="color" :size="14" />
            <i class="color-bar" :style="{ background: fontColor }" />
          </button>
          <ColorPickerPopover v-if="activePopover === 'fore'" @pick="applyForeColor" />
        </div>
        <!-- 高亮颜色 -->
        <div class="tb-pop-wrap" @click.stop>
          <button class="tb-btn tb-color-btn" :class="{ active: activePopover === 'back' }" title="高亮颜色"
                  @mousedown.prevent @click="togglePopover('back')">
            <Icon name="highlighter" :size="14" />
            <i class="color-bar" :style="{ background: highlightColor }" />
          </button>
          <ColorPickerPopover v-if="activePopover === 'back'" @pick="applyBackColor" />
        </div>
        <i class="tb-sep" />

        <button class="tb-btn" title="无序列表" @mousedown.prevent @click="exec('insertUnorderedList')"><Icon name="list-ul" :size="15" /></button>
        <button class="tb-btn" title="有序列表" @mousedown.prevent @click="exec('insertOrderedList')"><Icon name="list-ol" :size="15" /></button>
        <button class="tb-btn" title="左对齐" @mousedown.prevent @click="exec('justifyLeft')"><Icon name="align-left" :size="15" /></button>
        <button class="tb-btn" title="居中" @mousedown.prevent @click="exec('justifyCenter')"><Icon name="align-center" :size="15" /></button>
        <button class="tb-btn" title="右对齐" @mousedown.prevent @click="exec('justifyRight')"><Icon name="align-right" :size="15" /></button>

        <!-- 插入菜单：图片 / 表格 / 链接 / 代码块 / 水平线 / 引用 / 目录 / 附件 -->
        <div class="insert-wrap" @click.stop>
          <button class="insert-trigger" :class="{ active: activePopover === 'insert' }" title="插入"
                  @mousedown.prevent @click="togglePopover('insert')">
            <Icon name="insert" :size="15" />
            <span>插入</span>
            <Icon name="chevron-down" :size="11" />
          </button>

          <div v-if="activePopover === 'insert'" class="insert-menu">
            <button class="insert-item" @click="insertImage">
              <Icon name="image" :size="15" /><span>图片</span>
            </button>
            <div class="insert-sub-wrap" @mouseenter="showTableGrid = true">
              <button class="insert-item" @click="showTableGrid = !showTableGrid">
                <Icon name="table" :size="15" /><span>表格</span>
                <Icon name="chevron-right" :size="11" class="sub-arrow" />
              </button>
            </div>
            <button class="insert-item" @click="insertLink">
              <Icon name="link" :size="15" /><span>链接</span>
            </button>
            <button class="insert-item" @click="insertCodeBlock">
              <Icon name="code" :size="15" /><span>代码块</span>
            </button>
            <button class="insert-item" @click="insertHr">
              <Icon name="hr" :size="15" /><span>水平线</span>
            </button>
            <button class="insert-item" @click="insertBlockquote">
              <Icon name="quote" :size="15" /><span>引用</span>
            </button>
            <button class="insert-item" @click="insertToc">
              <Icon name="toc" :size="15" /><span>目录</span>
            </button>
            <button class="insert-item" @click="insertAttachment">
              <Icon name="attachment" :size="15" /><span>附件</span>
            </button>
          </div>

          <div v-if="activePopover === 'insert' && showTableGrid" class="table-panel"
               @mouseenter="showTableGrid = true" @mouseleave="tableHover = { r: 0, c: 0 }">
            <div class="table-grid-label">{{ tableHover.r || 3 }} × {{ tableHover.c || 3 }}</div>
            <div class="table-grid">
              <button v-for="cell in gridCells" :key="cell.k" class="table-cell"
                      :class="{ on: cell.r <= (tableHover.r || 3) && cell.c <= (tableHover.c || 3) }"
                      @mouseenter="tableHover = { r: cell.r, c: cell.c }"
                      @click="insertTable(cell.r, cell.c)" />
            </div>
          </div>
        </div>
      </div>

      <!-- 富文本编辑区 -->
      <div v-if="noteType === 'rich_text'" class="editor-scroll" @click="editorRef?.focus()">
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
          @paste="onPaste"
          @click="onEditorClick"
          @keyup="saveSelection"
          @mouseup="saveSelection"
          @blur="saveSelection"
        />
      </div>

      <!-- Markdown 编辑区（md-editor-v3，自带工具栏与预览；图片上传走文件服务器） -->
      <div v-else-if="noteType === 'markdown'" ref="mdWrapRef" class="md-wrap" @paste="onMdPaste" @click="syncMdPreviewState">
        <MdEditor
          v-model="mdText"
          :toolbars="mdToolbars"
          preview-theme="github"
          language="zh-CN"
          placeholder="在这里用 Markdown 记录..."
          style="height: 100%"
          @on-upload-img="onMdUploadImage"
          @on-save="onMdSave"
        />
      </div>

      <!-- 脑图笔记：simple-mind-map 编辑器，数据与正文 JSON 一起保存 -->
      <MindMapEditor
        v-else-if="noteType === 'mindmap'"
        v-model="mindmapText"
        :readonly="false"
      />

      <!-- 白板笔记：Excalidraw 场景 JSON 随正文一起保存 -->
      <WhiteboardEditor
        v-else-if="noteType === 'whiteboard'"
        v-model="whiteboardText"
        :readonly="false"
      />

      <!-- 表格笔记：Univer 工作簿快照 JSON 随正文一起保存 -->
      <SheetEditor
        v-else-if="noteType === 'sheet'"
        v-model="sheetText"
        :readonly="false"
      />

      <!-- 文件类型笔记：只读预览，文本文件直接展示内容（代码高亮），二进制展示不支持占位 -->
      <div v-else-if="noteType === 'file'" class="file-note-pane">
        <div class="file-note-body">
          <ImageViewer
            v-if="isImageNote"
            :src="fileUrl"
            :file-name="currentNote.fileName || currentNote.title"
          />
          <PdfViewer
            v-else-if="isPdfNote && !pdfTooLarge"
            :src="fileUrl"
            :file-name="currentNote.fileName || currentNote.title"
          />
          <div v-else-if="isPdfNote && pdfTooLarge" class="file-note-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该 PDF 超过 {{ pdfLimitMB }} MB，暂不支持在线预览</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <OfficeViewer
            v-else-if="isOfficeNote && !officeTooLarge"
            :src="fileUrl"
            :file-name="currentNote.fileName || currentNote.title"
            :kind="officeKind"
          />
          <div v-else-if="officeUnsupported" class="file-note-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该格式（{{ (currentNote.fileName || currentNote.title || '').split('.').pop().toUpperCase() }}）暂不支持在线预览，请下载后查看</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <div v-else-if="officeKind && officeTooLarge" class="file-note-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该文档超过 {{ officeLimitMB }} MB，暂不支持在线预览</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <div v-else-if="textLoading" class="file-note-placeholder">
            <Icon name="cloud" :size="30" />
            <p>正在读取文件内容…</p>
          </div>
          <CodeViewer
            v-else-if="textPreview"
            :content="textPreview.content"
            :language="textPreview.language"
            :file-name="textPreview.fileName"
            :truncated="textPreview.truncated"
          />
          <div v-else class="file-note-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>暂时不支持该文件内容的展示.</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
        </div>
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
              <input class="input" :value="state.shareUrl || `${origin}/?share=${shareToken}`" readonly />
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
  height: 56px; padding: 0 36px;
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
  overflow: visible;
  position: relative;
  z-index: 10;
}
.tb-btn {
  width: 27px; height: 26px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 5px; color: #5c626b;
}
.tb-btn:hover { background: var(--bg-hover); color: var(--text-main); }
.tb-sep { width: 1px; height: 16px; background: var(--border-strong); margin: 0 7px; flex: none; }
.tb-select {
  height: 25px; border: none; background: transparent;
  font-size: 12px; color: #5c626b; cursor: pointer; padding: 0 2px;
}
.tb-select:hover { background: var(--bg-hover); border-radius: 4px; }
.tb-font-size { width: 34px; }

/* 颜色按钮（A / 高亮）+ 取色面板 */
.tb-pop-wrap { position: relative; display: inline-flex; flex: none; }
.tb-color-btn { position: relative; }
.tb-color-btn .color-bar {
  position: absolute; left: 7px; right: 7px; bottom: 2px;
  height: 2.5px; border-radius: 2px; pointer-events: none;
}
.tb-color-btn.active { background: var(--bg-active); color: var(--primary); }

/* 插入菜单：紧跟工具栏按钮组，不再靠 margin-left:auto 推到最右边 */
.insert-wrap { position: relative; margin-left: 0; flex: none; padding-left: 8px; }
.insert-trigger {
  display: inline-flex; align-items: center; gap: 3px;
  height: 26px; padding: 0 7px; border-radius: 5px;
  font-size: 12px; color: #5c626b; white-space: nowrap;
}
.insert-trigger:hover { background: var(--bg-hover); color: var(--text-main); }
.insert-trigger.active { background: var(--bg-active); color: var(--primary); }
.insert-menu {
  position: absolute; top: calc(100% + 6px); right: 0;
  width: 152px; padding: 5px;
  background: #fff; border: 1px solid var(--border); border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.13);
  z-index: 60;
}
.insert-item {
  display: flex; align-items: center; gap: 9px;
  width: 100%; height: 32px; padding: 0 10px; border-radius: 5px;
  font-size: 12.5px; color: var(--text-main); text-align: left; white-space: nowrap;
}
.insert-item:hover { background: var(--bg-hover); }
.insert-item .y-icon { color: #7b828c; }
.insert-item .sub-arrow { margin-left: auto; color: var(--text-muted); }
/* 表格选择面板：出现在插入菜单左侧，避免遮挡菜单项（菜单宽 152px + 8px 间距） */
.table-panel {
  position: absolute; right: 160px; top: 40px;
  padding: 8px 10px 10px;
  background: #fff; border: 1px solid var(--border); border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.13);
  z-index: 61;
}
.table-grid-label { margin-bottom: 6px; text-align: center; font-size: 11.5px; color: var(--text-muted); }
.table-grid { display: grid; grid-template-columns: repeat(8, 16px); gap: 3px; }
.table-cell { width: 16px; height: 16px; border: 1px solid #d8dde4; border-radius: 2px; background: #fff; }
.table-cell.on { background: var(--primary-light); border-color: var(--primary); }

.editor-scroll { flex: 1; overflow-y: auto; padding: 20px 36px 80px; }
.editor-meta { margin: 0 0 14px; display: flex; align-items: center; gap: 10px; font-size: 11.5px; color: var(--text-muted); }
.meta-tag { background: #f2f5fb; color: #6284c7; padding: 2px 7px; border-radius: 4px; }
/* 正文不做居中小栏，铺满编辑区宽度（与有道云一致：左右只留少量内边距） */
.note-content { width: 100%; max-width: none; margin: 0; min-height: 300px; outline: none; }

/* Markdown 编辑器（md-editor-v3） */
.md-wrap { flex: 1; min-height: 0; display: flex; width: 100%; }
.md-wrap :deep(.md-editor) { flex: 1; min-height: 0; }
.md-wrap :deep(.md-editor-content) { flex: 1; min-height: 0; }

/* 文件笔记：正文查看区（无日期行，内容直接贴近标题栏） */
.file-note-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 12px 36px 24px; }
.file-note-body { flex: 1; min-height: 0; display: flex; }
.file-note-body > * { flex: 1; min-width: 0; }
.file-note-placeholder {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: #f0ad4e; border: 1px dashed var(--border-strong); border-radius: 8px;
}
.file-note-placeholder p { margin: 0; font-size: 13.5px; color: var(--text-main); }
.file-note-placeholder span { font-size: 11.5px; color: var(--text-muted); }
.file-note-placeholder.not-support .warn-icon {
  width: 46px; height: 46px; display: flex; align-items: center; justify-content: center;
  font-size: 26px; font-weight: 700; color: #fff; background: #f5a623; border-radius: 50%;
}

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
