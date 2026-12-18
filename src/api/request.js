import axios from 'axios'

const TOKEN_KEY = 'mingyang_note_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

const request = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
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
