<script setup>
import { ref, computed, watch } from 'vue'
import Icon from './Icon.vue'
import MoveFolderNode from './MoveFolderNode.vue'

defineOptions({ name: 'MoveFolderDialog' })

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: '移动到' },
  folders: { type: Array, default: () => [] },
  // 当前被移动的项（显示在弹窗顶部），icon 可指定图标
  current: { type: Object, default: null },
  // 初始选中的父文件夹 id（默认当前文件夹所在位置）
  value: { type: String, default: '0' },
  // 需要排除的文件夹 id 集合（自身及后代，避免移动到自己下面）
  excludeIds: { type: Array, default: () => [] },
})
const emit = defineEmits(['confirm', 'cancel'])

const selectedId = ref('0')
const expandedIds = ref(['0'])

// 打开时用初始值重置选中；默认展开根节点与根的一级子目录（贴近有道云）
watch(() => props.show, (v) => {
  if (!v) return
  selectedId.value = props.value || '0'
  const ex = ['0']
  for (const n of props.folders || []) if (n.children?.length) ex.push(n.id)
  expandedIds.value = ex
})

const excluded = computed(() => new Set(props.excludeIds || []))

function toggle(id) {
  const i = expandedIds.value.indexOf(id)
  if (i === -1) expandedIds.value.push(id)
  else expandedIds.value.splice(i, 1)
}

// 当前选中位置的路径回显：我的文件夹/办公/成长
const selectedPath = computed(() => {
  const path = []
  const target = selectedId.value
  const find = (nodes, trail) => {
    for (const n of nodes || []) {
      if (n.id === target) { path.push(...trail, n.name); return true }
      if (find(n.children, [...trail, n.name])) return true
    }
    return false
  }
  find(props.folders, [])
  return `我的文件夹/${path.join('/')}${path.length ? '/' : ''}`
})

function onConfirm() { emit('confirm', selectedId.value) }
</script>

<template>
  <div v-if="show" class="mv-mask" @click.self="emit('cancel')">
    <div class="mv-box">
      <div class="mv-header">
        <span>{{ title }}</span>
        <button class="mv-close" @click="emit('cancel')"><Icon name="close" :size="16" /></button>
      </div>

      <div class="mv-body">
        <div v-if="current" class="mv-current">
          <Icon :name="current.icon || 'folder'" :size="17" :class="current.icon === 'folder' ? 'mv-folder-icon' : ''" />
          <span>{{ current.name }}</span>
        </div>

        <div class="mv-label">移动到：</div>
        <div class="mv-path" :title="selectedPath">{{ selectedPath }}</div>

        <div class="mv-tree">
          <!-- 根目录节点 -->
          <div class="mv-node" :class="{ selected: selectedId === '0' }" @click="selectedId = '0'">
            <button class="mv-arrow" :class="{ open: expandedIds.includes('0') }" @click.stop="toggle('0')">
              <Icon name="chevron-right" :size="12" />
            </button>
            <Icon name="folder" :size="15" class="mv-folder-icon" />
            <span class="mv-name">我的文件夹</span>
          </div>
          <template v-if="expandedIds.includes('0')">
            <MoveFolderNode
              v-for="node in folders" :key="node.id"
              :node="node" :depth="1"
              :selected-id="selectedId" :expanded-ids="expandedIds" :excluded="excluded"
              @select="selectedId = $event" @toggle="toggle"
            />
          </template>
        </div>
      </div>

      <div class="mv-footer">
        <button class="btn btn-outline" @click="emit('cancel')">取消</button>
        <button class="btn btn-primary" @click="onConfirm">确定</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mv-mask {
  position: fixed; inset: 0; z-index: 3000;
  display: flex; align-items: center; justify-content: center;
  background: rgba(20, 26, 38, 0.35);
}
.mv-box {
  width: 420px; max-width: calc(100vw - 40px);
  background: #fff; border-radius: 12px;
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.18);
  overflow: hidden;
}
.mv-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px 8px; font-size: 15px; font-weight: 600; color: var(--text-main);
}
.mv-close { color: var(--text-muted); display: inline-flex; }
.mv-close:hover { color: var(--text-main); }
.mv-body { padding: 4px 20px 16px; }
.mv-current {
  display: flex; align-items: center; gap: 7px;
  padding: 6px 0 12px; font-size: 13px; color: var(--text-sub);
}
.mv-label { font-size: 12.5px; color: var(--text-sub); margin: 4px 0 6px; }
.mv-path {
  height: 32px; padding: 0 10px; border: 1px solid var(--border); border-radius: 6px;
  background: #f7f8fa; font-size: 12.5px; color: var(--text-main);
  display: flex; align-items: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mv-tree {
  margin-top: 10px; height: 260px; overflow-y: auto;
  border: 1px solid var(--border); border-radius: 6px; padding: 6px 0;
}
.mv-node {
  display: flex; align-items: center; gap: 5px;
  height: 30px; padding-right: 10px; cursor: pointer;
  font-size: 12.5px; color: var(--text-sub); user-select: none;
}
.mv-node:hover { background: var(--bg-hover); }
.mv-node.selected { background: var(--bg-active); color: var(--primary); font-weight: 500; }
.mv-arrow, .mv-arrow-placeholder {
  width: 16px; height: 18px; flex: none;
  display: inline-flex; align-items: center; justify-content: center; color: var(--text-muted);
}
.mv-arrow { transition: transform 0.15s; }
.mv-arrow.open { transform: rotate(90deg); }
.mv-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:deep(.mv-folder-icon) { color: #f0a020; flex: none; }
.mv-footer {
  display: flex; justify-content: flex-end; gap: 8px;
  padding: 12px 20px; background: #fafbfc; border-top: 1px solid var(--border);
}
</style>
