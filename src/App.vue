<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import Icon from './components/Icon.vue'
import AuthPage from './components/AuthPage.vue'
import ShareView from './components/ShareView.vue'
import SideBar from './components/SideBar.vue'
import NoteList from './components/NoteList.vue'
import NoteEditor from './components/NoteEditor.vue'
import ProfileModal from './components/ProfileModal.vue'
import MoveFolderDialog from './components/MoveFolderDialog.vue'
import GlobalSearchModal from './components/GlobalSearchModal.vue'
import UnlockModal from './components/UnlockModal.vue'
import LockedView from './components/LockedView.vue'
import CryptoKeyModal from './components/CryptoKeyModal.vue'
import { api } from './api'
import { loadSystemConfigs } from './config/systemConfig'
import { fileCategory } from './utils/fileIcon'
import { createDefaultMindMapContent } from './utils/mindmap'
import { createEmptyWhiteboardContent } from './utils/whiteboard'
import { createDefaultSheetContent } from './utils/sheet'
import { parseShareQuery } from './utils/shareCodec'
import {
  state, setLayout, showToast, toast, pad, userBackground, applyBgBlur, copyText,
  saveUnlockToken, takeUnlockToken, clearUnlockTokens,
} from './utils/app'
import {
  restoreSnapshot, applySnapshot, beginAutoSync, stopAutoSync, flushLocal,
} from './utils/stateCache'

const booted = ref(false)
const shareTokenFromUrl = ref('')
const shareApiHostFromUrl = ref('') // 分享链接里的 api 参数：<本机IP>:<后端端口>
const noteListRef = ref(null)
let saveTimer = null

const menu = reactive({ show: false, x: 0, y: 0, items: [], subIndex: -1, subX: 0, subY: 0 })
const showProfile = ref(false)
const unlockState = reactive({ show: false, targetType: '', targetId: '' })
// 内容区锁定页：笔记/目录加密后在编辑区直接展示，而非弹窗
const lockedView = reactive({ show: false, targetType: '', targetId: '', title: '' })
const cryptoKeyState = reactive({ show: false, hasKey: false })

// 解锁 token 按「一次访问」使用：离开笔记/目录时立即撤销，回来需重新输入阅读密码。
// 解锁成功后为强制编辑器重载会短暂把 currentNote 置空，此标志避免误撤销刚签发的 token。
let suppressTokenRelease = false

function releaseUnlockToken(targetType, targetId) {
  if (suppressTokenRelease || !targetId) return
  const token = takeUnlockToken(targetType, targetId)
  if (token) api.revokeUnlockTokens([token]).catch(() => {})
}

watch(() => state.currentNote?.id, (id, prevId) => {
  if (prevId && prevId !== id) releaseUnlockToken('note', prevId)
})

watch(() => state.folderId, (id, prevId) => {
  if (prevId && prevId !== id) releaseUnlockToken('folder', prevId)
})

// Ctrl+K 全局搜索：结果只含定位字段，点击后打开对应笔记
const globalSearch = reactive({ show: false, keyword: '', results: [], loading: false, active: -1, error: '' })
let globalSearchTimer = null
const folderNames = computed(() => {
  const map = {}
  const walk = (list) => {
    for (const f of list || []) {
      map[f.id] = f.name
      walk(f.children)
    }
  }
  walk(state.folders)
  return map
})

// 背景图：解析用户设置 → 写入 CSS 变量，body.with-bg 控制各面板半透明
const bgUrl = computed(() => (state.user ? userBackground(state.user) : ''))
watch(bgUrl, (url) => {
  const root = document.documentElement
  if (url) {
    root.style.setProperty('--app-bg-image', `url("${url}")`)
    document.body.classList.add('with-bg')
  } else {
    root.style.removeProperty('--app-bg-image')
    document.body.classList.remove('with-bg')
  }
}, { immediate: true })
// 背景模糊度：CSS 变量在挂载时立即应用，后续由设置滑块实时更新
watch(() => state.bgBlur, (v) => applyBgBlur(v), { immediate: true })
const dialog = reactive({
  show: false, title: '', label: '', value: '', placeholder: '', confirmText: '确定', select: false, options: [], onConfirm: null,
})
// 树形「移动到」弹窗：mode 区分文件夹/笔记，onConfirm 保存确认回调
const moveDialog = reactive({ show: false, title: '移动到', current: null, value: '0', excludeIds: [], onConfirm: null })

// ===== UI 现场恢复（本地缓存优先，缺失再回源服务端快照） =====
function resetSessionState() {
  state.view = 'latest'
  state.viewLabel = '最新'
  state.folderId = null
  state.folderName = ''
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.expandedFolders = []
  state.shareToken = ''; state.shareUrl = ''
  clearUnlockTokens()
  closeLockedView()
  state.saveStatus = 'saved'
}

// 返回 true 表示缓存里的正文已安全落库（或本就是 saved），可以放心用服务端最新正文刷新
async function restoreSession(userId) {
  const { snapshot } = await restoreSnapshot(userId)
  if (!snapshot) return false
  applySnapshot(snapshot)
  setLayout(state.layout) // 同步布局到本地 LAYOUT_KEY 并关闭弹层
  if (state.saveStatus === 'unsaved' && state.currentNote) {
    try {
      await saveCurrentNote()
    } catch {
      showToast('上次的编辑尚未同步，已为你保留本地内容', 'info')
      return false // 保留本地未保存内容，跳过服务端正文刷新
    }
  }
  return true
}

async function refreshCurrentNote() {
  const id = state.currentNote?.id
  if (!id) return
  try {
    state.currentNote = await api.getNote(id)
    state.saveStatus = 'saved'
  } catch {
    state.currentNote = null // 笔记可能已在别处被删除
  }
}

