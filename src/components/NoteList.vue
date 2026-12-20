<script setup>
import { computed, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { state, formatDate, stripHtml, showToast } from '@/utils/app'
import { noteIcon, noteIconClass } from '@/utils/fileIcon'
import { startDrag, clearDrag, dragState, buildBlockedIds } from '@/utils/dragState'
import { api } from '@/api'

const emit = defineEmits([
  'select-note', 'create-note', 'open-folder', 'note-menu', 'list-context-menu',
  'back', 'search', 'restore-note', 'delete-permanent', 'files-drop',
  'notes-moved', 'folders-changed',
])

const searchInput = ref(null)
const localKeyword = ref(state.keyword)

// 文件夹行：单击仅选中高亮，双击才进入（仿有道云）
const selectedFolderId = ref(null)
watch(() => state.keyword, (v) => { localKeyword.value = v })
watch(() => [state.view, state.folderId], () => { selectedFolderId.value = null })
// 选中笔记时清除文件夹的单选高亮，避免「当前选中」同时停在文件夹行和笔记行上
watch(() => state.currentNote?.id, (id) => { if (id) selectedFolderId.value = null })

let timer = null
function onSearchInput() {
  clearTimeout(timer)
  timer = setTimeout(() => emit('search', localKeyword.value.trim()), 260)
}
function focusSearch() {
  searchInput.value?.focus()
  searchInput.value?.select()
}
defineExpose({ focusSearch })

const title = computed(() => {
  if (state.keyword) return `搜索：${state.keyword}`
  if (state.view === 'folder') return state.folderName || '我的文件夹'
  if (state.view === 'tag') return `标签：${state.tagName}`
  return {
    latest: '最新',
    folders: '我的文件夹',
    starred: '加星',
    trash: '回收站',
    shared: '与我分享',
  }[state.view] || '最新'
})

const currentFolder = computed(() => {
  if (state.view !== 'folder') return null
  const find = (nodes) => {
    for (const n of nodes) {
      if (n.id === state.folderId) return n
      const r = find(n.children || [])
      if (r) return r
    }
    return null
  }
  return find(state.folders)
})

const subFolders = computed(() => {
  if (state.view !== 'folder' || state.keyword) return []
  return currentFolder.value?.children || []
})

// 「我的文件夹」根视图展示一级文件夹；进入某个文件夹后展示其子文件夹
const visibleFolders = computed(() => {
  if (state.keyword) return []
  if (state.view === 'folders') return state.folders
  return subFolders.value
})

function summaryOf(note) {
  if (note.summary) return note.summary
  return stripHtml(note.content)
}

// 拖拽笔记/文件夹到左侧目录树：实际移动在 SideBar 的 drop 处理里完成
function onNoteDragStart(note, ev) {
  if (state.view === 'trash') { ev.preventDefault(); return }
  ev.dataTransfer.effectAllowed = 'move'
  ev.dataTransfer.setData('text/plain', `note:${note.id}`)
  startDrag({ type: 'note', id: note.id, name: note.title || '无标题笔记' })
}
function onFolderDragStart(folder, ev) {
  ev.dataTransfer.effectAllowed = 'move'
  ev.dataTransfer.setData('text/plain', `folder:${folder.id}`)
  startDrag({ type: 'folder', id: folder.id, name: folder.name })
}
function onDragEnd() {
  clearDrag()
  listDropFolderId.value = null
}

/* ===== 列表区内拖动移动：文件夹行作为放置目标，笔记之间不可拖动 ===== */
// 拖到文件夹行中间 = 移入该文件夹；注意笔记行没有绑定 drop，故文件不能拖到文件上
const listDropFolderId = ref(null)
const blockedIds = computed(() => {
  if (dragState.type !== 'folder' || !dragState.id) return new Set()
  return buildBlockedIds(state.folders, dragState.id)
})
watch(() => dragState.active, (active) => { if (!active) listDropFolderId.value = null })

function canDropOnFolder(folderId) {
  if (!dragState.active || !dragState.id) return false
  // 文件夹不能拖进自己或自己的后代（防止成环）
  if (dragState.type === 'folder' && blockedIds.value.has(folderId)) return false
  // 拖到当前所在文件夹自身无意义
  if (state.view === 'folder' && folderId === state.folderId) return false
  return true
}

function onFolderRowDragOver(folder, ev) {
  if (!canDropOnFolder(folder.id)) return
  ev.preventDefault()
  ev.stopPropagation()
  ev.dataTransfer.dropEffect = 'move'
  listDropFolderId.value = folder.id
}

function onFolderRowDragLeave(folder, ev) {
  if (ev.currentTarget.contains(ev.relatedTarget)) return
  if (listDropFolderId.value === folder.id) listDropFolderId.value = null
}

async function onFolderRowDrop(folder, ev) {
  ev.preventDefault()
  ev.stopPropagation()
  const canDrop = canDropOnFolder(folder.id)
  const { active, type, id, noteIds } = dragState
  clearDrag()
  listDropFolderId.value = null
  if (!active || !id || !canDrop) return
  try {
    if (type === 'note') {
      const ids = noteIds?.length ? noteIds : [id]
      for (const noteId of ids) await api.moveNote(noteId, folder.id)
      emit('notes-moved')
      showToast(ids.length > 1 ? `已移动 ${ids.length} 篇笔记` : '已移动笔记')
    } else if (type === 'folder') {
      await api.updateFolder(id, { parentId: folder.id })
      emit('folders-changed')
      showToast('已移动文件夹')
    }
  } catch (e) {
    showToast('移动失败：' + (e.message || '未知错误'), 'error')
  }
}

/* ===== 外部本地文件/文件夹拖入列表区：自动上传为笔记 ===== */
const dropActive = ref(false)
let dragEnterDepth = 0

// 判断 dataTransfer 里是否包含外部文件（排除从列表内拖出的笔记/文件夹）
function hasExternalFiles(ev) {
  const types = ev.dataTransfer?.types
  if (!types) return false
  // 文件夹/文件拖拽时 types 含 'Files'；内部笔记拖拽只有 'text/plain'
  return Array.from(types).includes('Files')
}

function onExternalDragEnter(ev) {
  if (!hasExternalFiles(ev)) return
  ev.preventDefault()
  dragEnterDepth++
  dropActive.value = true
}
function onExternalDragOver(ev) {
  if (!hasExternalFiles(ev)) return
  ev.preventDefault()
  ev.dataTransfer.dropEffect = 'copy'
}
function onExternalDragLeave(ev) {
  if (!hasExternalFiles(ev)) return
  dragEnterDepth = Math.max(0, dragEnterDepth - 1)
  if (dragEnterDepth === 0) dropActive.value = false
}

// 递归读取 FileSystemEntry：文件收集到 out，目录用 createReader 逐级读取并拼出相对路径
function readEntry(entry, prefix, out) {
  return new Promise((resolve, reject) => {
    if (entry.isFile) {
      entry.file((file) => {
        const rel = prefix + entry.name
        // webkitRelativePath 是只读属性，用 defineProperty 覆盖，供 App.vue 按目录重建
        try {
          Object.defineProperty(file, 'webkitRelativePath', { value: rel, configurable: true })
        } catch (_) { /* 某些浏览器不可覆盖时忽略，退化为平铺 */ }
        out.push(file)
        resolve()
      }, reject)
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      const nextPrefix = prefix + entry.name + '/'
      // readEntries 每次最多返回 100 条，需反复读取直到空
      const readBatch = () => {
        reader.readEntries((entries) => {
          if (!entries.length) { resolve(); return }
          Promise.all(Array.from(entries).map((e) => readEntry(e, nextPrefix, out)))
            .then(readBatch)
            .catch(reject)
        }, reject)
      }
      readBatch()
    } else {
      resolve()
    }
  })
}

async function onExternalDrop(ev) {
  if (!hasExternalFiles(ev)) return
  ev.preventDefault()
  dragEnterDepth = 0
  dropActive.value = false

  const dt = ev.dataTransfer
  const items = dt.items ? Array.from(dt.items) : []
  const entries = items.map((it) => (typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null)).filter(Boolean)

  let files = []
  let hasFolder = false
  if (entries.length) {
    for (const entry of entries) {
      if (entry.isDirectory) hasFolder = true
      try {
        await readEntry(entry, '', files)
      } catch (e) {
        console.error('读取拖入文件失败', e)
      }
    }
  } else {
    // 降级：不支持 webkitGetAsEntry 时，直接读 files（仅文件，无目录层级）
    files = Array.from(dt.files || [])
  }
  if (files.length) emit('files-drop', files, hasFolder)
}
</script>

<template>
  <section class="note-list">
    <div class="list-header">
      <div class="search-box">
        <Icon name="search" :size="14" />
        <input
          ref="searchInput"
          v-model="localKeyword"
          placeholder="搜索笔记 Ctrl+Shift+F"
          @input="onSearchInput"
        />
        <button v-if="localKeyword" class="clear-btn" @click="localKeyword = ''; emit('search', '')">
          <Icon name="close" :size="11" />
        </button>
      </div>
      <button class="icon-btn" title="列表视图" @click="emit('search', localKeyword.trim())">
        <Icon name="list" :size="15" />
      </button>
    </div>

    <div class="list-title-bar">
      <button v-if="state.view === 'folder' || state.keyword" class="back-btn" title="返回" @click="emit('back')">
        <Icon name="chevron-left" :size="15" />
      </button>
      <span class="list-title" :title="title">{{ title }}</span>
    </div>

    <!-- 列表空白处右击：仿有道云的新建/上传菜单；支持拖入本地文件/文件夹自动上传 -->
    <div
      class="list-scroll"
      :class="{ 'drop-active': dropActive }"
      @contextmenu.prevent="emit('list-context-menu', $event)"
      @dragenter="onExternalDragEnter"
      @dragover="onExternalDragOver"
      @dragleave="onExternalDragLeave"
      @drop="onExternalDrop"
    >
      <!-- 文件夹（根目录一级 / 当前目录子级） -->
      <template v-if="visibleFolders.length">
        <div
          v-for="folder in visibleFolders"
          :key="folder.id"
          class="row folder-row"
          :class="{
            selected: selectedFolderId === folder.id,
            dragging: dragState.active && dragState.type === 'folder' && dragState.id === folder.id,
            'drop-into': listDropFolderId === folder.id,
          }"
          draggable="true"
          @click="selectedFolderId = folder.id"
          @dblclick="emit('open-folder', folder)"
          @contextmenu.prevent.stop="emit('note-menu', $event, null, folder)"
          @dragstart="onFolderDragStart(folder, $event)"
          @dragover="onFolderRowDragOver(folder, $event)"
          @dragleave="onFolderRowDragLeave(folder, $event)"
          @drop="onFolderRowDrop(folder, $event)"
          @dragend="onDragEnd"
        >
          <Icon name="folder" :size="17" class="row-folder-icon" />
          <div class="row-main">
            <div class="row-title">
              {{ folder.name }}
              <Icon v-if="folder.isLocked" name="lock" :size="11" class="row-lock" title="已加密" />
            </div>
            <div class="row-date">{{ formatDate(folder.updateTime) }}</div>
          </div>
        </div>
      </template>

      <!-- 笔记 -->
      <div
        v-for="note in state.notes"
        :key="note.id"
        class="row note-row"
        :class="{
          active: state.currentNote?.id === note.id,
          dragging: dragState.active && dragState.type === 'note' && dragState.id === note.id,
        }"
        :draggable="state.view !== 'trash'"
        @click="emit('select-note', note)"
        @contextmenu.prevent.stop="emit('note-menu', $event, note, null)"
        @dragstart="onNoteDragStart(note, $event)"
        @dragend="onDragEnd"
      >
        <component :is="noteIcon(note)" class="row-note-icon" :class="noteIconClass(note)" />
        <div class="row-main">
          <div class="row-title-line">
            <span class="row-title">{{ note.title || '无标题笔记' }}</span>
            <span v-if="note.starred" class="row-star"><Icon name="star" :size="11" filled /></span>
            <span v-if="note.shared" class="row-shared" title="已分享"><Icon name="share" :size="11" /></span>
            <span v-if="note.locked || note.isLocked" class="row-lock" title="已加密"><Icon name="lock" :size="11" /></span>
            <button
              v-if="state.view !== 'trash'"
              class="row-more"
              title="更多"
              @click.stop="emit('note-menu', $event, note, null)"
            ><Icon name="more" :size="14" /></button>
          </div>
          <div v-if="state.view === 'trash'" class="row-date">{{ formatDate(note.deleteTime) }}</div>
          <div v-else class="row-date">{{ formatDate(note.updateTime) }}</div>
          <div class="row-summary">{{ summaryOf(note) || '暂无内容' }}</div>
          <div v-if="state.view === 'trash'" class="trash-actions">
            <button @click.stop="emit('restore-note', note)"><Icon name="restore" :size="12" /> 恢复</button>
            <button class="danger" @click.stop="emit('delete-permanent', note)"><Icon name="trash" :size="12" /> 彻底删除</button>
          </div>
        </div>
      </div>

      <div v-if="!visibleFolders.length && !state.notes.length" class="empty-list">
        <Icon name="folder-open" :size="38" />
        <p>{{ state.keyword ? '没有找到匹配的笔记' : (state.view === 'trash' ? '回收站是空的' : (state.view === 'folders' ? '暂无文件夹' : '暂无内容')) }}</p>
      </div>

      <!-- 拖入本地文件/文件夹时的提示浮层 -->
      <div v-if="dropActive" class="drop-hint">
        <Icon name="cloud" :size="34" />
        <p>松开后自动上传为笔记</p>
        <span>文件夹将保持原有层级</span>
      </div>
    </div>

    <div class="list-footer">总共 {{ state.notes.length + visibleFolders.length }} 项</div>
  </section>
