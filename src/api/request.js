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

/**
 * 把以 / 开头的后端资源路径拼成完整访问地址。
 * 用于 img src / a href / Markdown 图片等不经过 axios baseURL 的场景，
 * 保证头像、背景图、正文图片、附件下载在 dev/prod 都指向同一 API 域名。
 * 已是完整 URL（http(s)/data/blob）则原样返回。
 */
export function apiUrl(path) {
  if (!path) return path
  if (/^(https?:\/\/|data:|blob:)/i.test(path)) return path
  const base = API_BASE_URL.replace(/\/$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base}${p}`
}

const request = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
})

request.interceptors.request.use(
  (config) => {
    const token = getToken()
    if (token) config.headers.Authorization = `Bearer ${token}`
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
      return Promise.reject(new Error(res.msg || '请求失败'))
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
