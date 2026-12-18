import { watch } from 'vue'
import { api } from '@/api'
import { state } from './app'

/**
 * 前端 UI 状态缓存与同步。
 *
 * 策略（本地优先）：
 *   1. 状态变更后先写浏览器 localStorage（按用户隔离），即时生效、无网络依赖；
 *   2. 后台定时（默认 30s）把快照同步到服务端 t_user_state，换设备也能恢复；
 *   3. 启动时先读本地缓存，本地没有再回填服务端快照，最后才回退到全量接口。
 *
 * 快照只保存“现场”所需字段：布局、当前视图、当前笔记及其正文、目录列表等，
 * 不保存 token / 用户信息（这些由 /auth/me 负责）。
 */
const KEY_PREFIX = 'mingyang_note_state_'
const MAX_LOCAL_BYTES = 1_500_000       // 本地缓存上限，避免超出 localStorage 配额
const SYNC_INTERVAL = 30_000            // 服务端同步周期 30s
const LOCAL_DEBOUNCE = 500              // 本地写入防抖

let currentUserId = ''
let localTimer = null
let syncTimer = null
let stopWatch = null
let removeHideListeners = null
let dirty = false
let flushing = false

function cacheKey(userId) {
  return `${KEY_PREFIX}${userId || 'anonymous'}`
}

/** 抓取当前可序列化的 UI 现场 */
export function captureState() {
  const snap = {
    version: 2,
    savedAt: Date.now(),
    layout: state.layout,
    bgBlur: state.bgBlur,
    view: state.view,
    viewLabel: state.viewLabel,
    folderId: state.folderId,
    folderName: state.folderName,
    tagId: state.tagId,
    tagName: state.tagName,
    keyword: state.keyword,
    expandedFolders: [...(state.expandedFolders || [])],
    currentNoteId: state.currentNote?.id || null,
    saveStatus: state.saveStatus,
    lastSavedAt: state.lastSavedAt,
    // 列表快照：用于离线/懒加载即时展示
    folders: state.folders || [],
    tags: state.tags || [],
    notes: state.notes || [],
    // 当前笔记含正文，保证恢复后“当前内容显示”与离开时一致
    currentNote: state.currentNote || null,
  }
  // 体积保护：超大时优先丢弃列表缓存，仅保留现场与当前笔记
  let json = JSON.stringify(snap)
  if (json.length > MAX_LOCAL_BYTES) {
    snap.folders = []
    snap.tags = []
    snap.notes = []
    json = JSON.stringify(snap)
  }
  return snap
}

/** 读取本地缓存快照（同步、可能抛错的解析统一吞掉） */
export function loadLocalSnapshot(userId) {
  try {
    const raw = localStorage.getItem(cacheKey(userId))
    if (!raw) return null
    const snap = JSON.parse(raw)
    return snap && snap.version === 2 ? snap : null
  } catch {
    return null
  }
}

/** 写本地缓存快照 */
export function saveLocalSnapshot(userId, snap) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(snap || captureState()))
  } catch {
    // 配额不足等：忽略，不影响主流程
  }
}

/** 清除本地缓存快照 */
export function clearLocalSnapshot(userId) {
  try { localStorage.removeItem(cacheKey(userId)) } catch { /* 忽略 */ }
}

/**
 * 恢复现场：本地缓存优先 → 服务端快照 → null。
 * 返回快照对象（已解析），调用方决定是否 apply。
 */
export async function restoreSnapshot(userId) {
  const local = loadLocalSnapshot(userId)
  if (local) return { snapshot: local, source: 'local' }
  try {
    const res = await api.getState()
    const raw = res?.stateJson
    if (raw) {
      const snap = JSON.parse(raw)
      if (snap && snap.version === 2) {
        saveLocalSnapshot(userId, snap) // 回填本地，后续都走缓存
        return { snapshot: snap, source: 'server' }
      }
    }
  } catch {
    // 服务端不可用时静默回退到默认加载
  }
  return { snapshot: null, source: 'none' }
}

/** 把快照应用到全局 state；dataRefreshHandle 用于校验恢复的当前笔记是否仍有效 */
export function applySnapshot(snap) {
  if (!snap || snap.version !== 2) return
  state.layout = snap.layout || 'three'
  if (typeof snap.bgBlur === 'number') state.bgBlur = snap.bgBlur
  state.view = snap.view || 'latest'
  state.viewLabel = snap.viewLabel || '最新'
  state.folderId = snap.folderId || null
  state.folderName = snap.folderName || ''
  state.tagId = snap.tagId || null
  state.tagName = snap.tagName || ''
  state.keyword = snap.keyword || ''
  state.expandedFolders = Array.isArray(snap.expandedFolders) ? snap.expandedFolders : []
  state.folders = Array.isArray(snap.folders) ? snap.folders : []
  state.tags = Array.isArray(snap.tags) ? snap.tags : []
  state.notes = Array.isArray(snap.notes) ? snap.notes : []
  state.currentNote = snap.currentNote || null
  state.saveStatus = snap.saveStatus || 'saved'
  state.lastSavedAt = snap.lastSavedAt || ''
}

/** 立即把当前现场写入本地缓存 */
export function flushLocal() {
  if (!currentUserId) return
  clearTimeout(localTimer)
  saveLocalSnapshot(currentUserId, captureState())
}

/** 把当前现场同步到服务端（失败静默，下次周期重试） */
export async function syncRemote() {
  if (!currentUserId || flushing) return
  flushing = true
  try {
    const json = JSON.stringify(captureState())
    await api.saveState(json)
    dirty = false
    flushLocal()
  } catch {
    // 网络异常：保留 dirty，下个周期继续尝试
  } finally {
    flushing = false
  }
}

/**
 * 启动自动同步：监听状态变化 → 防抖写本地 + 标记脏；
 * 定时器周期同步服务端；页面隐藏/关闭前尽力冲刷。
 * 与 stopAutoSync 配对使用（登出/卸载时清理）。
 */
export function beginAutoSync(userId) {
  stopAutoSync()
  currentUserId = userId || ''
  if (!currentUserId) return

  const onChange = () => {
    dirty = true
    clearTimeout(localTimer)
    localTimer = setTimeout(flushLocal, LOCAL_DEBOUNCE)
  }
  stopWatch = watch(
    () => ({
      layout: state.layout,
      bgBlur: state.bgBlur,
      view: state.view,
      viewLabel: state.viewLabel,
      folderId: state.folderId,
      folderName: state.folderName,
      tagId: state.tagId,
      tagName: state.tagName,
      keyword: state.keyword,
      expandedFolders: state.expandedFolders,
      folders: state.folders,
      tags: state.tags,
      notes: state.notes,
      currentNote: state.currentNote,
      saveStatus: state.saveStatus,
    }),
    onChange,
    { deep: true }
  )

  syncTimer = setInterval(() => {
    if (dirty) syncRemote()
  }, SYNC_INTERVAL)

  const onHide = () => {
    flushLocal()
    if (dirty) syncRemote()
  }
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', onHide)
  removeHideListeners = () => {
    window.removeEventListener('pagehide', onHide)
    document.removeEventListener('visibilitychange', onHide)
  }
}

export function stopAutoSync() {
  if (removeHideListeners) {
    removeHideListeners()
    removeHideListeners = null
  }
  if (localTimer) { clearTimeout(localTimer); localTimer = null }
  if (syncTimer) { clearInterval(syncTimer); syncTimer = null }
  if (stopWatch) { stopWatch(); stopWatch = null }
  currentUserId = ''
  dirty = false
}
