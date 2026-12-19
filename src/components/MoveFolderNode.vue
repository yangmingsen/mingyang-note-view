<script setup>
import Icon from './Icon.vue'

defineOptions({ name: 'MoveFolderNode' })

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  selectedId: { type: String, default: '' },
  expandedIds: { type: Array, default: () => [] },
  excluded: { type: Object, default: () => new Set() },
})
const emit = defineEmits(['select', 'toggle'])
</script>

<template>
  <template v-if="!excluded.has(node.id)">
    <div
      class="mn-node"
      :class="{ selected: selectedId === node.id }"
      :style="{ paddingLeft: (10 + depth * 16) + 'px' }"
      @click="emit('select', node.id)"
    >
      <button
        v-if="node.children?.length"
        class="mn-arrow"
        :class="{ open: expandedIds.includes(node.id) }"
        @click.stop="emit('toggle', node.id)"
      >
        <Icon name="chevron-right" :size="12" />
      </button>
      <span v-else class="mn-arrow-placeholder"></span>
      <Icon name="folder" :size="15" class="mn-folder-icon" />
      <span class="mn-name">{{ node.name }}</span>
    </div>
    <template v-if="node.children?.length && expandedIds.includes(node.id)">
      <MoveFolderNode
        v-for="child in node.children" :key="child.id"
        :node="child" :depth="depth + 1"
        :selected-id="selectedId" :expanded-ids="expandedIds" :excluded="excluded"
        @select="emit('select', $event)" @toggle="emit('toggle', $event)"
      />
    </template>
  </template>
</template>

<style scoped>
.mn-node {
  display: flex; align-items: center; gap: 5px;
  height: 30px; padding-right: 10px; cursor: pointer;
  font-size: 12.5px; color: var(--text-sub); user-select: none;
}
.mn-node:hover { background: var(--bg-hover); }
.mn-node.selected { background: var(--bg-active); color: var(--primary); font-weight: 500; }
.mn-arrow, .mn-arrow-placeholder {
  width: 16px; height: 18px; flex: none;
  display: inline-flex; align-items: center; justify-content: center; color: var(--text-muted);
}
.mn-arrow { transition: transform 0.15s; }
.mn-arrow.open { transform: rotate(90deg); }
.mn-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:deep(.mn-folder-icon) { color: #f0a020; flex: none; }
</style>
