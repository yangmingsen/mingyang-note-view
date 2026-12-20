<script setup>
import { ref, computed, onMounted } from 'vue'
import { MdPreview } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import Icon from './Icon.vue'
import CodeViewer from './CodeViewer.vue'
import ImageViewer from './ImageViewer.vue'
import PdfViewer from './PdfViewer.vue'
import OfficeViewer from './OfficeViewer.vue'
import MindMapEditor from './MindMapEditor.vue'
import WhiteboardEditor from './WhiteboardEditor.vue'
import SheetEditor from './SheetEditor.vue'
import { api } from '@/api'
import { createShareRequest, expandApiUrls } from '@/api/request'
import { formatDate } from '@/utils/app'
import { fileCategory } from '@/utils/fileIcon'
import { setConfigs, pdfPreviewMaxMB, officePreviewMaxMB } from '@/config/systemConfig'

// token 来自 URL；apiHost 是分享链接里的 `api` 参数（<本机IP>:<后端端口>），
// 转发到局域网后端，避开 env 固化的 API_BASE_URL（别人机器解析不到域名）。
const props = defineProps({
  token: { type: String, required: true },
  apiHost: { type: String, default: '' },
})

const note = ref(null)
const error = ref('')
const loading = ref(true)

// 分享页专用请求实例：有 apiHost 时直连链接里的后端，否则回退到默认 api（兼容旧 ?share= 链接）
const shareReq = props.apiHost ? createShareRequest(props.apiHost) : null

