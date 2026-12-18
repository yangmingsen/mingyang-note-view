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
  async updateLayout(layoutMode) {
    const res = await request.put('/auth/layout', { layoutMode })
    return res.data
  },
  logout() {
    setToken(null)
  },

  // 通用文件上传（图片/附件）：返回 fileId/downloadUrl/viewUrl/accessUrl
  async uploadFile(file) {
    const form = new FormData()
    form.append('file', file)
    const res = await request.post('/files/upload', form, { timeout: 120000 })
    return res.data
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
}