// ===== 启动 =====
onMounted(async () => {
  window.addEventListener('note:unauthorized', onUnauthorized)
  window.addEventListener('note:locked', onLockedPrompt)
  document.addEventListener('click', closeMenu)
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('paste', onGlobalPaste)

  // 拉取系统参数（PDF 预览上限等），不依赖登录；失败则由 systemConfig 内置默认值兜底
  await loadSystemConfigs()

  // 分享链接：query 可能是后端加密后的 base64url 密文（新格式），
  // 也可能是历史明文 ?token=..&api=.. / ?share=..（parseShareQuery 均兼容）。
  const shareQuery = parseShareQuery()
  if (shareQuery.token) {
    shareTokenFromUrl.value = shareQuery.token
    shareApiHostFromUrl.value = shareQuery.apiHost
    booted.value = true
    return
  }

  if (state.token) {
    try {
      state.user = await api.me()
      setLayout(state.user.layoutMode || state.layout)
      const canRefresh = await restoreSession(state.user.id)
      await loadAll()
      if (canRefresh) await refreshCurrentNote()
      beginAutoSync(state.user.id) // 启动本地缓存 + 定时同步
      flushLocal()                 // 首次启动也落一份基线快照
    } catch {
      state.token = null
      state.user = null
    }
  }
  booted.value = true
})

onBeforeUnmount(() => {
  clearTimeout(saveTimer)
  clearTimeout(globalSearchTimer)
  stopAutoSync()
  window.removeEventListener('note:unauthorized', onUnauthorized)
  window.removeEventListener('note:locked', onLockedPrompt)
  document.removeEventListener('click', closeMenu)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('paste', onGlobalPaste)
})

function onUnauthorized() {
  state.user = null
  state.token = null
  state.notes = []
  state.currentNote = null
  clearUnlockTokens()
  closeLockedView()
  showToast('登录已过期，请重新登录', 'error')
}

// 后端返回 204006 时由 request.js 派发：笔记/目录加密后在内容区展示锁定页
function onLockedPrompt(event) {
  const detail = event.detail || {}
  if (!detail.targetType || !detail.targetId) return
  openLockedView(detail.targetType, detail.targetId)
}

// 切换笔记/视图时关闭上一目标遗留的锁定页；若新目标仍加密，后续 204006 会重新打开
function closeLockedView() {
  lockedView.show = false
}

// 打开内容区锁定页（笔记用标题、目录用目录名）
function openLockedView(targetType, targetId) {
  lockedView.targetType = targetType
  lockedView.targetId = targetId
  if (targetType === 'folder') {
    lockedView.title = findFolderNameById(targetId) || '文件夹'
    state.currentNote = null
  } else {
    const n = state.notes.find(x => x.id === targetId) || state.currentNote
    lockedView.title = n?.title || '笔记'
    // 保留列表中的笔记对象作为当前选中项，让列表高亮停留在被锁定的笔记上。
    // 列表对象 content 已被置空、summary 为 null，不含正文，不会泄露内容。
    state.currentNote = n || null
  }
  lockedView.show = true
}

function findFolderNameById(id) {
  const walk = (list) => {
    for (const f of list || []) {
      if (f.id === id) return f.name
      const hit = walk(f.children)
      if (hit) return hit
    }
    return ''
  }
  return walk(state.folders)
}

async function onUnlockSuccess(result) {
  saveUnlockToken(result.targetType, result.targetId, result.token)
  if (result.targetType === 'note') {
    // NoteEditor 只监听 currentNote.id；解锁前后 id 相同会跳过正文载入。
    // 先置空再打开，强制编辑器用解密后的正文重新初始化（避免解锁后正文空白）。
    suppressTokenRelease = true
    state.currentNote = null
  }
  lockedView.show = false
  unlockState.show = false
  showToast('解锁成功')
  try {
    if (result.targetType === 'folder') {
      await loadNotes()
    } else {
      await openNoteById(result.targetId)
    }
  } catch (e) {
    showToast(e.message || '解锁后加载失败', 'error')
  } finally {
    suppressTokenRelease = false
  }
}

// 锁定页点「取消阅读密码」：已设密码时需输入密码校验
async function onLockedCancel(payload) {
  const type = lockedView.targetType
  const id = lockedView.targetId
  if (!payload?.needPassword) {
    lockedView.show = false
    await reloadAfterCancel(type, id)
    return
  }
  openDialog({
    title: '取消阅读密码',
    label: '请输入当前阅读密码以取消加密',
    placeholder: '请输入当前阅读密码',
    onConfirm: async (password) => {
      await api.cancelReadingPassword(type, id, password)
      showToast('已取消阅读密码')
      lockedView.show = false
      await reloadAfterCancel(type, id)
    },
  })
}

// 取消密码后正文已解密，需要重新打开笔记才能显示内容
async function reloadAfterCancel(type, id) {
  if (type === 'folder') {
    await loadNotes()
    return
  }
  suppressTokenRelease = true
  state.currentNote = null
  try {
    await openNoteById(id)
  } catch (e) {
    showToast(e.message || '打开笔记失败', 'error')
  } finally {
    suppressTokenRelease = false
  }
}

async function openNoteById(id) {
  state.currentNote = await api.getNote(id)
  state.shareToken = ''; state.shareUrl = ''
  state.saveStatus = 'saved'
}

async function openCryptoKeySetting() {
  try {
    const status = await api.cryptoKeyStatus()
    cryptoKeyState.hasKey = !!status?.hasKey
    cryptoKeyState.show = true
  } catch (e) {
    showToast(e.message || '读取密钥状态失败', 'error')
  }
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
  // 根目录文件夹视图：数据来自 state.folders，不请求笔记列表
  if (state.view === 'folders' && !state.keyword) {
    state.notes = []
    return
  }
  const params = {}
  if (state.keyword) {
    params.keyword = state.keyword
  } else {
    params.view = state.view
    if (state.view === 'folder' && state.folderId) params.folderId = state.folderId
    if (state.view === 'tag' && state.tagId) params.tagId = state.tagId
  }
  try {
    state.notes = await api.listNotes(params)
  } catch (e) {
    // 目录加密未解锁：锁定页已展示，这里只清空列表避免异常
    if (e?.code === 204006) { state.notes = []; return }
    throw e
  }
}
async function loadAll() {
  await Promise.all([loadFolders(), loadTags(), loadNotes()])
}

