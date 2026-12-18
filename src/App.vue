<script setup>
import { ref, reactive, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import Icon from './components/Icon.vue'
import AuthPage from './components/AuthPage.vue'
import ShareView from './components/ShareView.vue'
import SideBar from './components/SideBar.vue'
import NoteList from './components/NoteList.vue'
import NoteEditor from './components/NoteEditor.vue'
import ProfileModal from './components/ProfileModal.vue'
import { api } from './api'
import {
  state, setLayout, showToast, toast, pad,
} from './utils/app'

const booted = ref(false)
const shareTokenFromUrl = ref('')
const noteListRef = ref(null)
let saveTimer = null

const menu = reactive({ show: false, x: 0, y: 0, items: [] })
const showProfile = ref(false)
const dialog = reactive({
  show: false, title: '', label: '', value: '', placeholder: '', confirmText: '确定', select: false, options: [], onConfirm: null,
})

// ===== 启动 =====
onMounted(async () => {
  window.addEventListener('note:unauthorized', onUnauthorized)
  document.addEventListener('click', closeMenu)
  document.addEventListener('keydown', onKeydown)

  const params = new URLSearchParams(window.location.search)
  const share = params.get('share')
  if (share) {
    shareTokenFromUrl.value = share
    booted.value = true
    return
  }

  if (state.token) {
    try {
      state.user = await api.me()
      setLayout(state.user.layoutMode || state.layout)
      await loadAll()
    } catch {
      state.token = null
      state.user = null
    }
  }
  booted.value = true
})

onBeforeUnmount(() => {
  clearTimeout(saveTimer)
  window.removeEventListener('note:unauthorized', onUnauthorized)
  document.removeEventListener('click', closeMenu)
  document.removeEventListener('keydown', onKeydown)
})

function onUnauthorized() {
  state.user = null
  state.token = null
  state.notes = []
  state.currentNote = null
  showToast('登录已过期，请重新登录', 'error')
}

watch(() => state.layout, async (mode) => {
  if (state.user) {
    try { await api.updateLayout(mode) } catch { /* 忽略同步失败 */ }
  }
})

// ===== 数据加载 =====
async function loadFolders() {
  state.folders = await api.folderTree()
}
async function loadTags() {
  state.tags = await api.listTags()
}
async function loadNotes() {
  const params = {}
  if (state.keyword) {
    params.keyword = state.keyword
  } else {
    params.view = state.view
    if (state.view === 'folder' && state.folderId) params.folderId = state.folderId
    if (state.view === 'tag' && state.tagId) params.tagId = state.tagId
  }
  state.notes = await api.listNotes(params)
}
async function loadAll() {
  await Promise.all([loadFolders(), loadTags(), loadNotes()])
}

function onAuthSuccess(data) {
  state.token = data.token
  state.user = data.user
  setLayout(data.user.layoutMode || 'three')
  state.view = 'latest'
  state.folderId = null
  state.tagId = null
  state.keyword = ''
  loadAll()
}

// ===== 视图切换 =====
async function selectView(view) {
  await flushSave()
  state.view = view
  state.folderId = null
  state.folderName = ''
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''
  await loadNotes()
}

async function selectFolder(folder) {
  await flushSave()
  state.view = 'folder'
  state.folderId = folder.id
  state.folderName = folder.name
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''
  await loadNotes()
}

async function selectTag(tag) {
  await flushSave()
  state.view = 'tag'
  state.tagId = tag.id
  state.tagName = tag.name
  state.folderId = null
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''
  await loadNotes()
}

async function back() {
  await selectView('latest')
}

async function onSearch(keyword) {
  await flushSave()
  state.keyword = keyword
  await loadNotes()
}

// ===== 笔记操作 =====
async function selectNote(note) {
  await flushSave()
  try {
    state.currentNote = await api.getNote(note.id)
    state.shareToken = ''
    state.saveStatus = 'saved'
  } catch (e) {
    showToast(e.message, 'error')
  }
}

function onContentChange({ title, content }) {
  if (!state.currentNote) return
  state.currentNote.title = title
  state.currentNote.content = content
  state.saveStatus = 'unsaved'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveCurrentNote(), 1000)
}

