// 在 Vue3 中挂载 React 版 Excalidraw。
// 不依赖 @vitejs/plugin-react：用 React.createElement 构造元素，Vite 原生即可处理。
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'

export function mountExcalidraw(container, options = {}) {
  const root = createRoot(container)
  let mounted = true

  const render = (props) => {
    if (!mounted) return
    root.render(React.createElement(Excalidraw, {
      theme: 'light',
      langCode: 'zh-CN',
      ...props,
    }))
  }

  render(options)

  return {
    update(props) {
      render(props)
    },
    unmount() {
      mounted = false
      root.unmount()
    },
  }
}