// 目录树拖放后由 SideBar 通知刷新（文件夹层级/顺序或笔记归属发生变化）
async function onFoldersChanged() {
  await loadFolders()
  if (state.view === 'folder') await loadNotes()
  flushLocal()
}
async function onNotesMoved() {
  await Promise.all([loadNotes(), loadFolders()])
  flushLocal()
}

async function onAuthSuccess(data) {
  state.token = data.token
  state.user = data.user
  setLayout(data.user.layoutMode || 'three')
  stopAutoSync() // 清理上一个用户的同步定时器
  resetSessionState()
  const canRefresh = await restoreSession(state.user.id)
  await loadAll()
  if (canRefresh) await refreshCurrentNote()
  beginAutoSync(state.user.id)
  flushLocal()
}

// ===== 视图切换 =====
async function selectView(view) {
  await flushSave()
  closeLockedView()
  state.view = view
  state.folderId = null
  state.folderName = ''
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''; state.shareUrl = ''
  await loadNotes()
}

async function selectFolder(folder) {
  await flushSave()
  closeLockedView()
  state.view = 'folder'
  state.folderId = folder.id
  state.folderName = folder.name
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''; state.shareUrl = ''
  await loadNotes()
}

// 有道云式根目录视图：中间列表展示一级文件夹
async function selectFolderRoot() {
  await flushSave()
  closeLockedView()
  state.view = 'folders'
  state.folderId = null
  state.folderName = ''
  state.tagId = null
  state.tagName = ''
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''; state.shareUrl = ''
  await loadFolders()
  await loadNotes()
}

async function selectTag(tag) {
  await flushSave()
  closeLockedView()
  state.view = 'tag'
  state.tagId = tag.id
  state.tagName = tag.name
  state.folderId = null
  state.keyword = ''
  state.currentNote = null
  state.shareToken = ''; state.shareUrl = ''
  await loadNotes()
}

async function back() {
  // 从某个文件夹返回时回到根目录文件夹列表；搜索状态则返回最新
  if (state.view === 'folder' && !state.keyword) await selectFolderRoot()
  else await selectView('latest')
}

async function onSearch(keyword) {
  await flushSave()
  state.keyword = keyword
  await loadNotes()
}

// ===== 笔记操作 =====
async function selectNote(note) {
  await flushSave()
  closeLockedView()
  try {
    await openNoteById(note.id)
  } catch (e) {
    // 204006 已由锁定页展示，不重复弹错误
    if (e?.code !== 204006) showToast(e.message, 'error')
  }
}

