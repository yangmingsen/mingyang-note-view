<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import UniverPresetSheetsCoreZhCN from '@univerjs/preset-sheets-core/locales/zh-CN'
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets'
import '@univerjs/preset-sheets-core/lib/index.css'
import { parseSheetContent, serializeWorkbookData } from '@/utils/sheet'

const props = defineProps({
  modelValue: { type: String, default: '' },
  readonly: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'error'])

const containerRef = ref(null)
let univerInstance = null
let workbook = null
let commandDisposable = null
let lastEmitted = props.modelValue || ''

function onChange() {
  if (!workbook || props.readonly) return
  const text = serializeWorkbookData(workbook.save())
  if (text === lastEmitted) return
  lastEmitted = text
  emit('update:modelValue', text)
}

function mount() {
  const container = containerRef.value
  if (!container) return
  try {
    const { univer, univerAPI } = createUniver({
      locale: LocaleType.ZH_CN,
      locales: {
        [LocaleType.ZH_CN]: mergeLocales(UniverPresetSheetsCoreZhCN),
      },
      presets: [
        UniverSheetsCorePreset({ container }),
      ],
    })
    univerInstance = univer
    const data = parseSheetContent(props.modelValue)
    workbook = univerAPI.createWorkbook(data)
    if (props.readonly) {
      workbook.setEditable(false)
    } else {
      commandDisposable = workbook.onCommandExecuted(onChange)
    }
  } catch (err) {
    console.error('[SheetEditor] 初始化失败', err)
    emit('error', err)
  }
}

onMounted(mount)

onBeforeUnmount(() => {
  if (commandDisposable) {
    commandDisposable.dispose()
    commandDisposable = null
  }
  workbook = null
  if (univerInstance) {
    try { univerInstance.dispose() } catch (_) { /* noop */ }
    univerInstance = null
  }
})
</script>

<template>
  <div class="sheet-pane">
    <div ref="containerRef" class="sheet-canvas" />
  </div>
</template>

<style scoped>
.sheet-pane { flex: 1; min-height: 0; display: flex; flex-direction: column; width: 100%; background: #fff; }
.sheet-canvas { flex: 1; min-height: 0; width: 100%; position: relative; overflow: hidden; }
</style>

<style>
/* Univer 动态创建的下沉菜单/弹窗挂到 body，scoped 样式不生效，需全局覆盖 */
.sheet-canvas .univer-matrix__canvas { outline: none; }
</style>
