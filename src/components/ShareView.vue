<script setup>
import { ref, onMounted } from 'vue'
import { MdPreview } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import Icon from './Icon.vue'
import { api } from '@/api'
import { apiUrl, expandApiUrls } from '@/api/request'
import { formatDate } from '@/utils/app'

const props = defineProps({ token: { type: String, required: true } })
const note = ref(null)
const error = ref('')
const loading = ref(true)

function goHome() {
  window.location.href = '/'
}

onMounted(async () => {
  try {
    note.value = await api.getSharedNote(props.token)
  } catch (e) {
    error.value = e.message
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
      <div v-else-if="error" class="share-tip">{{ error }}</div>
      <template v-else-if="note">
        <h1>{{ note.title }}</h1>
        <div class="share-meta">最后更新：{{ formatDate(note.updateTime, true) }}</div>
        <MdPreview v-if="note.noteType === 'markdown'" :model-value="expandApiUrls(note.content || '')" preview-theme="github" language="zh-CN" />
        <div v-else-if="note.noteType === 'file' && note.fileId" class="share-file">
          <a :href="apiUrl(`/files/${encodeURIComponent(note.fileId)}`)" target="_blank" rel="noopener" download>
            {{ note.fileName || note.title }}
          </a>
          <span v-if="note.fileSize">（{{ (note.fileSize / 1024).toFixed(1) }} KB）</span>
        </div>
        <div v-else class="note-content" v-html="expandApiUrls(note.content || '')" />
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
.share-file a { color: var(--primary); font-size: 16px; }
.share-file span { font-size: 12px; color: var(--text-muted); }
.share-tip { text-align: center; padding: 80px 0; color: var(--text-muted); }
</style>