function onContentChange({ title, content, noteType }) {
  if (!state.currentNote) return
  state.currentNote.title = title
  if (noteType && noteType !== 'file') {
    state.currentNote.noteType = noteType
    state.currentNote.content = content ?? ''
  }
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
    const payload = { title: note.title, noteType: note.noteType || 'rich_text' }
    // file 类型只改标题/文件夹，正文不回传（二进制在文件服务器）
    if (payload.noteType !== 'file') payload.content = note.content ?? ''
    const updated = await api.updateNote(note.id, payload)
    const idx = state.notes.findIndex((n) => n.id === note.id)
    if (idx !== -1) {
      state.notes[idx].title = updated.title
      state.notes[idx].noteType = updated.noteType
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

// 替换 file 类型笔记的文件：更新 fileId 与元数据（二进制仍在文件服务器）
async function onFileChange({ title, fileId, fileName, fileSize, fileType }) {
  if (!state.currentNote) return
  try {
    const updated = await api.updateNote(state.currentNote.id, {
      title, noteType: 'file', fileId, fileName, fileSize, fileType,
    })
    state.currentNote = updated
    const idx = state.notes.findIndex((n) => n.id === updated.id)
    if (idx !== -1) Object.assign(state.notes[idx], updated)
    showToast('文件已替换')
  } catch (e) {
    showToast('替换失败：' + e.message, 'error')
  }
}

async function flushSave() {
  if (state.saveStatus === 'unsaved') await saveCurrentNote()
}

function createNoteMenu(ev) {
  showMenu(ev, [
    { label: '富文本笔记', icon: 'file-text', action: () => createNote('rich_text') },
    { label: 'Markdown 笔记', icon: 'code', action: () => createNote('markdown') },
    { label: '脑图笔记', icon: 'mindmap', action: () => createNote('mindmap') },
    { label: '白板笔记', icon: 'whiteboard', action: () => createNote('whiteboard') },
    { label: '表格笔记', icon: 'table', action: () => createNote('sheet') },
    { divider: true },
    { label: '上传文件', icon: 'attachment', action: () => uploadFileNote() },
  ])
}

async function createNote(noteType = 'rich_text', targetFolderId = null) {
  await flushSave()
  const folderId = targetFolderId || (state.view === 'folder' ? state.folderId : '0')
  try {
    const defaultTitles = { markdown: '无标题 Markdown', mindmap: '无标题脑图', whiteboard: '无标题白板', sheet: '无标题表格' }
    const note = await api.createNote({
      title: defaultTitles[noteType] || '无标题笔记',
      noteType,
      content: noteType === 'mindmap' ? createDefaultMindMapContent()
        : noteType === 'whiteboard' ? createEmptyWhiteboardContent()
          : noteType === 'sheet' ? createDefaultSheetContent() : '',
      folderId,
    })
    await loadNotes()
    await loadFolders()
    state.currentNote = note
    state.shareToken = ''; state.shareUrl = ''
    state.saveStatus = 'saved'
    const createdTips = { markdown: '已新建 Markdown 笔记', mindmap: '已新建脑图笔记', whiteboard: '已新建白板笔记', sheet: '已新建表格笔记' }
    showToast(createdTips[noteType] || '已新建笔记')
    await nextTick()
    document.querySelector('.title-input')?.focus()
  } catch (e) {
    showToast(e.message, 'error')
  }
}

// 在文件夹树中查找某节点下的同名子文件夹
function findChildFolder(parentId, name) {
  const siblings = parentId === '0'
    ? state.folders
    : (function find(list) {
        for (const f of list) {
          if (f.id === parentId) return f.children || []
          const hit = find(f.children || [])
          if (hit) return hit
        }
        return null
      })(state.folders) || []
  return siblings.find((f) => f.name === name) || null
}

// 按相对路径逐级确保文件夹存在，返回文件应放入的 folderId。
// pathSegments 形如 ['mingyang-note-view', 'src', 'api', 'index.js']，最后一段是文件名。
// cache: key = 父 folderId + '|' + 目录名，值 = folderId，避免重复建同名目录。
async function ensureFolderPath(pathSegments, rootFolderId, cache) {
  let parentId = rootFolderId
  // 最后一段是文件名，不建文件夹
  for (let i = 0; i < pathSegments.length - 1; i++) {
    const seg = pathSegments[i]
    if (!seg) continue
    const key = parentId + '|' + seg
    if (cache.has(key)) {
      parentId = cache.get(key)
      continue
    }
    let folder = findChildFolder(parentId, seg)
    if (!folder) {
      folder = await api.createFolder({ name: seg, parentId })
      // 同步进内存树，保证后续 findChildFolder 能找到
      const children = parentId === '0'
        ? state.folders
        : (function find(list) {
            for (const f of list) {
              if (f.id === parentId) { f.children = f.children || []; return f.children }
              const hit = find(f.children || [])
              if (hit) return hit
            }
            return null
          })(state.folders)
      if (children) children.push({ ...folder, children: [] })
    }
    cache.set(key, folder.id)
    parentId = folder.id
  }
  return parentId
}

// 批量上传：统一走 POST /api/notes/file，由后端识别 Markdown 并解析文本入库；
// 其余文件由后端存文件服务器生成 file 笔记。rebuildTree=true 时按 webkitRelativePath 重建目录。
async function processUploadFiles(files, rebuildTree = false, targetFolderId = null) {
  if (!files.length) return
  await flushSave()
  const rootFolderId = targetFolderId || (state.view === 'folder' ? state.folderId : '0')
  const folderCache = new Map()
  showToast(`正在处理 ${files.length} 个文件…`)
  let ok = 0, mdCount = 0, fileCount = 0, firstNote = null
  for (const file of files) {
    try {
      // 确定该文件归属的 folderId
      let folderId = rootFolderId
      if (rebuildTree) {
        const rel = file.webkitRelativePath || file.name || ''
        const segs = rel.split('/').filter(Boolean)
        folderId = await ensureFolderPath(segs, rootFolderId, folderCache)
      }
      // 后端按扩展名/MIME/文本内容识别 Markdown：解析为笔记存库，不进文件服务器；
      // 其余文件存文件服务器，MySQL 只存 fileId。前端不再自己读 md 内容。
      const form = new FormData()
      form.append('file', file)
      form.append('folderId', folderId)
      const note = await api.createFileNote(form)
      if (note?.noteType === 'markdown') mdCount++
      else fileCount++
      if (!firstNote) firstNote = note
      ok++
    } catch (e) {
      showToast(`「${file.name}」上传失败：${e.message}`, 'error')
    }
  }
  await Promise.all([loadNotes(), loadFolders()])
  if (firstNote) {
    state.currentNote = firstNote
    state.shareToken = ''; state.shareUrl = ''
    state.saveStatus = 'saved'
  }
  const parts = [`已上传 ${ok}/${files.length} 个文件`]
  if (mdCount) parts.push(`${mdCount} 个 Markdown 已转为笔记`)
  if (fileCount) parts.push(`${fileCount} 个文件已存云端`)
  showToast(parts.join('，'))
}

// 上传本地文件（支持多选）
function uploadFileNote(targetFolderId = null) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.onchange = async () => {
    await processUploadFiles([...(input.files || [])], false, targetFolderId)
  }
  input.click()
}

// 上传文件夹：按 webkitRelativePath 重建多级目录结构（md 转笔记，其余存文件服务器）
function uploadFolderNote(targetFolderId = null) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.webkitdirectory = true
  input.onchange = async () => {
    await processUploadFiles([...(input.files || [])], true, targetFolderId)
  }
  input.click()
}

// 从本地拖入文件/文件夹到笔记列表区：复用批量上传逻辑（md 转笔记，其余存文件服务器；文件夹重建层级）
function onFilesDrop(files, hasFolder) {
  if (state.view === 'trash') {
    showToast('回收站中不能上传文件', 'error')
    return
  }
  processUploadFiles(files, hasFolder)
}

