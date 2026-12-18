<script setup>
import Icon from './Icon.vue'

defineOptions({ name: 'FolderTree' })

defineProps({
  nodes: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' },
  expandedIds: { type: Array, default: () => [] },
  depth: { type: Number, default: 0 },
})

const emit = defineEmits(['select', 'toggle', 'create-child', 'menu'])

// 点击整行：选中文件夹，同时切换其展开/收缩（有子目录时）
function onItemClick(node) {
  emit('select', node)
  if (node.children?.length) emit('toggle', node.id)
}
</script>

<template>
  <div class="tree-nodes">
    <template v-for="node in nodes" :key="node.id">
      <div
        class="tree-item"
        :class="{ selected: selectedId === node.id }"
        :style="{ paddingLeft: (27 + depth * 16) + 'px' }"
        @click="onItemClick(node)"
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
        @select="emit('select', $event)"
        @toggle="emit('toggle', $event)"
        @create-child="emit('create-child', $event)"
        @menu="(ev, f) => emit('menu', ev, f)"
      />
    </template>
  </div>
</template>

<style scoped>
.tree-item {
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
.tree-arrow, .tree-arrow-placeholder {
  width: 14px; height: 18px; flex: none;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-muted);
}
.tree-arrow { transition: transform 0.15s; }
.tree-arrow.open { transform: rotate(90deg); }
.tree-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.tree-actions { display: none; align-items: center; gap: 1px; }
.tree-item:hover .tree-actions { display: flex; }
.mini-btn {
  width: 18px; height: 18px; border-radius: 4px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-muted);
}
.mini-btn:hover { background: rgba(0, 0, 0, 0.06); color: var(--text-main); }
</style>
