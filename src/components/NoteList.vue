<script setup>
import { computed, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { state, formatDate, stripHtml } from '@/utils/app'
import { noteIcon, noteIconClass } from '@/utils/fileIcon'
import { startDrag, clearDrag, dragState } from '@/utils/dragState'

const emit = defineEmits([
  'select-note', 'create-note', 'open-folder', 'note-menu', 'list-context-menu',
  'back', 'search', 'restore-note', 'delete-permanent',
])

const searchInput = ref(null)
const localKeyword = ref(state.keyword)

watch(() => state.keyword, (v) => { localKeyword.value = v })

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

    <!-- 列表空白处右击：仿有道云的新建/上传菜单 -->
    <div class="list-scroll" @contextmenu.prevent="emit('list-context-menu', $event)">
      <!-- 文件夹（根目录一级 / 当前目录子级） -->
      <template v-if="visibleFolders.length">
        <div
          v-for="folder in visibleFolders"
          :key="folder.id"
          class="row folder-row"
          :class="{ dragging: dragState.active && dragState.type === 'folder' && dragState.id === folder.id }"
          draggable="true"
          @click="emit('open-folder', folder)"
          @contextmenu.prevent.stop="emit('note-menu', $event, null, folder)"
          @dragstart="onFolderDragStart(folder, $event)"
          @dragend="onDragEnd"
        >
          <Icon name="folder" :size="17" class="row-folder-icon" />
          <div class="row-main">
            <div class="row-title">{{ folder.name }}</div>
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

.list-scroll { flex: 1; overflow-y: auto; }
.row {
  display: flex; align-items: flex-start; gap: 9px;
  padding: 11px 14px;
  border-bottom: 1px solid #f3f4f6;
  cursor: pointer;
  transition: background 0.12s;
}
.row:hover { background: #f8f9fb; }
.row.active { background: #eaf1ff; }
.row.dragging { opacity: 0.42; }
.row-folder-icon { color: var(--folder-color); margin-top: 2px; }
.row-note-icon { color: var(--note-color); margin-top: 2px; font-size: 17px; }
.row-note-icon.file-icon-pdf { color: #e05252; }
.row-note-icon.file-icon-word { color: #3b78d8; }
.row-note-icon.file-icon-excel { color: #1d9a6b; }
.row-note-icon.file-icon-ppt { color: #e28a30; }
.row-note-icon.file-icon-image { color: #9b6dd9; }
.row-note-icon.file-icon-markdown { color: #4b7bd5; }
.row-note-icon.file-icon-code { color: #5c826c; }
.row-note-icon.file-icon-zip { color: #b58b35; }
.row-main { flex: 1; min-width: 0; }
.row-title-line { display: flex; align-items: center; gap: 5px; }
.row-title { flex: 1; font-size: 13px; font-weight: 500; color: var(--text-main); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-star { color: var(--folder-color); display: inline-flex; }
.row-more { display: none; color: var(--text-muted); width: 18px; height: 18px; align-items: center; justify-content: center; border-radius: 4px; }
.row:hover .row-more { display: inline-flex; }
.row:hover .row-star { display: none; }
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
