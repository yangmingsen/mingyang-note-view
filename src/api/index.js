import request, { setToken } from './request'

export const api = {
  // ===== 认证 =====
  async login(username, password) {
    const res = await request.post('/auth/login', { username, password })
    setToken(res.data.token)
    return res.data
  },
  async register(payload) {
    const res = await request.post('/auth/register', payload)
    setToken(res.data.token)
    return res.data
  },
  async me() {
    const res = await request.get('/auth/me')
    return res.data
  },
  async updateProfile(payload) {
    const res = await request.put('/auth/profile', payload)
    return res.data
  },
  // 上传头像（fileId 会写入 user.avatar，返回 fileId/downloadUrl/viewUrl/accessUrl/user）
  async uploadAvatar(file) {
    const form = new FormData()
    form.append('file', file)
    const res = await request.post('/auth/avatar', form)
    return res.data
  },
  // 上传背景图（fileId 写入 user.backgroundImage，返回 accessUrl/user）
  async uploadBackground(file) {
    const form = new FormData()
    form.append('file', file)
    const res = await request.post('/auth/background', form, { timeout: 120000 })
    return res.data
  },
  // 用外部图片地址设置背景；传空字符串恢复默认，传 'none' 关闭背景
  async setBackground(url) {
    const res = await request.put('/auth/background', { backgroundImage: url })
    // 后端直接返回 user 对象，统一包装成 { user } 与 uploadAvatar 保持一致
    return { user: res.data }
  },
  async updateLayout(layoutMode) {
    const res = await request.put('/auth/layout', { layoutMode })
    return res.data
  },
  logout() {
    setToken(null)
  },

  // 通用文件上传（图片/附件）：返回 fileId/downloadUrl/viewUrl/accessUrl
  // bizType/bizId 会写入后端 t_file_resource，便于追溯资源归属
  async uploadFile(file, { bizType, bizId } = {}) {
    const form = new FormData()
    form.append('file', file)
    if (bizType) form.append('bizType', bizType)
    if (bizId) form.append('bizId', bizId)
    const res = await request.post('/files/upload', form, { timeout: 120000 })
    return res.data
  },
  // 查询当前用户上传的文件资源记录
  async listFileResources(params = {}) {
    const res = await request.get('/files/resources', { params })
    return res.data
  },
  // 读取文件笔记的文本预览：{text, content, language, truncated, fileName, source}
  async fileTextPreview(fileId, name) {
    const res = await request.get(`/files/${encodeURIComponent(fileId)}/text`, { params: { name: name || '' } })
    return res.data
  },
  // ===== 系统参数（非敏感配置，无需登录） =====
  async getConfigs() {
    const res = await request.get('/configs')
    return res.data || {}
  },

  // ===== 文件夹 =====
  async folderTree() {
    const res = await request.get('/folders/tree')
    return res.data
  },
  async createFolder(payload) {
    const res = await request.post('/folders', payload)
    return res.data
  },
  async updateFolder(id, payload) {
    const res = await request.put(`/folders/${id}`, payload)
    return res.data
  },
  async deleteFolder(id) {
    const res = await request.delete(`/folders/${id}`)
    return res.data
  },

  // ===== 笔记 =====
  async listNotes(params = {}) {
    const res = await request.get('/notes', { params })
    return res.data
  },
  async getNote(id) {
    const res = await request.get(`/notes/${id}`)
    return res.data
  },
  async createNote(payload) {
    const res = await request.post('/notes', payload)
    return res.data
  },
  // 上传文件生成 file 类型笔记（FormData：file + folderId + 可选 title）
  async createFileNote(formData) {
    const res = await request.post('/notes/file', formData, { timeout: 120000 })
    return res.data
  },
  async updateNote(id, payload) {
    const res = await request.put(`/notes/${id}`, payload)
    return res.data
  },
  async trashNote(id) {
    const res = await request.delete(`/notes/${id}`)
    return res.data
  },
  async restoreNote(id) {
    const res = await request.post(`/notes/${id}/restore`)
    return res.data
  },
  async deleteNotePermanent(id) {
    const res = await request.delete(`/notes/${id}/permanent`)
    return res.data
  },
  async starNote(id, starred) {
    const res = await request.put(`/notes/${id}/star`, { starred })
    return res.data
  },
  async moveNote(id, folderId) {
    const res = await request.put(`/notes/${id}/move`, { folderId })
    return res.data
  },
  async setNoteTags(id, tagIds) {
    const res = await request.put(`/notes/${id}/tags`, { tagIds })
    return res.data
  },
  // 全局搜索（Lucene）：返回高亮片段，不返回正文
  async globalSearch(keyword, limit = 50) {
    const res = await request.get('/search', { params: { q: keyword, limit } })
    return res.data
  },

  // ===== 阅读密码 / AES 密钥 =====
  async encryptTarget(targetType, targetId) {
    const res = await request.post('/access/encrypt', { targetType, targetId })
    return res.data
  },
  async setReadingPassword(targetType, targetId, password) {
    const res = await request.post('/access/password', { targetType, targetId, password })
    return res.data
  },
  async cancelReadingPassword(targetType, targetId, password) {
    const res = await request.delete('/access/password', { data: { targetType, targetId, password } })
    return res.data
  },
  async unlock(targetType, targetId, password) {
    const res = await request.post('/access/unlock', { targetType, targetId, password })
    return res.data
  },
  async revokeUnlockTokens(tokens) {
    if (!tokens || !tokens.length) return
    const res = await request.post('/access/revoke', tokens)
    return res.data
  },
  async cryptoKeyStatus() {
    const res = await request.get('/access/crypto-key/status')
    return res.data
  },
  async setCryptoKey(oldKey, newKey) {
    const res = await request.post('/access/crypto-key', { oldKey, newKey })
    return res.data
  },

  // ===== 标签 =====
  async listTags() {
    const res = await request.get('/tags')
    return res.data
  },
  async createTag(name) {
    const res = await request.post('/tags', { name })
    return res.data
  },
  async deleteTag(id) {
    const res = await request.delete(`/tags/${id}`)
    return res.data
  },

  // ===== 分享 =====
  async createShare(noteId) {
    const res = await request.post(`/notes/${noteId}/share`)
    return res.data
  },
  async cancelShare(noteId) {
    const res = await request.delete(`/notes/${noteId}/share`)
    return res.data
  },
  async getSharedNote(token) {
    const res = await request.get(`/share/${token}`)
    return res.data
  },

  // ===== UI 状态快照（本地缓存优先，缺失时回源数据库） =====
  async getState() {
    const res = await request.get('/state')
    return res.data
  },
  async saveState(stateJson) {
    const res = await request.put('/state', { stateJson })
    return res.data
  },
}