// 笔记列表空白处右击菜单（仿有道云）
function showListMenu(ev) {
  showMenu(ev, [
    { label: '空白文档', icon: 'file-text', action: () => createNote('rich_text') },
    { label: '从模板新建', icon: 'file-text', action: () => placeholderMenu('从模板新建') },
    { label: '表格笔记', icon: 'table', action: () => createNote('sheet') },
    { label: 'Markdown', icon: 'code', action: () => createNote('markdown') },
    { label: '脑图', icon: 'mindmap', action: () => createNote('mindmap') },
    { label: '流程图', icon: 'layout-three', action: () => placeholderMenu('流程图') },
    { label: '白板', icon: 'whiteboard', action: () => createNote('whiteboard') },
    { divider: true },
    { label: 'Word转笔记', icon: 'import', action: () => placeholderMenu('Word转笔记') },
    { divider: true },
    { label: '文件夹', icon: 'folder-plus', action: () => createFolder(null) },
    { divider: true },
    { label: '上传文件', icon: 'attachment', action: () => uploadFileNote() },
    { label: '上传文件夹', icon: 'folder', action: () => uploadFolderNote() },
  ])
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
      state.shareUrl = res.shareUrl || `${window.location.origin}/?share=${res.token}`
      showToast('分享链接已生成')
    } else {
      await api.cancelShare(note.id)
      state.shareToken = ''; state.shareUrl = ''
      showToast('已取消分享')
    }
    await loadNotes()
  } catch (e) { showToast(e.message, 'error') }
}

// 右键菜单「分享」：生成链接并自动复制到剪贴板；已分享则重新生成（刷新有效期）并复制
async function shareNote(note) {
  if (!note) return
  try {
    const res = await api.createShare(note.id)
    const url = res.shareUrl || `${window.location.origin}/?share=${res.token}`
    const ok = await copyText(url)
    await loadNotes()
    showToast(ok ? '分享链接已复制，可直接发给他人' : url, ok ? 'success' : 'info')
  } catch (e) {
    showToast('分享失败：' + (e.message || '未知错误'), 'error')
  }
}

// 右键菜单「关闭分享」：仅当前处于分享状态的笔记可见，取消后令牌立即失效、分享图标消失
async function cancelShareNote(note) {
  if (!note) return
  try {
    await api.cancelShare(note.id)
    // 若关闭的正是当前打开的笔记，同步清空编辑器分享态
    if (state.currentNote?.id === note.id) {
      state.shareToken = ''; state.shareUrl = ''
    }
    await loadNotes()
    showToast('已关闭分享，链接立即失效', 'success')
  } catch (e) {
    showToast('关闭分享失败：' + (e.message || '未知错误'), 'error')
  }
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

// 右键目录树文件夹：仿有道云菜单（新建子菜单 / 删除 / 重命名 / 移动到），不含复制与更多
function folderMenu(ev, folder) {
  showMenu(ev, [
    {
      label: '新建', icon: 'plus', arrow: true,
      children: [
        { label: '空白文档', icon: 'file-text', action: () => createNote('rich_text', folder.id) },
        { label: 'Markdown', icon: 'code', action: () => createNote('markdown', folder.id) },
        { divider: true },
        { label: '文件夹', icon: 'folder-plus', action: () => createFolder(folder) },
        { label: '上传文件', icon: 'attachment', action: () => uploadFileNote(folder.id) },
        { label: '上传文件夹', icon: 'folder', action: () => uploadFolderNote(folder.id) },
        { divider: true },
        { label: '从模板新建', action: () => placeholderMenu('从模板新建') },
        { label: '表格笔记', icon: 'table', action: () => createNote('sheet', folder.id) },
        { label: '脑图', icon: 'mindmap', action: () => createNote('mindmap', folder.id) },
        { label: '流程图', action: () => placeholderMenu('流程图') },
        { label: '白板', icon: 'whiteboard', action: () => createNote('whiteboard', folder.id) },
        { label: 'Word转笔记', action: () => placeholderMenu('Word转笔记') },
      ],
    },
    { label: '删除', icon: 'trash', danger: true, action: () => deleteFolder(folder) },
    { label: '重命名', icon: 'edit', action: () => renameFolder(folder) },
    { label: '移动到', icon: 'move', action: () => moveFolderDialog(folder) },
    { divider: true },
    folder.isLocked
      ? { label: '取消阅读密码', icon: 'lock', action: () => cancelReadingPassword('folder', folder) }
      : { label: '阅读密码', icon: 'lock', action: () => setReadingPassword('folder', folder) },
  ])
}

async function setReadingPassword(targetType, target) {
  const id = target.id
  try {
    // 直接加密，不弹设置密码框；密码在锁定页首次解锁时设置
    await api.encryptTarget(targetType, id)
    showToast(targetType === 'folder' ? '文件夹已加密' : '笔记已加密')
    await Promise.all([loadFolders(), loadNotes()])
    // 当前正在查看该笔记/目录：内容区立即切换到锁定页
    if (targetType === 'note' && state.currentNote?.id === id) {
      openLockedView('note', id)
    } else if (targetType === 'folder' && state.view === 'folder' && state.folderId === id) {
      openLockedView('folder', id)
    }
  } catch (e) {
    showToast(e.message || '加密失败', 'error')
  }
}

function cancelReadingPassword(targetType, target) {
  const isFolder = targetType === 'folder'
  openDialog({
    title: '取消阅读密码',
    label: '请输入当前阅读密码以取消加密',
    placeholder: '请输入当前阅读密码',
    onConfirm: async (password) => {
      await api.cancelReadingPassword(targetType, target.id, password)
      await Promise.all([loadFolders(), loadNotes()])
      showToast('已取消阅读密码')
    },
  })
}

// 移动文件夹：树形目录选择弹窗（排除自身及后代，避免形成环）
function moveFolderDialog(folder) {
  const excludeIds = collectFolderSubtreeIds(folder.id)
  Object.assign(moveDialog, {
    show: true, title: '移动到',
    current: { name: folder.name, icon: 'folder' },
    value: folder.parentId || '0',
    excludeIds,
    onConfirm: async (parentId) => {
      if (parentId === (folder.parentId || '0')) return
      await api.updateFolder(folder.id, { parentId })
      await loadFolders()
      if (parentId !== '0' && !state.expandedFolders.includes(parentId)) state.expandedFolders.push(parentId)
      showToast('已移动文件夹')
    },
  })
}

// 收集文件夹自身及其所有后代 id
function collectFolderSubtreeIds(id) {
  const node = findNodeByFolderId(id)
  const ids = []
  const walk = (n) => { if (!n) return; ids.push(n.id); for (const c of n.children || []) walk(c) }
  walk(node)
  return ids
}

function findNodeByFolderId(id) {
  const find = (nodes) => {
    for (const n of nodes || []) {
      if (n.id === id) return n
      const r = find(n.children)
      if (r) return r
    }
    return null
  }
  return find(state.folders)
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
      note.isLocked
        ? { label: '取消阅读密码', icon: 'lock', action: () => cancelReadingPassword('note', note) }
        : { label: '阅读密码', icon: 'lock', action: () => setReadingPassword('note', note) },
    )
    // 分享：只给"能在线显示"的笔记（富文本/Markdown、可预览 file），与后端校验一致
    if (isNoteShareable(note)) {
      items.push(
        { divider: true },
        { label: note.shared ? '重新分享并复制链接' : '分享（复制链接）', icon: 'share', action: () => shareNote(note) },
      )
      // 关闭分享：只在当前处于分享状态时提供
      if (note.shared) {
        items.push(
          { label: '关闭分享', icon: 'share-off', danger: true, action: () => cancelShareNote(note) },
        )
      }
    }
    items.push(
      { divider: true },
      { label: '删除', icon: 'trash', danger: true, action: () => trashNote(note) },
    )
  }
  showMenu(ev, items)
}

