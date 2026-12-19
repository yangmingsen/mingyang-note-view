import { reactive } from 'vue'

// 目录树/笔记列表共用的拖拽现场：SideBar 与 NoteList 是兄弟组件，用模块级 reactive 共享，
// 避免逐层 emit 拖拽数据。HTML5 的 dataTransfer 在 dragover 阶段读不到数据，所以必须自己存。
export const dragState = reactive({
  active: false,
  type: '',        // 'folder' | 'note' | 'folder-row'
  id: '',          // 被拖动的文件夹 id 或笔记 id
  name: '',
  noteIds: [],     // 笔记多选时批量移动
  dropTarget: null, // { id, position: 'into' | 'before' | 'after' }
})

export function startDrag(payload) {
  Object.assign(dragState, { active: true, dropTarget: null, ...payload })
}

export function clearDrag() {
  Object.assign(dragState, {
    active: false, type: '', id: '', name: '', noteIds: [], dropTarget: null,
  })
}

// 判断 source 是否在 nodes 树中，以及 target 是否是 source 本身或其后代
export function findNode(nodes, id) {
  for (const n of nodes || []) {
    if (n.id === id) return n
    const found = findNode(n.children, id)
    if (found) return found
  }
  return null
}

export function collectSubtreeIds(node) {
  const ids = []
  const walk = (n) => {
    if (!n) return
    ids.push(n.id)
    for (const child of n.children || []) walk(child)
  }
  walk(node)
  return ids
}

// 文件夹拖动时的禁放集合：源文件夹自身 + 所有后代（不能把父文件夹拖进自己的子目录）
export function buildBlockedIds(nodes, sourceId) {
  if (!sourceId) return new Set()
  return new Set(collectSubtreeIds(findNode(nodes, sourceId)))
}