async function saveCurrentNote() {
  clearTimeout(saveTimer)
  const note = state.currentNote
  if (!note) return
  state.saveStatus = 'saving'
  try {
    const updated = await api.updateNote(note.id, {
      title: note.title,
      content: note.content,
    })
    const idx = state.notes.findIndex((n) => n.id === note.id)
    if (idx !== -1) {
      state.notes[idx].title = updated.title
      state.notes[idx].summary = updated.summary
      state.notes[idx].updateTime = updated.updateTime
      state.notes[idx].tagIds = updated.tagIds
    }
    state.saveStatus = 'saved'
    const now = new Date()
    state.lastSavedAt = `${pad(now.getHours())}:${pad(now.getMinutes())}`
    loadFolders()
  } catch (e) {
    state.saveStatus = 'unsaved'
    showToast('保存失败：' + e.message, 'error')
  }
}

async function flushSave() {
  if (state.saveStatus === 'unsaved') await saveCurrentNote()
}

async function createNote() {
  await flushSave()
  const folderId = state.view === 'folder' ? state.folderId : '0'
  try {
    const note = await api.createNote({ title: '无标题笔记', content: '', folderId })
    await loadNotes()
    await loadFolders()
    state.currentNote = note
    state.shareToken = ''
    state.saveStatus = 'saved'
    showToast('已新建笔记')
    await nextTick()
    document.querySelector('.title-input')?.focus()
  } catch (e) {
    showToast(e.message, 'error')
  }
}

async function trashNote(note) {
  if (!note) return
  try {
    await api.trashNote(note.id)
    if (state.currentNote?.id === note.id) {
      state.currentNote = null
      state.saveStatus = 'saved'
    }
    await Promise.all([loadNotes(), loadFolders(), loadTags()])
    showToast('已移入回收站')
  } catch (e) { showToast(e.message, 'error') }
}

async function restoreNote(note) {
  try {
    await api.restoreNote(note.id)
    await Promise.all([loadNotes(), loadFolders(), loadTags()])
    showToast('已恢复笔记')
  } catch (e) { showToast(e.message, 'error') }
}

async function deletePermanent(note) {
  openDialog({
    title: '彻底删除',
    label: `确定彻底删除「${note.title || '无标题笔记'}」吗？此操作不可恢复。`,
    confirmText: '彻底删除',
    onConfirm: async () => {
      await api.deleteNotePermanent(note.id)
      if (state.currentNote?.id === note.id) state.currentNote = null
      await Promise.all([loadNotes(), loadFolders(), loadTags()])
      showToast('已彻底删除')
    },
  })
}

async function toggleStar() {
  const note = state.currentNote
  if (!note) return
  try {
    const updated = await api.starNote(note.id, note.starred ? 0 : 1)
    state.currentNote.starred = updated.starred
    const idx = state.notes.findIndex((n) => n.id === note.id)
    if (idx !== -1) state.notes[idx].starred = updated.starred
    if (state.view === 'starred') await loadNotes()
    showToast(updated.starred ? '已加星' : '已取消加星')
  } catch (e) { showToast(e.message, 'error') }
}

async function changeTags(tagIds) {
  const note = state.currentNote
  if (!note) return
  try {
    await api.setNoteTags(note.id, tagIds)
    state.currentNote.tagIds = tagIds
    const idx = state.notes.findIndex((n) => n.id === note.id)
    if (idx !== -1) state.notes[idx].tagIds = tagIds
    await loadTags()
    if (state.view === 'tag') await loadNotes()
    showToast('标签已更新')
  } catch (e) { showToast(e.message, 'error') }
}