// 资源 URL 统一走分享后端；正文里的 /api/files/{id} 展开到同一后端
const fileBase = computed(() => props.apiHost
  ? (/^https?:\/\//i.test(props.apiHost) ? props.apiHost.replace(/\/$/, '') : `http://${props.apiHost}`)
  : '')
const fileUrl = computed(() => note.value?.fileId && fileBase.value
  ? `${fileBase.value}/api/files/${encodeURIComponent(note.value.fileId)}` : '')
const displayContent = computed(() => expandApiUrls(note.value?.content || '', fileBase.value ? `${fileBase.value}/api` : undefined))

const fileName = computed(() => note.value?.fileName || note.value?.title || '')
const category = computed(() => fileCategory(fileName.value))
const isImageNote = computed(() => note.value?.noteType === 'file' && category.value === 'image')
const isPdfNote = computed(() => note.value?.noteType === 'file' && category.value === 'pdf')
const isPdfTooLarge = computed(() => {
  const size = Number(note.value?.fileSize || 0)
  return size > 0 && size > pdfPreviewMaxMB() * 1024 * 1024
})
const officeKind = computed(() => ({ word: 'word', excel: 'excel', ppt: 'ppt' }[category.value] || ''))
const officeUnsupported = computed(() => {
  if (note.value?.noteType !== 'file') return false
  const ext = fileName.value.toLowerCase().split('.').pop()
  return ext === 'doc' || ext === 'ppt' || ext === 'xls'
})
const isOfficeNote = computed(() => !!officeKind.value && !officeUnsupported.value && note.value?.noteType === 'file')
const isOfficeTooLarge = computed(() => {
  const size = Number(note.value?.fileSize || 0)
  return size > 0 && size > officePreviewMaxMB() * 1024 * 1024
})
const textPreview = ref(null)
const textLoading = ref(false)

function goHome() {
  window.location.href = '/'
}

async function loadTextPreview() {
  const n = note.value
  if (!n || n.noteType !== 'file' || !n.fileId || isImageNote.value || isPdfNote.value || officeKind.value) {
    textPreview.value = null
    return
  }
  textLoading.value = true
  textPreview.value = null
  try {
    const res = shareReq
      ? (await shareReq.get(`/files/${encodeURIComponent(n.fileId)}/text`, { params: { name: fileName.value } }))?.data
      : await api.fileTextPreview(n.fileId, fileName.value)
    textPreview.value = res?.text ? res : null
  } catch (_) {
    textPreview.value = null
  } finally {
    textLoading.value = false
  }
}

onMounted(async () => {
  try {
    // 分享页未登录：系统参数（预览大小上限）走同一匿名后端拉取
    try {
      const cfg = shareReq ? (await shareReq.get('/configs'))?.data : await api.getConfigs()
      if (cfg) setConfigs(cfg)
    } catch (_) { /* 拉取失败用内置默认值 */ }

    note.value = shareReq
      ? (await shareReq.get(`/share/${encodeURIComponent(props.token)}`))?.data
      : await api.getSharedNote(props.token)
    await loadTextPreview()
  } catch (e) {
    error.value = e.message || '分享内容加载失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="share-page">
    <header class="share-header">
      <div class="share-brand"><Icon name="file-text" :size="18" /> 明阳云笔记 · 分享</div>
      <button class="btn btn-primary btn-sm" @click="goHome">打开明阳云笔记</button>
    </header>
    <div class="share-body">
      <div v-if="loading" class="share-tip">加载中...</div>
      <div v-else-if="error" class="share-tip error">{{ error }}</div>
      <template v-else-if="note">
        <h1>{{ note.title }}</h1>
        <div class="share-meta">最后更新：{{ formatDate(note.updateTime, true) }}</div>

        <!-- Markdown：只读预览 -->
        <MdPreview
          v-if="note.noteType === 'markdown'"
          :model-value="displayContent"
          preview-theme="github"
          language="zh-CN"
        />

        <!-- 富文本：只读 HTML -->
        <div v-else-if="note.noteType === 'rich_text'" class="note-content" v-html="displayContent" />

        <!-- 脑图：只读画布，可缩放/拖动，但不能编辑节点 -->
        <div v-else-if="note.noteType === 'mindmap'" class="share-mindmap">
          <MindMapEditor :model-value="note.content || ''" :readonly="true" />
        </div>

        <!-- 白板：Excalidraw 只读视图，可缩放/拖动，不能编辑 -->
        <div v-else-if="note.noteType === 'whiteboard'" class="share-mindmap">
          <WhiteboardEditor :model-value="note.content || ''" :readonly="true" />
        </div>

        <!-- 表格：Univer 只读视图，可查看/选中/复制单元格，不能编辑 -->
        <div v-else-if="note.noteType === 'sheet'" class="share-mindmap">
          <SheetEditor :model-value="note.content || ''" :readonly="true" />
        </div>

        <!-- 文件类型：复用编辑器的只读查看器，全部只读、无编辑入口 -->
        <div v-else-if="note.noteType === 'file'" class="share-file-view">
          <ImageViewer v-if="isImageNote" :src="fileUrl" :file-name="fileName" />
          <PdfViewer
            v-else-if="isPdfNote && !isPdfTooLarge"
            :src="fileUrl"
            :file-name="fileName"
          />
          <div v-else-if="isPdfNote && isPdfTooLarge" class="share-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该 PDF 超过 {{ pdfPreviewMaxMB() }} MB，暂不支持在线预览</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <OfficeViewer
            v-else-if="isOfficeNote && !isOfficeTooLarge"
            :src="fileUrl"
            :file-name="fileName"
            :kind="officeKind"
          />
          <div v-else-if="officeUnsupported" class="share-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该格式（{{ fileName.split('.').pop().toUpperCase() }}）暂不支持在线预览，请下载后查看</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <div v-else-if="officeKind && isOfficeTooLarge" class="share-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该文档超过 {{ officePreviewMaxMB() }} MB，暂不支持在线预览</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
          <div v-else-if="textLoading" class="share-placeholder">
            <Icon name="cloud" :size="30" />
            <p>正在读取文件内容…</p>
          </div>
          <CodeViewer
            v-else-if="textPreview"
            :content="textPreview.content"
            :language="textPreview.language"
            :file-name="textPreview.fileName"
            :truncated="textPreview.truncated"
          />
          <div v-else class="share-placeholder not-support">
            <div class="warn-icon">!</div>
            <p>该文件暂不支持在线预览.</p>
            <a v-if="fileUrl" class="btn btn-primary btn-sm" :href="fileUrl" target="_blank" rel="noopener" download>打开 / 下载</a>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.share-page { width: 100%; height: 100%; display: flex; flex-direction: column; background: #fff; }
.share-header {
  display: flex; align-items: center; justify-content: space-between;
  height: 52px; padding: 0 32px; border-bottom: 1px solid var(--border);
}
.share-brand { display: flex; align-items: center; gap: 8px; font-weight: 600; color: var(--primary); }
.share-body { flex: 1; overflow-y: auto; padding: 40px 32px 80px; }
.share-body > h1 { font-size: 26px; margin: 0 0 10px; }
.share-meta { font-size: 12px; color: var(--text-muted); margin-bottom: 26px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
.share-body :deep(.note-content) { max-width: 860px; margin: 0 auto; }
.share-tip { text-align: center; padding: 80px 0; color: var(--text-muted); }
.share-tip.error { color: var(--danger, #e05252); }
.share-mindmap { display: flex; height: calc(100vh - 210px); min-height: 520px; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
.share-file-view { width: 100%; }
.share-placeholder {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  padding: 80px 20px; color: var(--text-muted); text-align: center;
}
.share-placeholder .warn-icon {
  width: 44px; height: 44px; border-radius: 50%; background: #fff3e0; color: #e28a30;
  display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 700;
}
.share-placeholder p { margin: 0 0 6px; font-size: 14px; }
</style>
