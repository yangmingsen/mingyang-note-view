import axios from 'axios'

const TOKEN_KEY = 'mingyang_note_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

// 后端 API 根地址：由 .env.development / .env.production 的 VITE_API_BASE_URL 注入
// 开发环境 http://api.notev2test.yms.top/api；生产环境 http://api.notev2.yms.top/api
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api'

// 解锁 token 提供者：由 utils/app.js 注入，避免 request.js 反向依赖状态模块。
// 图片/附件等 <img src> 不能携带请求头，apiUrl 会把当前 token 以 query 参数附上。
let unlockTokenProvider = () => ''
export function setUnlockTokenProvider(provider) {
  unlockTokenProvider = typeof provider === 'function' ? provider : () => ''
}
function currentUnlockTokens() {
  try { return unlockTokenProvider() || '' } catch { return '' }
}

const NEED_UNLOCK = 204006

/** 从请求信息推断需要解锁的目标，供 App.vue 打开对应解锁弹窗 */
function inferUnlockTarget(config) {
  const url = config?.url || ''
  const params = config?.params || {}
  const noteMatch = url.match(/\/notes\/([^/?]+)/)
  if (noteMatch) return { targetType: 'note', targetId: decodeURIComponent(noteMatch[1]) }
  if (url.includes('/notes') && params.folderId) {
    return { targetType: 'folder', targetId: params.folderId }
  }
  return null
}

/**
 * 把以 / 开头的后端资源路径拼成完整访问地址。
 * 用于 img src / a href / Markdown 图片等不经过 axios baseURL 的场景，
 * 保证头像、背景图、正文图片、附件下载在 dev/prod 都指向同一 API 域名。
 * 已是完整 URL（http(s)/data/blob）则原样返回。
 */
export function apiUrl(path, baseUrl) {
  if (!path) return path
  if (/^(https?:\/\/|data:|blob:)/i.test(path)) return path
  const base = (baseUrl || API_BASE_URL).replace(/\/$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  const url = `${base}${p}`
  const tokens = currentUnlockTokens()
  if (!tokens) return url
  return `${url}${url.includes('?') ? '&' : '?'}unlock=${encodeURIComponent(tokens)}`
}

// 把正文里相对的文件地址（/api/files/{id}）展开为完整 API 地址，
// 用于富文本/Markdown 的展示与编辑态，保证「复制图片地址」得到可跨环境访问的绝对地址。
// 前导字符不能是 单词字符/:/，避免命中已完整 URL 中自带的 /api/files/ 段。
// baseUrl 可选：分享页按链接里的 api 参数指向局域网后端（默认走当前环境 API_BASE_URL）。
export function expandApiUrls(text, baseUrl) {
  if (!text || typeof text !== 'string') return text
  return text.replace(/(^|[^\w:/])(\/api\/files\/[A-Za-z0-9_-]+)/g,
    (m, pre, path) => `${pre}${apiUrl(path.replace(/^\/api/, ''), baseUrl)}`)
}

/**
 * 分享页专用 axios 实例：baseURL 指向分享链接里的 api 参数（http://<本机IP>:<后端端口>/api），
 * 绕过 env 固化的 API_BASE_URL（它在别人机器上解析不到），无需携带登录 token。
 * 响应统一拆 code/msg/data，非 200 抛错，行为与主 request 一致。
 */
export function createShareRequest(apiHost) {
  const baseURL = /^https?:\/\//i.test(apiHost) ? apiHost.replace(/\/$/, '') : `http://${apiHost}`
  const ins = axios.create({ baseURL: `${baseURL}/api`, timeout: 20000 })
  ins.interceptors.response.use(
    (response) => {
      const res = response.data
      if (res && res.code !== undefined && res.code !== 200) {
        return Promise.reject(new Error(res.msg || '请求失败'))
      }
      return res
    },
    (error) => Promise.reject(new Error(error.response?.data?.msg || error.message || '网络异常'))
  )
  return ins
}

// 保存时把当前环境 API 域名下的绝对文件地址收敛回相对路径，
// 使数据库正文与环境变量解耦（切 dev/prod 域名时旧笔记图片自动跟随新域名）。
export function collapseApiUrls(text) {
  if (!text || typeof text !== 'string') return text
  return text.split(apiUrl('/files/')).join('/api/files/')
}

const request = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
})

request.interceptors.request.use(
  (config) => {
    const token = getToken()
    if (token) config.headers.Authorization = `Bearer ${token}`
    const unlockTokens = currentUnlockTokens()
    if (unlockTokens) config.headers['X-Unlock-Token'] = unlockTokens
    return config
  },
  (error) => Promise.reject(error)
)

request.interceptors.response.use(
  (response) => {
    const res = response.data
    if (res && res.code !== undefined && res.code !== 200) {
      if (res.code === 401) {
        setToken(null)
        window.dispatchEvent(new CustomEvent('note:unauthorized'))
      }
      if (res.code === NEED_UNLOCK) {
        const target = inferUnlockTarget(response.config)
        window.dispatchEvent(new CustomEvent('note:locked', { detail: target }))
      }
      const err = new Error(res.msg || '请求失败')
      err.code = res.code
      return Promise.reject(err)
    }
    return res
  },
  (error) => {
    if (error.response?.status === 401) {
      setToken(null)
      window.dispatchEvent(new CustomEvent('note:unauthorized'))
    }
    return Promise.reject(new Error(error.response?.data?.msg || error.message || '网络异常'))
  }
)

export default request
