import { reactive } from 'vue'
import { getToken, apiUrl, setUnlockTokenProvider } from '@/api/request'
import defaultAvatar from '@/assets/avatar-default.png'

const LAYOUT_KEY = 'mingyang_note_layout'
const BLUR_KEY = 'mingyang_note_bg_blur'

// 背景模糊度：0 = 淡雅磨砂（参考有道云主题：背景轻微柔化+白雾，文字清晰），数值越大越朦胧
export const DEFAULT_BG_BLUR = 0

export function readBgBlur() {
  const raw = localStorage.getItem(BLUR_KEY)
  if (raw === null || raw === '') return DEFAULT_BG_BLUR
  const v = Number(raw)
  return Number.isFinite(v) && v >= 0 && v <= 24 ? v : DEFAULT_BG_BLUR
}

// 把模糊度写入 CSS 变量，并让白色蒙版随模糊度联动：
// 0 → 蒙版 0.5（完全对齐参考项目 my-note-view 的 .container 白蒙版，清晰原图+淡雅）；
// 越大蒙版越厚、面板模糊越强、越朦胧。
// 关键：背景图本身是纯净清晰原图，不加任何 filter/白雾（否则发糊），
// 淡雅感只靠这层 0.5 白蒙版实现。
export function applyBgBlur(px) {
  const root = document.documentElement
  root.style.setProperty('--bg-blur', `${px}px`)
  const alpha = Math.min(0.94, 0.5 + px * 0.018)
  root.style.setProperty('--bg-panel-alpha', String(alpha))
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
  return apiUrl(`/files/${encodeURIComponent(avatar)}`)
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
  return apiUrl(`/files/${encodeURIComponent(bg)}`)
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
  shareUrl: '', // 后端生成的局域网分享链接（含 token/api 参数）
  // 阅读密码临时解锁 token：仅内存保存，刷新/退出后需要重新输入
  unlockTokens: {},
  // UI
  layoutPopover: false,
  folderPopover: false,
})

// 图片/附件等 <img src> 不能带请求头，apiUrl 用这个 provider 把当前解锁 token 追加到 URL
setUnlockTokenProvider(() => Object.values(state.unlockTokens).filter(Boolean).join(','))

export function unlockKey(targetType, targetId) {
  return `${targetType}:${targetId}`
}

export function saveUnlockToken(targetType, targetId, token) {
  if (targetType && targetId && token) state.unlockTokens[unlockKey(targetType, targetId)] = token
}

/** 取出并移除某个目标的解锁 token，返回原文用于通知后端撤销 */
export function takeUnlockToken(targetType, targetId) {
  const key = unlockKey(targetType, targetId)
  const token = state.unlockTokens[key]
  if (token) delete state.unlockTokens[key]
  return token || null
}

/** 清空全部解锁 token，返回被移除的 token 原文 */
export function clearUnlockTokens() {
  const tokens = Object.values(state.unlockTokens).filter(Boolean)
  state.unlockTokens = {}
  return tokens
}

export const toast = reactive({ items: [] })

export function showToast(message, type = 'info') {
  const id = Date.now() + Math.random()
  toast.items.push({ id, message, type })
  setTimeout(() => {
    const idx = toast.items.findIndex((t) => t.id === id)
    if (idx !== -1) toast.items.splice(idx, 1)
  }, 2000)
}

/** 复制文本到剪贴板：优先 Clipboard API，失败降级隐藏 textarea + execCommand */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch (_) { /* 非安全上下文/权限拒绝时降级 */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;left:-9999px;top:0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (_) {
    return false
  }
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
