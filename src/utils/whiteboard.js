// Excalidraw 场景 JSON 的解析、序列化与摘要提取。
// 一份白板 = { elements, appState, files }，整体存进 t_note.content。

const APP_STATE_KEYS = [
  'viewBackgroundColor', 'currentItemStrokeColor', 'currentItemBackgroundColor',
  'currentItemFillStyle', 'currentItemStrokeWidth', 'currentItemStrokeStyle',
  'currentItemRoughness', 'currentItemOpacity', 'currentItemFontFamily',
  'currentItemFontSize', 'currentItemTextAlign', 'currentItemStartArrowhead',
  'currentItemEndArrowhead', 'scrollX', 'scrollY', 'zoom', 'gridSize',
  'gridStep', 'gridModeEnabled', 'theme', 'name',
]

export function createEmptyWhiteboardContent() {
  return JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: 'https://excalidraw.com',
    elements: [],
    appState: { viewBackgroundColor: '#ffffff', theme: 'light' },
    files: {},
  })
}

export function parseWhiteboardContent(content) {
  if (!content) return { elements: [], appState: { viewBackgroundColor: '#ffffff' }, files: {} }
  try {
    const parsed = typeof content === 'string' ? JSON.parse(content) : content
    if (!parsed || typeof parsed !== 'object') throw new Error('invalid scene')
    return {
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      appState: { viewBackgroundColor: '#ffffff', ...(parsed.appState || {}) },
      files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
    }
  } catch {
    return { elements: [], appState: { viewBackgroundColor: '#ffffff' }, files: {} }
  }
}

export function serializeWhiteboardScene(scene) {
  const appState = {}
  for (const key of APP_STATE_KEYS) {
    if (scene?.appState && scene.appState[key] !== undefined) appState[key] = scene.appState[key]
  }
  return JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: 'https://excalidraw.com',
    elements: scene?.elements || [],
    appState,
    files: scene?.files || {},
  })
}

export function whiteboardSummary(content) {
  const { elements } = parseWhiteboardContent(content)
  const texts = elements
    .filter((el) => el && !el.isDeleted && typeof el.text === 'string' && el.text.trim())
    .map((el) => el.text.trim().replace(/\s+/g, ' '))
  return [...new Set(texts)].slice(0, 6).join(' · ')
}
