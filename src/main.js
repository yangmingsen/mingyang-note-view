import './assets/global.css'

import { createApp } from 'vue'
import App from './App.vue'

/* Markdown 编辑器改用 md-editor-v3（Vue3 原生组件，按需在组件内局部引入）：
   - NoteEditor.vue 引入 MdEditor
   - ShareView.vue 引入 MdPreview
   组件内置代码高亮与主题，无需全局注册，也无需手动注册 highlight.js 语言 */

const app = createApp(App)
app.mount('#app')
