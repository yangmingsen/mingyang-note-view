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
</script>

<template>
  <div class="tree-nodes">
    <div
      v-for="node in nodes"
      :key="node.id"
      class="tree-item"
      :class="{ selected: selectedId === node.id }"
      :style="{ paddingLeft: (8 + depth * 14) + 'px' }"
      @click="emit('select', node)"
    >
      <button
        class="tree-arrow"
        :class="{ open: expandedIds.includes(node.id) }"
        @click.stop="emit('toggle', node.id)"
      >
        <Icon v-if="node.children?.length" name="chevron-right" :size="12" />
      </button>
      <Icon
        :name="expandedIds.includes(node.id) && node.children?.length ? 'folder-open' : 'folder'"
        :size="15"
        class="folder-icon"
      />
      <span class="tree-name" :title="node.name">{{ node.name }}</span>
      <span v-if="node.noteCount" class="tree-count">{{ node.noteCount }}</span>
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
      v-for="node in nodes"
      :key="node.id + '_children'"
      v-show="expandedIds.includes(node.id)"
      :nodes="node.children || []"
      :selected-id="selectedId"
      :expanded-ids="expandedIds"
      :depth="depth + 1"
      @select="emit('select', $event)"
      @toggle="emit('toggle', $event)"
      @create-child="emit('create-child', $event)"
      @menu="(ev, f) => emit('menu', ev, f)"
    />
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
.tree-arrow {
  width: 14px; height: 18px; flex: none;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-muted);
  transition: transform 0.15s;
}
.tree-arrow.open { transform: rotate(90deg); }
.folder-icon { color: var(--folder-color); flex: none; }
.tree-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.tree-count { font-size: 11px; color: var(--text-muted); }
.tree-actions { display: none; align-items: center; gap: 1px; }
.tree-item:hover .tree-actions { display: flex; }
.tree-item:hover .tree-count { display: none; }
.mini-btn {
  width: 18px; height: 18px; border-radius: 4px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-muted);
}
.mini-btn:hover { background: rgba(0, 0, 0, 0.06); color: var(--text-main); }
</style>
