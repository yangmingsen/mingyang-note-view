<script setup>
import { nextTick, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { api } from '@/api'
import { showToast } from '@/utils/app'

const props = defineProps({
  show: { type: Boolean, default: false },
  targetType: { type: String, default: '' },
  targetId: { type: String, default: '' },
})
const emit = defineEmits(['close', 'success'])

const password = ref('')
const loading = ref(false)
const inputRef = ref(null)

watch(() => props.show, (show) => {
  if (!show) return
  password.value = ''
  nextTick(() => inputRef.value?.focus())
})

const title = () => props.targetType === 'folder' ? '文件夹已加密' : '笔记已加密'
const hint = () => props.targetType === 'folder'
  ? '请输入文件夹阅读密码后进入'
  : '请输入笔记阅读密码后查看内容'

async function submit() {
  const value = password.value.trim()
  if (!value) {
    showToast('请输入阅读密码', 'error')
    return
  }
  loading.value = true
  try {
    const result = await api.unlock(props.targetType, props.targetId, value)
    emit('success', result)
  } catch (e) {
    showToast(e.message || '密码错误，请重新输入', 'error')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="unlock-mask" @click.self="emit('close')">
      <div class="unlock-card">
        <div class="unlock-icon"><Icon name="lock" :size="30" /></div>
        <div class="unlock-title">{{ title() }}</div>
        <div class="unlock-hint">{{ hint() }}</div>
        <input
          ref="inputRef"
          v-model="password"
          class="unlock-input"
          type="password"
          placeholder="请输入阅读密码"
          autocomplete="off"
          @keyup.enter="submit"
          @keydown.esc="emit('close')"
        />
        <button class="unlock-submit" :disabled="loading" @click="submit">{{ loading ? '验证中…' : '解锁' }}</button>
        <div class="unlock-foot">
          <span>忘记阅读密码？</span>
          <button @click="showToast('请联系笔记创建者重置阅读密码', 'info')">忘记密码</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.unlock-mask {
  position: fixed;
  inset: 0;
  z-index: 3200;
  background: rgba(31, 35, 41, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}
.unlock-card {
  width: 360px;
  padding: 26px 28px 20px;
  background: #fff;
  border: 1px solid #eceef2;
  border-radius: 14px;
  box-shadow: 0 18px 50px rgba(24, 28, 35, 0.16);
  text-align: center;
}
.unlock-icon {
  width: 52px;
  height: 52px;
  margin: 0 auto 14px;
  border-radius: 50%;
  background: #eef3ff;
  color: #3478f6;
  display: flex;
  align-items: center;
  justify-content: center;
}
.unlock-title { font-size: 16px; font-weight: 600; color: #1f2329; }
.unlock-hint { margin-top: 6px; font-size: 12px; color: #98a0aa; }
.unlock-input {
  width: 100%;
  height: 36px;
  margin-top: 18px;
  padding: 0 12px;
  border: 1px solid #dfe2e8;
  border-radius: 6px;
  outline: none;
  background: #fff;
  color: #1f2329;
  font-size: 13px;
  box-sizing: border-box;
}
.unlock-input:focus { border-color: #3478f6; box-shadow: 0 0 0 2px rgba(52, 120, 246, 0.12); }
.unlock-submit {
  width: 100%;
  height: 36px;
  margin-top: 12px;
  border: none;
  border-radius: 6px;
  background: #3478f6;
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}
.unlock-submit:disabled { opacity: 0.7; cursor: default; }
.unlock-foot {
  margin-top: 14px;
  display: flex;
  justify-content: center;
  gap: 8px;
  font-size: 11px;
  color: #a1a6ad;
}
.unlock-foot button { border: none; background: transparent; color: #3478f6; cursor: pointer; font-size: 11px; }
</style>
