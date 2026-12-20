import { api } from '@/api'

/**
 * 系统参数缓存。
 * - 应用启动时调用 loadSystemConfigs() 拉取一次后端 t_sys_config 全量参数。
 * - 各功能模块通过 getConfig / getNumberConfig 读取，避免散落硬编码。
 * - 拉取失败时回退到内置默认值，保证功能可用（如 PDF 预览上限兜底 50MB）。
 */
const DEFAULTS = {
  'pdf.preview.max-size-mb': 50,
  'office.preview.max-size-mb': 50,
}

let configs = {}

/** 拉取并缓存系统参数（失败不抛错，用默认值兜底） */
export async function loadSystemConfigs() {
  try {
    configs = await api.getConfigs() || {}
  } catch (e) {
    configs = {}
  }
  return configs
}

/** 分享页用自身的 axios 实例（指向链接里的 api 参数）拉取参数后注入缓存 */
export function setConfigs(map) {
  configs = map || {}
}

/** 读取原始字符串参数 */
export function getConfig(key) {
  if (Object.prototype.hasOwnProperty.call(configs, key)) return configs[key]
  return DEFAULTS[key]
}

/** 读取数值型参数，非法值回退默认值 */
export function getNumberConfig(key) {
  const raw = getConfig(key)
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return Number(DEFAULTS[key]) || 0
  return n
}

/** PDF 预览最大文件大小（MB） */
export function pdfPreviewMaxMB() {
  return getNumberConfig('pdf.preview.max-size-mb')
}

/** Office 预览最大文件大小（MB） */
export function officePreviewMaxMB() {
  return getNumberConfig('office.preview.max-size-mb')
}
