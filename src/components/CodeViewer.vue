<script setup>
import { computed } from 'vue'
import hljs from 'highlight.js/lib/core'
import 'highlight.js/styles/github.css'
// 按需注册常见语言，避免全量打包导致 bundle 体积翻倍
import java from 'highlight.js/lib/languages/java'
import python from 'highlight.js/lib/languages/python'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import php from 'highlight.js/lib/languages/php'
import ruby from 'highlight.js/lib/languages/ruby'
import kotlin from 'highlight.js/lib/languages/kotlin'
import swift from 'highlight.js/lib/languages/swift'
import scala from 'highlight.js/lib/languages/scala'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import json from 'highlight.js/lib/languages/json'
import yaml from 'highlight.js/lib/languages/yaml'
import sql from 'highlight.js/lib/languages/sql'
import bash from 'highlight.js/lib/languages/bash'
import markdown from 'highlight.js/lib/languages/markdown'
import ini from 'highlight.js/lib/languages/ini'
import powershell from 'highlight.js/lib/languages/powershell'
import dos from 'highlight.js/lib/languages/dos'
import plaintext from 'highlight.js/lib/languages/plaintext'
import objectivec from 'highlight.js/lib/languages/objectivec'
import Icon from './Icon.vue'
import { showToast } from '@/utils/app'

const langs = {
  java, python, javascript, typescript, c, cpp, csharp, go, rust, php, ruby,
  kotlin, swift, scala, xml, css, json, yaml, sql, bash, markdown, ini,
  powershell, dos, plaintext, objectivec,
}
// 后端语言标识 → highlight.js 注册名（javascript 等已是注册名，xml 覆盖 html/vue）
const langAlias = { html: 'xml', vue: 'xml', js: 'javascript', ts: 'typescript', py: 'python' }
for (const [name, def] of Object.entries(langs)) hljs.registerLanguage(name, def)

const props = defineProps({
  content: { type: String, default: '' },
  language: { type: String, default: '' },
  fileName: { type: String, default: '' },
  truncated: { type: Boolean, default: false },
})

// 按语言高亮；未知语言交给 highlight.js 自动识别，失败则纯文本转义
const highlighted = computed(() => {
  const text = props.content || ''
  try {
    const lang = langAlias[props.language] || props.language
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value
    }
    return hljs.highlightAuto(text).value
  } catch (_) {
    return escapeHtml(text)
  }
})

const lineCount = computed(() => {
  const text = props.content || ''
  if (!text) return 0
  return text.split('\n').length
})
const gutter = computed(() => Array.from({ length: lineCount.value }, (_, i) => i + 1).join('\n'))

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]))
}

async function copyContent() {
  try {
    await navigator.clipboard.writeText(props.content || '')
    showToast('已复制全部文本')
  } catch (_) {
    showToast('复制失败，请手动选择', 'error')
  }
}
</script>

<template>
  <div class="code-viewer">
    <div class="code-toolbar">
      <span class="code-name">{{ fileName || '文本文件' }}</span>
      <span v-if="language" class="code-lang">{{ language }}</span>
      <button class="code-copy" title="复制全部" @click="copyContent">
        <Icon name="copy" :size="13" /> 复制
      </button>
    </div>
    <div v-if="truncated" class="code-truncated">文件较大，仅显示前 2MB 内容，完整内容请下载原文件。</div>
    <div class="code-body">
      <pre class="code-gutter" aria-hidden="true">{{ gutter }}</pre>
      <pre class="code-content"><code v-html="highlighted" /></pre>
    </div>
  </div>
</template>

<style scoped>
.code-viewer {
  display: flex; flex-direction: column;
  height: 100%; min-height: 0;
  background: #fbfcfe;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.code-toolbar {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; flex: none;
  background: var(--bg-side);
  border-bottom: 1px solid var(--border);
}
.code-name { font-size: 12.5px; font-weight: 600; color: var(--text-main); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.code-lang { font-size: 11px; color: var(--text-muted); background: #eef1f6; padding: 2px 7px; border-radius: 9px; }
.code-copy { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--primary); background: none; border: none; cursor: pointer; padding: 3px 6px; border-radius: 5px; }
.code-copy:hover { background: var(--primary-light); }
.code-truncated { flex: none; padding: 6px 12px; font-size: 11.5px; color: #b26a00; background: #fff8e6; border-bottom: 1px solid #ffe3a3; }
.code-body { flex: 1; min-height: 0; display: flex; overflow: auto; }
.code-gutter, .code-content {
  margin: 0; padding: 12px 0;
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 12.5px; line-height: 1.6;
  tab-size: 4;
}
.code-gutter {
  flex: none; min-width: 46px; padding: 12px 10px 12px 0;
  text-align: right; color: #b0b7c3; background: #f6f8fa;
  border-right: 1px solid var(--border);
  user-select: none;
  white-space: pre;
}
.code-content { flex: 1; padding: 12px 16px; white-space: pre; }
.code-content code { background: none; padding: 0; font-size: inherit; }
</style>
