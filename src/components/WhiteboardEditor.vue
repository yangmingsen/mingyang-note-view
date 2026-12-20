<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { mountExcalidraw } from '@/utils/excalidrawBridge'
import { parseWhiteboardContent, serializeWhiteboardScene } from '@/utils/whiteboard'

const props = defineProps({
  modelValue: { type: String, default: '' },
  readonly: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const canvasRef = ref(null)
let bridge = null
let loading = false
let lastEmitted = props.modelValue || ''

function onChange(elements, appState, files) {
  if (loading) return
  const text = serializeWhiteboardScene({ elements, appState, files })
  if (text === lastEmitted) return
  lastEmitted = text
  emit('update:modelValue', text)
}

function mount() {
  if (!canvasRef.value) return
  loading = true
  const scene = parseWhiteboardContent(props.modelValue)
  bridge = mountExcalidraw(canvasRef.value, {
    initialData: scene,
    onChange,
    viewModeEnabled: props.readonly,
    UIOptions: {
      canvasActions: { loadScene: false, saveAsImage: false, saveToActiveFile: false, export: false },
    },
  })
  nextTick(() => { loading = false })
}

function remount() {
  if (bridge) {
    bridge.unmount()
    bridge = null
  }
  mount()
}

onMounted(mount)

// initialData 只在挂载时生效，因此切换笔记/切换只读模式需要重建实例
watch(() => props.modelValue, (value) => {
  if (!bridge || value === lastEmitted) return
  remount()
})

watch(() => props.readonly, () => remount())

onBeforeUnmount(() => {
  if (bridge) {
    bridge.unmount()
    bridge = null
  }
})
</script>

<template>
  <div class="whiteboard-pane">
    <div ref="canvasRef" class="wb-canvas" />
  </div>
</template>

<style scoped>
.whiteboard-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; width: 100%; background: #fff; }
.wb-canvas { flex: 1; min-height: 0; width: 100%; position: relative; overflow: hidden; }
</style>