async function onShareChange(action) {
  const note = state.currentNote
  if (!note) return
  try {
    if (action === 'create') {
      const res = await api.createShare(note.id)
      state.shareToken = res.token
      showToast('分享链接已生成')
    } else {
      await api.cancelShare(note.id)
      state.shareToken = ''
      showToast('已取消分享')
    }
    await loadNotes()
  } catch (e) { showToast(e.message, 'error') }
}

// ===== 文件夹与标签 =====
async function createFolder(parent) {
  openDialog({
    title: parent ? '新建子文件夹' : '新建文件夹',
    label: '文件夹名称',
    placeholder: '请输入名称',
    onConfirm: async (name) => {
      const folder = await api.createFolder({ name, parentId: parent?.id || '0' })
      if (parent) {
        if (!state.expandedFolders.includes(parent.id)) state.expandedFolders.push(parent.id)
      }
      await loadFolders()
      await selectFolder(folder)
      showToast('文件夹已创建')
    },
  })
}

function folderMenu(ev, folder) {
  showMenu(ev, [
    { label: '重命名', icon: 'edit', action: () => renameFolder(folder) },
    { label: '新建子文件夹', icon: 'folder-plus', action: () => createFolder(folder) },
    { divider: true },
    { label: '删除文件夹', icon: 'trash', danger: true, action: () => deleteFolder(folder) },
  ])
}

function renameFolder(folder) {
  openDialog({
    title: '重命名文件夹',
    label: '文件夹名称',
    value: folder.name,
    onConfirm: async (name) => {
      await api.updateFolder(folder.id, { name })
      await loadFolders()
      if (state.view === 'folder' && state.folderId === folder.id) state.folderName = name
      showToast('已重命名')
    },
  })
}

function deleteFolder(folder) {
  openDialog({
    title: '删除文件夹',
    label: `确定删除「${folder.name}」吗？其中的笔记将移入回收站。`,
    confirmText: '删除',
    onConfirm: async () => {
      await api.deleteFolder(folder.id)
      if (state.folderId === folder.id) {
        state.view = 'latest'
        state.folderId = null
        state.folderName = ''
        state.currentNote = null
      }
      await Promise.all([loadFolders(), loadNotes(), loadTags()])
      showToast('文件夹已删除')
    },
  })
}

function newTag() {
  openDialog({
    title: '新建标签',
    label: '标签名称',
    placeholder: '如：工作、学习',
    onConfirm: async (name) => {
      await api.createTag(name)
      await loadTags()
      showToast('标签已创建')
    },
  })
}

function deleteTag(tag) {
  openDialog({
    title: '删除标签',
    label: `确定删除标签「${tag.name}」吗？笔记不会被删除。`,
    confirmText: '删除',
    onConfirm: async () => {
      await api.deleteTag(tag.id)
      if (state.view === 'tag' && state.tagId === tag.id) await selectView('latest')
      else await loadTags()
      showToast('标签已删除')
    },
  })
}

// ===== 笔记右键菜单 =====
function noteMenu(ev, note, folder) {
  if (folder) {
    folderMenu(ev, folder)
    return
  }
  const items = []
  if (state.view === 'trash') {
    items.push(
      { label: '恢复笔记', icon: 'restore', action: () => restoreNote(note) },
      { label: '彻底删除', icon: 'trash', danger: true, action: () => deletePermanent(note) },
    )
  } else {
    items.push(
      { label: note.starred ? '取消加星' : '加星', icon: 'star', action: async () => {
          await api.starNote(note.id, note.starred ? 0 : 1)
          await loadNotes()
        } },
      { label: '移动到...', icon: 'move', action: () => moveNoteDialog(note) },
      { divider: true },
      { label: '删除', icon: 'trash', danger: true, action: () => trashNote(note) },
    )
  }
  showMenu(ev, items)
}

