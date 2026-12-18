import { reactive } from 'vue'
import { getToken } from '@/api/request'
import defaultAvatar from '@/assets/avatar-default.png'

const LAYOUT_KEY = 'mingyang_note_layout'
const BLUR_KEY = 'mingyang_note_bg_blur'

// 背景模糊度：0 = 清晰透出，数值越大越朦胧；默认 2px（接近有道云原版）
export const DEFAULT_BG_BLUR = 2

export function readBgBlur() {
  const raw = localStorage.getItem(BLUR_KEY)
  if (raw === null || raw === '') return DEFAULT_BG_BLUR
  const v = Number(raw)
  return Number.isFinite(v) && v >= 0 && v <= 24 ? v : DEFAULT_BG_BLUR
}

// 把模糊度写入 CSS 变量，所有面板统一使用
export function applyBgBlur(px) {
  document.documentElement.style.setProperty('--bg-blur', `${px}px`)
}

export function setBgBlur(px) {
  const v = Math.max(0, Math.min(24, Number(px) || 0))
  state.bgBlur = v
  localStorage.setItem(BLUR_KEY, String(v))
  applyBgBlur(v)
}

// 默认头像资源；用户上传/设置后 state.user.avatar 会保存服务端返回的头像地址
export const DEFAULT_AVATAR = defaultAvatar

// 默认背景图（用户提供的测试图）；backgroundImage 为 'none' 表示主动关闭背景
export const DEFAULT_BACKGROUND = 'http://api.note.yms.top/note/file/tmpView?id=2060571078334443521'

/**
 * 统一解析当前用户头像。
 * 后端 user.avatar 现在保存的是文件服务器返回的 fileId（随机 UUID），
 * 通过 /api/files/{fileId} 流式访问；同时兼容历史 http(s)/data URL。
 */
export function userAvatar(user = state.user) {
  const avatar = user?.avatar
  if (!avatar) return DEFAULT_AVATAR
  // 完整 URL 或 dataURL：直接使用
  if (/^(https?:\/\/|data:|blob:)/i.test(avatar)) return avatar
  // 其余按文件服务器 fileId 处理
  return `/api/files/${encodeURIComponent(avatar)}`
}

/**
 * 统一解析当前用户的背景图地址。
 * 后端 user.backgroundImage 可能是文件服务器 fileId、http(s) 外部地址，或 'none'（已关闭）。
 * 未设置时返回默认花朵背景，让界面直接呈现背景图效果。
 */
export function userBackground(user = state.user) {
  const bg = user?.backgroundImage
  if (bg === 'none') return ''
  if (!bg) return DEFAULT_BACKGROUND
  if (/^(https?:\/\/|data:|blob:)/i.test(bg)) return bg
  return `/api/files/${encodeURIComponent(bg)}`
}

export const state = reactive({
  token: getToken(),
  user: null,
  layout: localStorage.getItem(LAYOUT_KEY) || 'three',
  bgBlur: readBgBlur(),
  // 当前视图
  view: 'latest',
  viewLabel: '最新',
  folderId: null,
  folderName: '',
  tagId: null,
  tagName: '',
  keyword: '',
  // 数据
  folders: [],
  tags: [],
  notes: [],
  currentNote: null,
  expandedFolders: [],
  // 编辑状态
  saveStatus: 'saved', // saved | saving | unsaved
  lastSavedAt: '',
  shareToken: '',
  // UI
  layoutPopover: false,
  folderPopover: false,
})

export const toast = reactive({ items: [] })

export function showToast(message, type = 'info') {
  const id = Date.now() + Math.random()
  toast.items.push({ id, message, type })
  setTimeout(() => {
    const idx = toast.items.findIndex((t) => t.id === id)
    if (idx !== -1) toast.items.splice(idx, 1)
  }, 2600)
}

export function setLayout(mode) {
  state.layout = mode
  localStorage.setItem(LAYOUT_KEY, mode)
  state.layoutPopover = false
  state.folderPopover = false
}

export function pad(n) {
  return String(n).padStart(2, '0')
}

export function formatDate(value, withTime = false) {
  if (!value) return ''
  const d = new Date(String(value).replace(/-/g, '/'))
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (withTime) {
    return sameDay
      ? `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`
      : `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`
}

export function formatSize(html) {
  const bytes = new Blob([html || '']).size
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function stripHtml(html) {
  return (html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
}

export function flattenFolders(nodes, arr = []) {
  for (const n of nodes || []) {
    arr.push(n)
    if (n.children?.length) flattenFolders(n.children, arr)
  }
  return arr
}
