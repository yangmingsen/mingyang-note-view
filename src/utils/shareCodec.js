// 分享链接查询串编解码：
// 后端 ShareServiceImpl 把 "token=xxx&api=ip:port" 整体做 base64url（无 padding）编码，
// 于是分享链接形如 /share/{noteId}?<blob>，不再明文暴露 token / api。
// 这里在分享页启动时把 blob 还原成明文，并兼容历史的明文格式。

/** base64url 解码（无 padding）为 UTF-8 字符串；失败返回空串 */
export function decodeBase64Url(blob) {
  if (!blob || typeof blob !== 'string') return ''
  try {
    let s = blob.replace(/-/g, '+').replace(/_/g, '/')
    while (s.length % 4) s += '='
    const binary = atob(s)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    return new TextDecoder('utf-8').decode(bytes)
  } catch (e) {
    return ''
  }
}

/**
 * 解析分享链接里的 token / apiHost。
 * 新格式：/share/{noteId}?<blob>  —— query 只有一段 base64url 密文，不含 '='；
 * 旧格式：?token=xxx&api=ip:port 或 ?share=xxx —— 明文查询参数。
 * 返回 { token, apiHost }。
 */
export function parseShareQuery() {
  const raw = window.location.search.replace(/^\?/, '')
  const isSharePath = /\/share\//.test(window.location.pathname)
  if (!raw) return { token: '', apiHost: '' }

  // 新格式：/share/{noteId}?<blob>，整段 query 是 base64url 密文（不含 '=' padding）
  if (isSharePath && !raw.includes('=')) {
    const plain = decodeBase64Url(raw)
    if (plain) {
      const p = new URLSearchParams(plain)
      const token = p.get('token') || ''
      if (token) return { token, apiHost: p.get('api') || '' }
    }
  }

  // 旧格式1：/share/{noteId}?token=..&api=..
  if (isSharePath) {
    const p = new URLSearchParams(raw)
    const token = p.get('token') || ''
    if (token) return { token, apiHost: p.get('api') || '' }
  }

  // 旧格式2：/?share=xxx
  const params = new URLSearchParams(raw)
  const share = params.get('share') || ''
  return { token: share, apiHost: params.get('api') || '' }
}