function moveNoteDialog(note) {
  const flat = []
  const walk = (nodes, level = 0) => {
    for (const n of nodes || []) {
      flat.push({ id: n.id, name: (level ? '　'.repeat(level) + '└ ' : '') + n.name })
      walk(n.children, level + 1)
    }
  }
  walk(state.folders)
  const options = [{ id: '0', name: '根目录' }, ...flat]
  openDialog({
    title: '移动笔记',
    label: '选择目标文件夹',
    select: true,
    options,
    value: note.folderId,
    onConfirm: async (folderId) => {
      await api.moveNote(note.id, folderId)
      await Promise.all([loadNotes(), loadFolders()])
      showToast('已移动笔记')
    },
  })
}

function editorMoreMenu(ev) {
  showMenu(ev, [
    { label: '删除笔记', icon: 'trash', danger: true, action: () => trashNote(state.currentNote) },
  ])
}

// ===== 通用菜单 / 弹窗 / 快捷键 =====
function showMenu(ev, items, anchorEl) {
  let x = ev.clientX
  let y = ev.clientY
  if (anchorEl) {
    const rect = anchorEl.getBoundingClientRect()
    x = rect.left
    y = rect.bottom + 6
  }
  const menuHeight = items.length * 34 + 16
  menu.x = Math.max(6, Math.min(x, window.innerWidth - 220))
  menu.y = Math.max(6, Math.min(y, window.innerHeight - menuHeight - 12))
  menu.items = items
  menu.show = true
}
function closeMenu() { menu.show = false }

function openDialog({ title, label, value = '', placeholder = '', confirmText = '确定', select = false, options = [], onConfirm }) {
  Object.assign(dialog, {
    show: true, title, label, value, placeholder, confirmText, select, options, onConfirm,
  })
}
async function submitDialog() {
  const fn = dialog.onConfirm
  const val = dialog.value
  dialog.show = false
  if (!fn) return
  if (!dialog.select && (!val || !String(val).trim())) {
    showToast('内容不能为空', 'error')
    return
  }
  try {
    await fn(dialog.select ? val : String(val).trim())
  } catch (e) {
    showToast(e.message, 'error')
  }
}

function onKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (state.currentNote) saveCurrentNote()
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    noteListRef.value?.focusSearch()
  }
}

function openProfile() {
  menu.show = false
  showProfile.value = true
}

function placeholderMenu(label) {
  showToast(`${label}功能规划中`)
}

async function logout() {
  await flushSave()
  api.logout()
  state.user = null
  state.token = null
  state.notes = []
  state.folders = []
  state.tags = []
  state.currentNote = null
  showToast('已退出登录')
}
</script>

