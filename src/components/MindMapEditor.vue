<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick, markRaw, Teleport } from 'vue'
import MindMap from 'simple-mind-map'
import Icon from './Icon.vue'
import {
  MINDMAP_LAYOUTS,
  MINDMAP_THEME_CONFIG,
  createDefaultMindMapContent,
  parseMindMapContent,
  serializeMindMapData,
} from '@/utils/mindmap'

const props = defineProps({
  modelValue: { type: String, default: '' },
  readonly: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const canvasRef = ref(null)
const menuRef = ref(null)
const layout = ref('logicalStructure')
let mindMap = null
let loading = false
let lastEmitted = props.modelValue || ''
let resizeObserver = null

// 仿有道云笔记的节点右键菜单
const contextMenu = ref({ visible: false, x: 0, y: 0, node: null, isRoot: false, canUp: false, canDown: false })
const menuItems = computed(() => {
  const ctx = contextMenu.value
  return [
    { key: 'remove', label: '删除', disabled: ctx.isRoot },
    { key: 'insertChild', label: '插入下级主题', disabled: false },
    { key: 'insertSibling', label: '插入同级主题', disabled: ctx.isRoot },
    { key: 'insertParent', label: '插入上级主题', disabled: ctx.isRoot },
    { key: 'up', label: '上移节点', disabled: !ctx.canUp },
    { key: 'down', label: '下移节点', disabled: !ctx.canDown },
  ]
})
const menuStyle = computed(() => {
  const { x, y } = contextMenu.value
  const width = 168
  const height = 6 * 34 + 12
  let left = x
  let top = y
  if (typeof window !== 'undefined') {
    if (left + width > window.innerWidth - 8) left = Math.max(8, x - width)
    if (top + height > window.innerHeight - 8) top = Math.max(8, y - height)
  }
  return { left: `${left}px`, top: `${top}px` }
})

function ensureFit() {
  if (!mindMap || !canvasRef.value) return
  mindMap.resize()
  fit()
}

function emitContent() {
  if (!mindMap || loading) return
  const text = serializeMindMapData(mindMap.getData(true))
  if (text === lastEmitted) return
  lastEmitted = text
  emit('update:modelValue', text)
}

// simple-mind-map 的布局本身已把根节点放在容器中心；再叠加 view 位移会偏移到画布外。
// 这里用 reset 把视图恢复到「根节点居中」的初始状态，作为我们的“适应画布”。
function fit() {
  mindMap?.view?.reset()
}

function zoomIn() {
  mindMap?.view?.enlarge()
}

function zoomOut() {
  mindMap?.view?.narrow()
}

function run(cmd, ...args) {
  if (!mindMap || props.readonly) return
  mindMap.execCommand(cmd, ...args)
}

function insertChild() {
  if (!mindMap || props.readonly) return
  const active = mindMap.renderer.activeNodeList?.[0]
  const appointNodes = active ? [] : [mindMap.renderer.root].filter(Boolean)
  mindMap.execCommand('INSERT_CHILD_NODE', true, appointNodes)
}

function insertSibling() {
  if (!mindMap || props.readonly) return
  const active = mindMap.renderer.activeNodeList?.[0]
  if (!active) {
    insertChild()
    return
  }
  mindMap.execCommand('INSERT_NODE', true, [active])
}

function removeNode() {
  if (!mindMap || props.readonly) return
  if (!mindMap.renderer.activeNodeList?.length) return
  mindMap.execCommand('REMOVE_NODE')
}

function onLayoutChange(event) {
  const value = event.target.value
  layout.value = value
  mindMap?.setLayout(value)
  emitContent()
}

function closeContextMenu() {
  contextMenu.value.visible = false
}

function onNodeContextmenu(e, node) {
  if (props.readonly || !node || !canvasRef.value) return
  const rect = canvasRef.value.getBoundingClientRect()
  const native = e.nativeEvent || e.rawEvent || e
  let x = native.clientX
  let y = native.clientY
  if (!Number.isFinite(x) && Number.isFinite(e.stageX)) x = rect.left + e.stageX
  if (!Number.isFinite(y) && Number.isFinite(e.stageY)) y = rect.top + e.stageY
  if (!Number.isFinite(x)) x = rect.left + (e.offsetX || 0)
  if (!Number.isFinite(y)) y = rect.top + (e.offsetY || 0)

  const siblings = node.parent?.children || []
  const index = siblings.indexOf(node)
  const isRoot = !!node.isRoot
  contextMenu.value = {
    visible: true,
    x,
    y,
    node,
    isRoot,
    canUp: !isRoot && index > 0,
    canDown: !isRoot && index >= 0 && index < siblings.length - 1,
  }
}

function handleMenuAction(item) {
  if (item.disabled) return
  const node = contextMenu.value.node
  closeContextMenu()
  if (!node || !mindMap || props.readonly) return
  switch (item.key) {
    case 'remove':
      mindMap.execCommand('REMOVE_NODE', [node])
      break
    case 'insertChild':
      mindMap.execCommand('INSERT_CHILD_NODE', true, [node])
      break
    case 'insertSibling':
      mindMap.execCommand('INSERT_NODE', true, [node])
      break
    case 'insertParent':
      mindMap.execCommand('INSERT_PARENT_NODE', true, [node])
      break
    case 'up':
      mindMap.execCommand('UP_NODE', node)
      break
    case 'down':
      mindMap.execCommand('DOWN_NODE', node)
      break
  }
}

function onGlobalMouseDown(event) {
  if (!contextMenu.value.visible) return
  if (menuRef.value?.contains(event.target)) return
  closeContextMenu()
}

onMounted(() => {
  if (!canvasRef.value) return
  const parsed = parseMindMapContent(props.modelValue)
  layout.value = parsed.layout
  loading = true
  mindMap = markRaw(new MindMap({
    el: canvasRef.value,
    data: parsed.root,
    layout: parsed.layout,
    theme: parsed.theme || 'default',
    themeConfig: MINDMAP_THEME_CONFIG,
    readonly: props.readonly,
  }))
  mindMap.on('data_change', emitContent)
  mindMap.on('layout_change', emitContent)
  mindMap.on('node_contextmenu', onNodeContextmenu)
  document.addEventListener('mousedown', onGlobalMouseDown)
  nextTick(() => {
    ensureFit()
    loading = false
  })
  // 容器尺寸在 flex 布局里可能晚于组件挂载稳定，首次 fit 后由 ResizeObserver 再校正一次
  if (typeof ResizeObserver !== 'undefined' && canvasRef.value) {
    resizeObserver = new ResizeObserver(() => ensureFit())
    resizeObserver.observe(canvasRef.value)
  }
})

watch(() => props.modelValue, (value) => {
  if (!mindMap || value === lastEmitted) return
  loading = true
  const parsed = parseMindMapContent(value || createDefaultMindMapContent())
  layout.value = parsed.layout
  mindMap.setFullData({
    root: parsed.root,
    layout: parsed.layout,
    theme: { template: parsed.theme || 'default' },
  })
  lastEmitted = value
  nextTick(() => {
    ensureFit()
    loading = false
  })
})

watch(() => props.readonly, (value) => {
  mindMap?.setMode(value ? 'readonly' : 'edit')
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (!mindMap) return
  mindMap.off('data_change', emitContent)
  mindMap.off('layout_change', emitContent)
  mindMap.off('node_contextmenu', onNodeContextmenu)
  document.removeEventListener('mousedown', onGlobalMouseDown)
  mindMap.destroy()
  mindMap = null
})
</script>

<template>
  <div class="mindmap-pane">
    <div class="mm-toolbar">
      <template v-if="!readonly">
        <button class="mm-btn" title="撤销" @click="run('BACK')"><Icon name="undo" :size="15" /></button>
        <button class="mm-btn" title="重做" @click="run('FORWARD')"><Icon name="redo" :size="15" /></button>
        <i class="mm-sep" />
        <button class="mm-btn" title="插入子节点（Tab）" @click="insertChild"><Icon name="plus" :size="15" /></button>
        <button class="mm-btn" title="插入同级节点（Enter）" @click="insertSibling"><Icon name="insert" :size="15" /></button>
        <button class="mm-btn" title="删除节点（Delete）" @click="removeNode"><Icon name="trash" :size="15" /></button>
        <i class="mm-sep" />
        <button class="mm-btn" title="展开全部" @click="run('EXPAND_ALL')"><Icon name="list" :size="15" /></button>
        <button class="mm-btn" title="收起全部" @click="run('UNEXPAND_ALL')"><Icon name="toc" :size="15" /></button>
        <i class="mm-sep" />
        <select v-model="layout" class="mm-select" title="脑图布局" @change="onLayoutChange">
          <option v-for="item in MINDMAP_LAYOUTS" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <i class="mm-sep" />
      </template>
      <span v-else class="mm-readonly">只读预览</span>
      <button class="mm-btn" title="缩小" @click="zoomOut"><Icon name="minus" :size="15" /></button>
      <button class="mm-btn" title="放大" @click="zoomIn"><Icon name="plus" :size="15" /></button>
      <button class="mm-btn" title="适应画布" @click="fit"><Icon name="monitor" :size="15" /></button>
      <span v-if="!readonly" class="mm-hint">双击节点编辑 · Tab 子节点 · Enter 同级</span>
    </div>
    <div ref="canvasRef" class="mm-canvas" />

    <Teleport to="body">
      <div v-if="contextMenu.visible" ref="menuRef" class="mm-context-menu" :style="menuStyle">
        <div
          v-for="item in menuItems"
          :key="item.key"
          class="mm-context-item"
          :class="{ disabled: item.disabled }"
          @click="handleMenuAction(item)"
        >{{ item.label }}</div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.mindmap-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; width: 100%; background: #fff; }
.mm-toolbar {
  display: flex; align-items: center; gap: 2px; height: 38px; padding: 0 20px;
  border-bottom: 1px solid var(--border); background: #fcfcfd; flex: none;
}
.mm-btn {
  width: 27px; height: 26px; flex: none; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 5px; color: #5c626b;
}
.mm-btn:hover { background: rgba(0, 0, 0, 0.05); color: var(--text-main); }
.mm-sep { width: 1px; height: 15px; margin: 0 6px; background: var(--border); }
.mm-select {
  height: 26px; padding: 0 6px; border: 1px solid var(--border); border-radius: 5px;
  background: #fff; color: var(--text-main); font-size: 12px;
}
.mm-readonly { font-size: 12px; color: var(--text-muted); margin-right: auto; }
.mm-hint { margin-left: auto; font-size: 11.5px; color: var(--text-muted); white-space: nowrap; }
.mm-canvas { flex: 1; min-height: 0; width: 100%; overflow: hidden; background: #fff; }
.mm-canvas :deep(svg) { display: block; }

.mm-context-menu {
  position: fixed;
  z-index: 9999;
  min-width: 168px;
  padding: 6px 0;
  background: #fff;
  border: 1px solid #ededed;
  border-radius: 10px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12), 0 1px 4px rgba(0, 0, 0, 0.06);
}
.mm-context-item {
  height: 34px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  font-size: 13px;
  color: #333;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}
.mm-context-item:hover:not(.disabled) { background: #f2f5fa; }
.mm-context-item.disabled { color: #bfbfbf; cursor: default; }
</style>