// 前端分享可行性判断（与后端 ShareServiceImpl.isShareable 保持一致）
function isNoteShareable(note) {
  const type = note?.noteType || 'rich_text'
  if (type === 'rich_text' || type === 'markdown' || type === 'mindmap' || type === 'whiteboard' || type === 'sheet') return true
  if (type !== 'file') return false
  const name = note.fileName || note.title || ''
  const ext = name.toLowerCase().split('.').pop()
  if (['doc', 'ppt', 'xls'].includes(ext)) return false
  return ['image', 'pdf', 'word', 'excel', 'ppt', 'markdown', 'text', 'code'].includes(fileCategory(name))
}

function moveNoteDialog(note) {
  Object.assign(moveDialog, {
    show: true, title: '移动笔记',
    current: { name: note.title || '无标题笔记', icon: 'file-text' },
    value: note.folderId || '0',
    excludeIds: [],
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
  menu.subIndex = -1
  menu.show = true
}
function closeMenu() { menu.show = false }

// 二级菜单：悬停带 children 的项时展开，位置跟随父项
let submenuTimer = null
function openSubmenu(item, idx, ev) {
  clearTimeout(submenuTimer)
  if (!item.children?.length) { menu.subIndex = -1; return }
  menu.subIndex = idx
  const rect = ev.currentTarget.getBoundingClientRect()
  menu.subX = rect.right - 2
  menu.subY = Math.min(rect.top - 6, window.innerHeight - item.children.length * 34 - 20)
}
// 鼠标从父菜单移到子菜单有间隙，延时关闭避免闪烁
function onMenuLeave() {
  clearTimeout(submenuTimer)
  submenuTimer = setTimeout(() => { menu.subIndex = -1 }, 220)
}

function openDialog({ title, label, value = '', placeholder = '', confirmText = '确定', select = false, options = [], onConfirm }) {
  Object.assign(dialog, {
    show: true, title, label, value, placeholder, confirmText, select, options, onConfirm,
  })
}
async function onMoveConfirm(folderId) {
  const fn = moveDialog.onConfirm
  moveDialog.show = false
  if (!fn) return
  try { await fn(folderId) } catch (e) { showToast(e.message, 'error') }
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

// ===== 全局搜索（Ctrl+K） =====
function openGlobalSearch() {
  if (!state.token || shareTokenFromUrl.value) return
  globalSearch.show = true
  globalSearch.results = []
  globalSearch.active = -1
  globalSearch.error = ''
  globalSearch.loading = false
}

function closeGlobalSearch() {
  globalSearch.show = false
  clearTimeout(globalSearchTimer)
}

function onGlobalSearchInput(value) {
  globalSearch.keyword = value
  clearTimeout(globalSearchTimer)
  globalSearch.results = []
  globalSearch.active = -1
  globalSearch.error = ''
  const keyword = value.trim()
  if (!keyword) {
    globalSearch.loading = false
    return
  }
  globalSearch.loading = true
  globalSearchTimer = setTimeout(async () => {
    try {
      globalSearch.results = await api.globalSearch(keyword, 50)
    } catch (e) {
      globalSearch.error = e.message || '搜索失败'
      globalSearch.results = []
    } finally {
      globalSearch.loading = false
      if (globalSearch.active >= globalSearch.results.length) globalSearch.active = globalSearch.results.length - 1
    }
  }, 250)
}

function moveGlobalActive(delta) {
  if (!globalSearch.results.length) {
    if (delta === 0 && globalSearch.results.length) selectGlobalResult(globalSearch.results[0])
    return
  }
  if (delta === 0) {
    const item = globalSearch.results[globalSearch.active] || globalSearch.results[0]
    selectGlobalResult(item)
    return
  }
  const len = globalSearch.results.length
  globalSearch.active = (globalSearch.active + delta + len) % len
}

function findFolderPath(nodes, id, path = []) {
  for (const node of nodes || []) {
    const next = [...path, node.id]
    if (node.id === id) return next
    const hit = findFolderPath(node.children, id, next)
    if (hit) return hit
  }
  return null
}

async function selectGlobalResult(item) {
  if (!item?.noteId) return
  await flushSave()
  closeGlobalSearch()
  closeLockedView()
  try {
    const note = await api.getNote(item.noteId)
    for (const folderId of findFolderPath(state.folders, note.folderId) || []) {
      if (!state.expandedFolders.includes(folderId)) state.expandedFolders.push(folderId)
    }
    if (note.folderId && note.folderId !== '0') {
      state.view = 'folder'
      state.folderId = note.folderId
      state.folderName = folderNames.value[note.folderId] || '文件夹'
      state.tagId = null
      state.tagName = ''
    } else {
      state.view = 'latest'
      state.folderId = null
      state.folderName = ''
      state.tagId = null
      state.tagName = ''
    }
    state.keyword = ''
    state.shareToken = ''
    state.shareUrl = ''
    await loadNotes()
    state.currentNote = note
    state.saveStatus = 'saved'
  } catch (e) {
    if (e?.code === 204006) openLockedView('note', item.noteId)
    else showToast(e.message || '打开笔记失败', 'error')
  }
}

function onKeydown(e) {
  const key = (e.key || '').toLowerCase()
  if ((e.ctrlKey || e.metaKey) && key === 'k') {
    e.preventDefault()
    if (globalSearch.show) closeGlobalSearch()
    else openGlobalSearch()
    return
  }
  if (globalSearch.show) {
    if (key === 'escape') { e.preventDefault(); closeGlobalSearch(); return }
    // 输入框里的方向键/回车由弹窗组件处理并 stopPropagation，这里只兜底其他焦点场景
    if (key === 'arrowdown') { e.preventDefault(); moveGlobalActive(1); return }
    if (key === 'arrowup') { e.preventDefault(); moveGlobalActive(-1); return }
    if (key === 'enter') { e.preventDefault(); moveGlobalActive(0); return }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (state.currentNote) saveCurrentNote()
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    noteListRef.value?.focusSearch()
  }
}

// 焦点是否在可输入/可编辑区域（这些区域的粘贴交给它们自己处理，避免冲突）
function isEditableTarget(el) {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  // md-editor-v3 等自定义编辑器内部
  if (el.closest && el.closest('.md-editor, [contenteditable="true"]')) return true
  return false
}

// 粘贴建笔记的标题：未命名 + 当前时间 yyyyMMddHHmmss
function untitledPastedTitle() {
  const d = new Date()
  return `未命名${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

// 粗判是否为代码：命中 script/import/function 等强特征，或多个代码符号特征
function looksLikeCode(text) {
  const sample = text.slice(0, 4000)
  const strong = [
    /<\s*script\b/i,
    /<\/?[a-zA-Z][\w-]*[\s/>]/,
    /^\s*(?:import|from|package|using|public|private|protected|class|interface|function|def|var|let|const|struct|enum)\b/m,
    /^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\b/im,
    /#include\s*</,
  ]
  if (strong.some((re) => re.test(sample))) return true
  const weak = [
    /=>/, /[{};]/, /\{\{[^}]+\}\}/, /\/\*[\s\S]*?\*\//, /^\s*[@#]\w+/m,
  ]
  return weak.filter((re) => re.test(sample)).length >= 2
}

// 猜测代码语言：让 md-editor-v3 / highlight.js 按语言高亮（代码块内标签不会被渲染，安全）
function detectCodeLanguage(text) {
  const s = text.slice(0, 4000)
  if (/<\s*(template|script|style)\b/i.test(s)) return 'html'
  if (/<\/?[a-zA-Z][\w-]*[\s/>]/.test(s)) return 'html'
  if (/^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\b/im.test(s)) return 'sql'
  if (/^\s*(?:package|public|private|protected|class|interface)\b/m.test(s)) return 'java'
  if (/^\s*(?:def|import)\b/m.test(s) && /:\s*$/m.test(s)) return 'python'
  if (/^\s*#include\s*</m.test(s)) return 'cpp'
  if (/\b(?:interface|enum|=>|async\s+function|const\s+\w+\s*=)/.test(s)) return 'javascript'
  return 'txt'
}

// 代码类粘贴内容包成带语言标记的围栏，避免 Markdown 把 <script>、{{ }} 当普通文本渲染，同时启用语法高亮
function wrapPastedText(text) {
  const raw = String(text).replace(/\r\n/g, '\n').replace(/\s+$/, '')
  if (!looksLikeCode(raw)) return raw
  let maxBackticks = 0
  for (const m of raw.matchAll(/`+/g)) maxBackticks = Math.max(maxBackticks, m[0].length)
  const fence = '`'.repeat(Math.max(3, maxBackticks + 1))
  return `${fence}${detectCodeLanguage(raw)}\n${raw}\n${fence}`
}

// 粘贴纯文本：创建 Markdown 笔记存数据库；代码自动包成带语言标记的代码块，标题用未命名+时间戳
async function createNoteFromPastedText(text) {
  const content = wrapPastedText(text)
  if (!content.trim()) return
  await flushSave()
  const folderId = state.view === 'folder' ? state.folderId : '0'
  try {
    const note = await api.createNote({
      title: untitledPastedTitle(),
      noteType: 'markdown',
      content,
      folderId,
    })
    await Promise.all([loadNotes(), loadFolders()])
    state.currentNote = note
    state.shareToken = ''; state.shareUrl = ''
    state.saveStatus = 'saved'
    showToast('已从剪贴板创建 Markdown 笔记')
    await nextTick()
    document.querySelector('.title-input')?.focus()
  } catch (e) {
    showToast('粘贴建笔记失败：' + e.message, 'error')
  }
}

// 全局粘贴：列表区域（或页面非输入区）Ctrl+V 时自动处理剪贴板内容。
// 有文件就上传（md 转笔记），否则纯文本直接建可编辑的 Markdown 笔记。
// 从资源管理器复制文件后焦点常在 body，因此挂在 document 上；编辑器/搜索框内粘贴不拦截。
function onGlobalPaste(e) {
  if (!state.token || shareTokenFromUrl.value) return
  if (isEditableTarget(e.target)) return
  const files = [...(e.clipboardData?.files || [])]
  if (files.length) {
    e.preventDefault()
    processUploadFiles(files, false) // 放到当前文件夹；md 自动转为可编辑的 Markdown 笔记
    return
  }
  const text = e.clipboardData?.getData('text/plain') || ''
  if (text.trim()) {
    e.preventDefault()
    createNoteFromPastedText(text)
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
  stopAutoSync() // 停止同步并清理定时器，缓存快照按用户保留便于下次恢复
  api.logout()
  state.user = null
  state.token = null
  state.notes = []
  state.folders = []
  state.tags = []
  state.currentNote = null
  clearUnlockTokens()
  closeLockedView()
  showToast('已退出登录')
}
</script>

<template>
  <ShareView v-if="shareTokenFromUrl" :token="shareTokenFromUrl" :api-host="shareApiHostFromUrl" />
  <AuthPage v-else-if="!state.user" @success="onAuthSuccess" />

  <div v-else class="app-shell" :class="'layout-' + state.layout">
    <SideBar
      v-if="state.layout !== 'one'"
      @new-note="createNote"
      @new-file-note="uploadFileNote"
      @new-folder="createFolder"
      @select-view="selectView"
      @select-folder="selectFolder"
      @select-folder-root="selectFolderRoot"
      @select-tag="selectTag"
      @new-tag="newTag"
      @delete-tag="deleteTag"
      @folder-menu="folderMenu"
      @show-menu="showMenu"
      @logout="logout"
      @open-profile="openProfile"
      @open-crypto-key="openCryptoKeySetting"
      @placeholder="placeholderMenu"
      @folders-changed="onFoldersChanged"
      @notes-moved="onNotesMoved"
    />

    <NoteList
      v-if="state.layout !== 'one'"
      ref="noteListRef"
      @select-note="selectNote"
      @create-note="createNoteMenu"
      @list-context-menu="showListMenu"
      @open-folder="selectFolder"
      @note-menu="noteMenu"
      @back="back"
      @search="onSearch"
      @restore-note="restoreNote"
      @delete-permanent="deletePermanent"
      @files-drop="onFilesDrop"
      @folders-changed="onFoldersChanged"
      @notes-moved="onNotesMoved"
    />

    <LockedView
      v-if="lockedView.show"
      :target-type="lockedView.targetType"
      :target-id="lockedView.targetId"
      :title="lockedView.title"
      @unlock="onUnlockSuccess"
      @cancel="onLockedCancel"
      @leave="lockedView.show = false"
    />
    <NoteEditor
      v-else
      @content-change="onContentChange"
      @file-change="onFileChange"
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
  <div v-if="menu.show" class="pop-menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" @click.stop @mouseleave="onMenuLeave">
    <template v-for="(item, idx) in menu.items" :key="idx">
      <div v-if="item.divider" class="pop-menu-divider" />
      <button v-else class="pop-menu-item" :class="{ danger: item.danger, 'sub-open': menu.subIndex === idx }"
              :disabled="item.disabled"
              @mouseenter="openSubmenu(item, idx, $event)"
              @click="item.children?.length ? openSubmenu(item, idx, $event) : (menu.show = false, item.action?.())">
        <Icon v-if="item.icon" :name="item.icon" :size="14" />
        <span>{{ item.label }}</span>
        <Icon v-if="item.arrow || item.children?.length" name="chevron-right" :size="13" class="pop-menu-arrow" />
      </button>
    </template>
  </div>
  <!-- 二级菜单（新建子菜单等） -->
  <div v-if="menu.show && menu.subIndex >= 0 && menu.items[menu.subIndex]?.children?.length"
       class="pop-menu" :style="{ left: menu.subX + 'px', top: menu.subY + 'px' }" @click.stop @mouseenter="clearTimeout(submenuTimer)">
    <template v-for="(sub, i) in menu.items[menu.subIndex].children" :key="i">
      <div v-if="sub.divider" class="pop-menu-divider" />
      <button v-else class="pop-menu-item" :class="{ danger: sub.danger }"
              @click="menu.show = false; sub.action?.()">
        <Icon v-if="sub.icon" :name="sub.icon" :size="14" />
        <span>{{ sub.label }}</span>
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

  <!-- 树形「移动到」弹窗 -->
  <MoveFolderDialog
    :show="moveDialog.show"
    :title="moveDialog.title"
    :folders="state.folders"
    :current="moveDialog.current"
    :value="moveDialog.value"
    :exclude-ids="moveDialog.excludeIds"
    @confirm="onMoveConfirm"
    @cancel="moveDialog.show = false"
  />

  <!-- Ctrl+K 全局搜索 -->
  <GlobalSearchModal
    :show="globalSearch.show"
    :model-value="globalSearch.keyword"
    :results="globalSearch.results"
    :loading="globalSearch.loading"
    :active-index="globalSearch.active"
    :error="globalSearch.error"
    :folder-names="folderNames"
    @update:model-value="onGlobalSearchInput"
    @close="closeGlobalSearch"
    @select="selectGlobalResult"
    @hover="(i) => globalSearch.active = i"
    @move="moveGlobalActive"
  />

  <!-- 阅读密码解锁 / AES 密钥设置 -->
  <UnlockModal
    :show="unlockState.show"
    :target-type="unlockState.targetType"
    :target-id="unlockState.targetId"
    @close="unlockState.show = false"
    @success="onUnlockSuccess"
  />
  <CryptoKeyModal
    :show="cryptoKeyState.show"
    :has-key="cryptoKeyState.hasKey"
    @close="cryptoKeyState.show = false"
    @success="() => { cryptoKeyState.show = false; showToast('加密密钥已更新') }"
  />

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