<template>
  <ShareView v-if="shareTokenFromUrl" :token="shareTokenFromUrl" />
  <AuthPage v-else-if="!state.user" @success="onAuthSuccess" />

  <div v-else class="app-shell" :class="'layout-' + state.layout">
    <SideBar
      v-if="state.layout !== 'one'"
      @new-note="createNote"
      @new-folder="createFolder"
      @select-view="selectView"
      @select-folder="selectFolder"
      @select-tag="selectTag"
      @new-tag="newTag"
      @delete-tag="deleteTag"
      @folder-menu="folderMenu"
      @show-menu="showMenu"
      @logout="logout"
      @open-profile="openProfile"
      @placeholder="placeholderMenu"
    />

    <NoteList
      v-if="state.layout !== 'one'"
      ref="noteListRef"
      @select-note="selectNote"
      @create-note="createNote"
      @open-folder="selectFolder"
      @note-menu="noteMenu"
      @back="back"
      @search="onSearch"
      @restore-note="restoreNote"
      @delete-permanent="deletePermanent"
    />

    <NoteEditor
      @content-change="onContentChange"
      @manual-save="saveCurrentNote"
      @star-toggle="toggleStar"
      @tags-change="changeTags"
      @share-change="onShareChange"
      @more-menu="editorMoreMenu"
    />

    <!-- 一栏布局：内容最大化时左下角展开侧栏按钮 -->
    <div v-if="state.layout === 'one'" class="one-layout-expand">
      <button title="展开侧栏" @click="setLayout('three')"><Icon name="sidebar" :size="17" /></button>
      <div class="mini-layouts">
        <button title="三栏" @click="setLayout('three')"><Icon name="layout-three" :size="14" /></button>
        <button title="两栏" @click="setLayout('two')"><Icon name="layout-two" :size="14" /></button>
      </div>
    </div>
  </div>

  <!-- 通用菜单（头像下拉 / 右键菜单） -->
  <div v-if="menu.show" class="pop-menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @click.stop>
    <template v-for="(item, idx) in menu.items" :key="idx">
      <div v-if="item.divider" class="pop-menu-divider" />
      <button v-else class="pop-menu-item" :class="{ danger: item.danger }" :disabled="item.disabled"
              @click="menu.show = false; item.action?.()">
        <Icon v-if="item.icon" :name="item.icon" :size="14" />
        <span>{{ item.label }}</span>
        <Icon v-if="item.arrow" name="chevron-right" :size="13" class="pop-menu-arrow" />
      </button>
    </template>
  </div>

  <!-- 个人资料弹窗 -->
  <ProfileModal :show="showProfile" @close="showProfile = false" />

  <!-- 通用输入/选择弹窗 -->
  <div v-if="dialog.show" class="modal-mask" @click.self="dialog.show = false">
    <div class="modal-box">
      <div class="modal-header">
        <span>{{ dialog.title }}</span>
        <button class="icon-btn" @click="dialog.show = false"><Icon name="close" :size="16" /></button>
      </div>
      <div class="modal-body">
        <p v-if="!dialog.select" class="dialog-label">{{ dialog.label }}</p>
        <select v-if="dialog.select" v-model="dialog.value" class="input">
          <option v-for="opt in dialog.options" :key="opt.id" :value="opt.id">{{ opt.name }}</option>
        </select>
        <input v-else v-model="dialog.value" class="input" :placeholder="dialog.placeholder"
               @keyup.enter="submitDialog" />
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" @click="dialog.show = false">取消</button>
        <button class="btn btn-primary" @click="submitDialog">{{ dialog.confirmText }}</button>
      </div>
    </div>
  </div>

  <!-- Toast -->
  <div class="toast-wrap">
    <div v-for="t in toast.items" :key="t.id" class="toast-item" :class="t.type">{{ t.message }}</div>
  </div>
</template>

<style scoped>
.app-shell { display: flex; width: 100%; height: 100%; overflow: hidden; }
.dialog-label { margin: 4px 0 14px; font-size: 13px; color: var(--text-sub); line-height: 1.6; }
.modal-body .input { margin: 6px 0 10px; }

.pop-menu-arrow { margin-left: auto; opacity: 0.55; }

.one-layout-expand {
  position: fixed;
  left: 0;
  bottom: 16px;
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.one-layout-expand > button {
  width: 34px; height: 34px;
  border-radius: 0 8px 8px 0;
  background: var(--bg-side);
  border: 1px solid var(--border);
  border-left: none;
  color: var(--text-sub);
  display: flex; align-items: center; justify-content: center;
  box-shadow: 2px 2px 10px rgba(0, 0, 0, 0.06);
}
.one-layout-expand > button:hover { color: var(--primary); }
.mini-layouts { display: flex; flex-direction: column; background: var(--bg-side); border: 1px solid var(--border); border-left: none; border-radius: 0 8px 8px 0; padding: 2px 0; }
.mini-layouts button { width: 34px; height: 26px; color: var(--text-muted); display: flex; align-items: center; justify-content: center; }
.mini-layouts button:hover { color: var(--primary); background: var(--primary-light); }
</style>
