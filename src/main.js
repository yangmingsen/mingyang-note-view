import './assets/global.css'

import { createApp } from 'vue'
import App from './App.vue'

/* Markdown 编辑器（Vue3 版 v-md-editor，参考 task-view 的集成方式） */
import VMdEditor from '@kangc/v-md-editor'
import '@kangc/v-md-editor/lib/style/base-editor.css'
import VMdPreview from '@kangc/v-md-editor/lib/preview'
import '@kangc/v-md-editor/lib/style/preview.css'
import githubTheme from '@kangc/v-md-editor/lib/theme/github.js'
import '@kangc/v-md-editor/lib/theme/style/github.css'

import Hljs from 'highlight.js/lib/core'
import xml from 'highlight.js/lib/languages/xml'
import javascript from 'highlight.js/lib/languages/javascript'
import css from 'highlight.js/lib/languages/css'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import sql from 'highlight.js/lib/languages/sql'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import typescript from 'highlight.js/lib/languages/typescript'
import yaml from 'highlight.js/lib/languages/yaml'
import markdown from 'highlight.js/lib/languages/markdown'

;[xml, javascript, css, json, bash, sql, python, java, typescript, yaml, markdown]
  .forEach((lang, i) => Hljs.registerLanguage(
    ['xml', 'javascript', 'css', 'json', 'bash', 'sql', 'python', 'java', 'typescript', 'yaml', 'markdown'][i],
    lang
  ))

VMdEditor.use(githubTheme, { Hljs })
VMdPreview.use(githubTheme, { Hljs })

const app = createApp(App)
app.use(VMdEditor)
app.use(VMdPreview)
app.mount('#app')
