<script setup>
import { ref } from 'vue'

const emit = defineEmits(['pick'])

// 仿有道云取色面板：两行预设色块 + 自定义颜色
const palette = [
  '#e64545', '#f08c2e', '#f5c518', '#3fae5a', '#22b8a0', '#2f7fed', '#7b5cf0', '#e04f9a',
  '#9c2b2b', '#a85a12', '#a88410', '#1f6b35', '#137a6c', '#1b4f9e', '#4b3597', '#8f2e60',
]

const customColor = ref('#e64545')
const customInput = ref(null)

function pick(color) {
  emit('pick', color)
}

function openCustom() {
  customInput.value?.click()
}

function onCustomInput(e) {
  customColor.value = e.target.value
}

// 原生取色器确认后（change）再应用，避免拖动选色过程中面板被关闭
function onCustomChange(e) {
  customColor.value = e.target.value
  emit('pick', e.target.value)
}
</script>

<template>
  <div class="color-pop" @mousedown.prevent>
    <div class="swatch-grid">
      <button
        v-for="c in palette"
        :key="c"
        class="swatch"
        :style="{ background: c }"
        :title="c"
        @click="pick(c)"
      />
    </div>
    <div class="color-sep" />
    <button class="custom-row" @click="openCustom">
      <span class="custom-wheel" :style="{ background: customColor }" />
      <span>自定义颜色</span>
    </button>
    <input
      ref="customInput"
      type="color"
      class="custom-input"
      :value="customColor"
      @input="onCustomInput"
      @change="onCustomChange"
    />
  </div>
</template>

<style scoped>
.color-pop {
  position: absolute;
  top: calc(100% + 6px);
  left: -10px;
  width: 198px;
  padding: 10px 10px 6px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.13);
  z-index: 60;
  cursor: default;
}
.swatch-grid {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 6px;
  justify-items: center;
}
.swatch {
  width: 17px;
  height: 17px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.06);
  transition: transform 0.1s, box-shadow 0.1s;
}
.swatch:hover {
  transform: scale(1.15);
  box-shadow: 0 0 0 2px #fff, 0 0 0 3.5px rgba(52, 120, 246, 0.55);
}
.color-sep {
  height: 1px;
  margin: 9px -2px 6px;
  background: var(--border);
}
.custom-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 28px;
  padding: 0 4px;
  border-radius: 5px;
  font-size: 12px;
  color: var(--text-sub);
}
.custom-row:hover {
  background: var(--bg-hover);
  color: var(--text-main);
}
.custom-wheel {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.1);
  background: conic-gradient(#ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30) !important;
  flex: none;
}
.custom-input {
  position: absolute;
  width: 0;
  height: 0;
  opacity: 0;
  pointer-events: none;
}
</style>
