<script setup>
import { nextTick, ref, watch } from 'vue'
import { api } from '@/api'
import { showToast } from '@/utils/app'

const props = defineProps({
  show: { type: Boolean, default: false },
  hasKey: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'success'])

const oldKey = ref('')
const newKey = ref('')
const confirmKey = ref('')
const loading = ref(false)
const newKeyRef = ref(null)

watch(() => props.show, (show) => {
  if (!show) return
  oldKey.value = ''
  newKey.value = ''
  confirmKey.value = ''
  nextTick(() => (props.hasKey ? null : newKeyRef.value)?.focus())
})

async function submit() {
  const fresh = newKey.value.trim()
  if (!fresh) {
    showToast('请输入新的加密密钥', 'error')
    return
  }
  if (fresh !== confirmKey.value.trim()) {
    showToast('两次输入的密钥不一致', 'error')
    return
  }
  if (props.hasKey && !oldKey.value.trim()) {
    showToast('请输入原加密密钥', 'error')
    return
  }
  loading.value = true
  try {
    await api.setCryptoKey(oldKey.value.trim(), fresh)
    emit('success')
  } catch (e) {
    showToast(e.message || '密钥设置失败', 'error')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="key-mask" @click.self="emit('close')">
      <div class="key-card">
        <div class="key-title">{{ hasKey ? '更换笔记加密密钥' : '设置笔记加密密钥' }}</div>
        <p class="key-desc">
          该密钥用于加密数据库中的笔记正文与摘要。更换时系统会先用原密钥解密，再用新密钥重新加密。
        </p>
        <label v-if="hasKey" class="key-label">原加密密钥</label>
        <input v-if="hasKey" v-model="oldKey" class="key-input" type="password" placeholder="请输入原加密密钥" />
        <label class="key-label">新加密密钥</label>
        <input ref="newKeyRef" v-model="newKey" class="key-input" type="password" placeholder="请输入新加密密钥" />
        <label class="key-label">确认新密钥</label>
        <input v-model="confirmKey" class="key-input" type="password" placeholder="请再次输入新加密密钥"
               @keyup.enter="submit" @keydown.esc="emit('close')" />
        <div class="key-actions">
          <button class="btn btn-outline" @click="emit('close')">取消</button>
          <button class="btn btn-primary" :disabled="loading" @click="submit">{{ loading ? '处理中…' : '确定' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.key-mask {
  position: fixed;
  inset: 0;
  z-index: 3100;
  background: rgba(31, 35, 41, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}
.key-card {
  width: 420px;
  background: #fff;
  border: 1px solid #eceef2;
  border-radius: 14px;
  box-shadow: 0 18px 50px rgba(24, 28, 35, 0.16);
  padding: 22px 24px 18px;
}
.key-title { font-size: 15px; font-weight: 600; color: #1f2329; }
.key-desc { margin: 8px 0 16px; font-size: 12px; line-height: 1.7; color: #8a9099; }
.key-label { display: block; margin: 10px 0 6px; font-size: 12px; color: #646a73; }
.key-input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid #dfe2e8;
  border-radius: 6px;
  outline: none;
  color: #1f2329;
  font-size: 13px;
  box-sizing: border-box;
}
.key-input:focus { border-color: #3478f6; box-shadow: 0 0 0 2px rgba(52, 120, 246, 0.12); }
.key-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
</style>
