<script setup>
import Icon from './Icon.vue'
import { dragState, startDrag, clearDrag } from '@/utils/dragState'

defineOptions({ name: 'FolderTree' })

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' },
  expandedIds: { type: Array, default: () => [] },
  depth: { type: Number, default: 0 },
  blockedIds: { type: Set, default: () => new Set() },
})

const emit = defineEmits(['select', 'toggle', 'create-child', 'menu', 'drop'])

// 点击整行：选中文件夹，同时切换其展开/收缩（有子目录时）
function onItemClick(node) {
  emit('select', node)
  if (node.children?.length) emit('toggle', node.id)
}

// ===== 拖拽 =====
function onDragStart(node, ev) {
  ev.dataTransfer.effectAllowed = 'move'
  ev.dataTransfer.setData('text/plain', `folder:${node.id}`)
  startDrag({ type: 'folder', id: node.id, name: node.name })
}

// 按鼠标在行内的纵向位置决定放置方式：上/下边缘为同级排序，中间为移入该文件夹
function positionOf(ev, el) {
  const rect = el.getBoundingClientRect()
  const y = ev.clientY - rect.top
  return y < rect.height * 0.28 ? 'before' : (y > rect.height * 0.72 ? 'after' : 'into')
}

function onDragOver(node, ev) {
  if (!dragState.active) return
  if (props.blockedIds.has(node.id)) {
    dragState.dropTarget = null
    return
  }
  ev.preventDefault()
  ev.dataTransfer.dropEffect = 'move'
  dragState.dropTarget = { id: node.id, position: positionOf(ev, ev.currentTarget) }
}

function onDragLeave(node, ev) {
  if (ev.currentTarget.contains(ev.relatedTarget)) return
  if (dragState.dropTarget?.id === node.id) dragState.dropTarget = null
}

function onDrop(node, ev) {
  ev.preventDefault()
  ev.stopPropagation()
  if (props.blockedIds.has(node.id)) {
    clearDrag()
    return
  }
  emit('drop', { targetId: node.id, position: positionOf(ev, ev.currentTarget) })
  clearDrag()
}

function onDragEnd() {
  clearDrag()
}

function dropClass(node) {
  const t = dragState.dropTarget
  if (!t || t.id !== node.id) return {}
  return {
    'drop-into': t.position === 'into',
    'drop-before': t.position === 'before',
    'drop-after': t.position === 'after',
  }
}
</script>

<template>
  <div class="tree-nodes">
    <template v-for="node in nodes" :key="node.id">
      <div
        class="tree-item"
        :class="{
          selected: selectedId === node.id,
          dragging: dragState.active && dragState.type === 'folder' && dragState.id === node.id,
          ...dropClass(node),
        }"
        :style="{ paddingLeft: (27 + depth * 16) + 'px' }"
        draggable="true"
        @click="onItemClick(node)"
        @contextmenu.prevent.stop="emit('menu', $event, node)"
        @dragstart="onDragStart(node, $event)"
        @dragover="onDragOver(node, $event)"
        @dragleave="onDragLeave(node, $event)"
        @drop="onDrop(node, $event)"
        @dragend="onDragEnd"
      >
        <button
          v-if="node.children?.length"
          class="tree-arrow"
          :class="{ open: expandedIds.includes(node.id) }"
          @click.stop="emit('toggle', node.id)"
        >
          <Icon name="chevron-right" :size="12" />
        </button>
        <span v-else class="tree-arrow-placeholder"></span>
        <span class="tree-name" :title="node.name">{{ node.name }}</span>
        <Icon v-if="node.isLocked" name="lock" :size="11" class="tree-lock" title="已加密" />
        <span class="tree-actions" @click.stop>
          <button class="mini-btn" title="新建子文件夹" @click="emit('create-child', node)">
            <Icon name="plus" :size="12" />
          </button>
          <button class="mini-btn" title="更多操作" @click="emit('menu', $event, node)">
            <Icon name="more" :size="12" />
          </button>
        </span>
      </div>
      <FolderTree
        v-if="node.children?.length"
        v-show="expandedIds.includes(node.id)"
        :nodes="node.children"
        :selected-id="selectedId"
        :expanded-ids="expandedIds"
        :depth="depth + 1"
        :blocked-ids="blockedIds"
        @select="emit('select', $event)"
        @toggle="emit('toggle', $event)"
        @create-child="emit('create-child', $event)"
        @menu="(ev, f) => emit('menu', ev, f)"
        @drop="emit('drop', $event)"
      />
    </template>
  </div>
</template>

<style scoped>
.tree-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding-right: 6px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--text-sub);
  user-select: none;
  transition: background 0.12s;
}
.tree-item:hover { background: var(--bg-hover); }
.tree-item.selected { background: var(--bg-active); color: var(--primary); font-weight: 500; }
.tree-item.dragging { opacity: 0.42; }
.tree-item.drop-into {
  outline: 1px dashed var(--primary);
  outline-offset: -2px;
  background: var(--primary-light);
}
.tree-item.drop-before::before,
.tree-item.drop-after::after {
  content: '';
  position: absolute;
  left: 24px; right: 4px;
  height: 2px;
  background: var(--primary);
  border-radius: 2px;
  pointer-events: none;
}
.tree-item.drop-before::before { top: -1px; }
.tree-item.drop-after::after { bottom: -1px; }
.tree-arrow, .tree-arrow-placeholder {
  width: 14px; height: 18px; flex: none;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-muted);
}
.tree-arrow { transition: transform 0.15s; }
.tree-arrow.open { transform: rotate(90deg); }
.tree-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.tree-lock { flex: none; color: var(--text-muted, #9aa0a8); margin-right: 2px; }
.tree-actions { display: none; align-items: center; gap: 1px; }
.tree-item:hover .tree-actions { display: flex; }
.mini-btn {
  width: 18px; height: 18px; border-radius: 4px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-muted);
}
.mini-btn:hover { background: rgba(0, 0, 0, 0.06); color: var(--text-main); }
</style>