</template>

<style scoped>
.note-list {
  width: 268px;
  flex: none;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-right: 1px solid var(--border);
}
.list-header {
  display: flex; align-items: center; gap: 6px;
  padding: 14px 12px 8px;
}
.search-box {
  flex: 1; display: flex; align-items: center; gap: 7px;
  height: 30px; padding: 0 9px;
  border-radius: 15px; background: #f3f4f6; color: var(--text-muted);
}
.search-box:focus-within { background: #edf1f8; box-shadow: inset 0 0 0 1px #cddcf8; }
.search-box input { flex: 1; min-width: 0; border: none; background: transparent; font-size: 12px; color: var(--text-main); }
.search-box input::placeholder { color: #a2a7b0; }
.clear-btn { display: inline-flex; color: var(--text-muted); }

.list-title-bar {
  position: relative;
  display: flex; align-items: center; justify-content: center;
  padding: 6px 34px 8px;
  border-bottom: 1px solid var(--border);
}
.back-btn { position: absolute; left: 12px; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; color: var(--text-sub); border-radius: 4px; }
.back-btn:hover { background: var(--bg-hover); }
.list-title { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }

.list-scroll { flex: 1; overflow-y: auto; position: relative; }
.list-scroll.drop-active { box-shadow: inset 0 0 0 2px var(--primary, #4a7cf7); background: rgba(74, 124, 247, 0.04); }
.drop-hint {
  position: absolute; inset: 8px; z-index: 5;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  border: 2px dashed var(--primary, #4a7cf7); border-radius: 10px;
  background: rgba(255, 255, 255, 0.88);
  color: var(--primary, #4a7cf7); pointer-events: none;
}
.drop-hint p { margin: 0; font-size: 13px; font-weight: 600; }
.drop-hint span { font-size: 11px; color: var(--text-muted); }
.row {
  display: flex; align-items: flex-start; gap: 9px;
  padding: 11px 14px;
  border-bottom: 1px solid #f3f4f6;
  cursor: pointer;
  transition: background 0.12s;
}
.row:hover { background: #f8f9fb; }
/* 当前选中：加深背景 + 左侧蓝色竖条，普通模式与背景图模式都一眼可辨 */
.row.active,
.folder-row.selected {
  background: #d7e5ff;
  box-shadow: inset 3px 0 0 var(--primary, #4a7cf7);
}
.row.active .row-title,
.folder-row.selected .row-title { color: #1d4ed8; font-weight: 600; }
.row.dragging { opacity: 0.42; }
.folder-row.drop-into {
  outline: 1px dashed var(--primary, #4a7cf7);
  outline-offset: -2px;
  background: var(--primary-light, #eaf1ff);
}
.folder-row.drop-into .row-title { color: var(--primary, #4a7cf7); }
.row-folder-icon { color: var(--folder-color); margin-top: 2px; }
.row-note-icon { color: var(--note-color); margin-top: 2px; font-size: 17px; }
.row-note-icon.file-icon-pdf { color: #e05252; }
.row-note-icon.file-icon-word { color: #3b78d8; }
.row-note-icon.file-icon-excel { color: #1d9a6b; }
.row-note-icon.file-icon-ppt { color: #e28a30; }
.row-note-icon.file-icon-image { color: #9b6dd9; }
.row-note-icon.file-icon-markdown { color: #4b7bd5; }
.row-note-icon.file-icon-mindmap { color: #3b82f6; }
.row-note-icon.file-icon-whiteboard { color: #a855f7; }
.row-note-icon.file-icon-sheet { color: #1d9e75; }
.row-note-icon.file-icon-code { color: #5c826c; }
.row-note-icon.file-icon-zip { color: #b58b35; }
.row-main { flex: 1; min-width: 0; }
.row-title-line { display: flex; align-items: center; gap: 5px; }
.row-title { flex: 1; font-size: 13px; font-weight: 500; color: var(--text-main); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-star { color: var(--folder-color); display: inline-flex; }
.row-shared { color: var(--primary, #4a7cf7); display: inline-flex; }
.row-lock { color: var(--text-muted, #9aa0a8); display: inline-flex; margin-left: 2px; vertical-align: -1px; }
.row-more { display: none; color: var(--text-muted); width: 18px; height: 18px; align-items: center; justify-content: center; border-radius: 4px; }
.row:hover .row-more { display: inline-flex; }
.row:hover .row-star { display: none; }
.row:hover .row-shared { display: none; }
.row:hover .row-lock { display: none; }
.row-more:hover { background: rgba(0, 0, 0, 0.06); color: var(--text-main); }
.row-date { font-size: 11px; color: var(--text-muted); margin-top: 3px; }
.row-summary {
  font-size: 11.5px; color: var(--text-muted); margin-top: 5px;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  line-height: 1.5;
}
.trash-actions { display: flex; gap: 10px; margin-top: 7px; }
.trash-actions button { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--primary); }
.trash-actions button.danger { color: var(--danger); }

.empty-list {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 70px 20px; color: #d0d4dc; gap: 10px;
}
.empty-list p { margin: 0; font-size: 12px; color: var(--text-muted); }
.list-footer { padding: 8px 14px; border-top: 1px solid var(--border); font-size: 11px; color: var(--text-muted); }
</style>
