// 脑图笔记数据与主题配置：与 simple-mind-map 的数据结构对齐。
// 笔记正文 content 保存的是本文件序列化后的 JSON 字符串。

export const MINDMAP_LAYOUTS = [
  { value: 'logicalStructure', label: '右侧逻辑图' },
  { value: 'logicalStructureLeft', label: '左侧逻辑图' },
  { value: 'mindMap', label: '思维导图' },
]

// 仿有道云笔记脑图的默认配色：蓝色中心主题、右侧分支彩色描边、曲线连线。
export const MINDMAP_THEME_CONFIG = {
  backgroundColor: '#ffffff',
  lineColor: '#4a90e2',
  lineWidth: 1.5,
  lineStyle: 'curve',
  rootLineKeepSameInCurve: true,
  rootLineStartPositionKeepSameInCurve: false,
  root: {
    shape: 'rectangle',
    fillColor: '#3b82f6',
    color: '#ffffff',
    borderColor: 'transparent',
    borderWidth: 0,
    borderRadius: 8,
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  second: {
    shape: 'rectangle',
    fillColor: '#ffffff',
    color: '#2f80ed',
    borderColor: '#2f80ed',
    borderWidth: 1.5,
    borderRadius: 8,
    fontSize: 14,
    textAlign: 'center',
  },
  node: {
    shape: 'rectangle',
    fillColor: '#ffffff',
    color: '#565656',
    borderColor: '#d0d7de',
    borderWidth: 1,
    borderRadius: 6,
    fontSize: 14,
    textAlign: 'center',
  },
}

export function createDefaultMindMapData() {
  return {
    data: { text: '中心主题' },
    children: [
      {
        data: { text: '分支主题1', borderColor: '#2f80ed', color: '#2f80ed' },
        children: [],
      },
      {
        data: { text: '分支主题2', borderColor: '#1d9e75', color: '#1d9e75' },
        children: [],
      },
    ],
  }
}

export function createDefaultMindMapContent() {
  return JSON.stringify({
    root: createDefaultMindMapData(),
    layout: 'logicalStructure',
    theme: 'default',
    view: null,
  })
}

export function parseMindMapContent(content) {
  const result = {
    root: createDefaultMindMapData(),
    layout: 'logicalStructure',
    theme: 'default',
    view: null,
  }
  if (!content || typeof content !== 'string') return result
  try {
    const parsed = JSON.parse(content)
    if (!parsed || typeof parsed !== 'object') return result
    const root = parsed.root || (parsed.data ? parsed : null)
    if (root && root.data) result.root = root
    if (parsed.layout) result.layout = parsed.layout
    if (parsed.theme) {
      result.theme = typeof parsed.theme === 'string'
        ? parsed.theme
        : (parsed.theme.template || 'default')
    }
    if (parsed.view) result.view = parsed.view
  } catch (_) {
    // 兼容旧数据/损坏数据：回退到默认脑图
  }
  return result
}

export function serializeMindMapData(fullData) {
  return JSON.stringify({
    root: fullData?.root || createDefaultMindMapData(),
    layout: fullData?.layout || 'logicalStructure',
    theme: fullData?.theme?.template || fullData?.theme || 'default',
    view: null,
  })
}
