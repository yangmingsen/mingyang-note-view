<script setup>
import { nextTick, ref, watch } from 'vue'
import Icon from './Icon.vue'
import { api } from '@/api'
import { showToast } from '@/utils/app'

const props = defineProps({
  targetType: { type: String, default: 'note' },
  targetId: { type: String, default: '' },
  title: { type: String, default: '' },
})
const emit = defineEmits(['unlock', 'cancel', 'leave'])

const password = ref('')
const loading = ref(false)
const inputRef = ref(null)

watch(() => props.targetId, () => {
  password.value = ''
  nextTick(() => inputRef.value?.focus())
}, { immediate: true })

async function submit() {
  const value = password.value.trim()
  if (!value) {
    showToast('请输入阅读密码', 'error')
    return
  }
  loading.value = true
  try {
    const result = await api.unlock(props.targetType, props.targetId, value)
    emit('unlock', result)
  } catch (e) {
    showToast(e.message || '密码错误，请重新输入', 'error')
  } finally {
    loading.value = false
  }
}

async function cancelEncrypt() {
  loading.value = true
  try {
    // 直接加密未设密码时后端允许空密码直接取消；已设密码时由调用方弹出校验
    await api.cancelReadingPassword(props.targetType, props.targetId, '')
    showToast('已取消阅读密码')
    emit('cancel')
  } catch (e) {
    // 已设置密码：需要输入密码取消，交给父组件弹框处理
    if (e && e.code === 204007) {
      emit('cancel', { needPassword: true })
    } else {
      showToast(e.message || '取消失败', 'error')
    }
  } finally {
    loading.value = false
  }
}

function forgot() {
  showToast('请联系笔记创建者重置阅读密码', 'info')
}
</script>

<template>
  <div class="locked-view">
    <div class="locked-top" v-if="title">
      <Icon name="lock" :size="15" />
      <span>{{ title }}</span>
      <button class="icon-btn" title="返回" @click="emit('leave')"><Icon name="close" :size="16" /></button>
    </div>
    <!-- 对齐有道云笔记：不放大锁图标和提示语，背景透明，只留输入框 + 确定 + 取消阅读密码 -->
    <div class="locked-body">
      <div class="locked-form">
        <input
          ref="inputRef"
          v-model="password"
          class="locked-input"
          type="password"
          placeholder="请输入阅读密码"
          autocomplete="off"
          @keyup.enter="submit"
        />
        <button class="locked-submit" :disabled="loading" @click="submit">{{ loading ? '验证中…' : '确定' }}</button>
      </div>
      <div class="locked-foot">
        <button @click="cancelEncrypt">取消阅读密码</button>
        <span class="dot">·</span>
        <button @click="forgot">忘记密码</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.locked-view {
  /* 与 .editor-pane.no-note 一致：占满编辑区 + 半透明蒙版，能透出用户背景图 */
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-panel, #fff);
}
.locked-top {
  height: 46px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border, #eef0f3);
  color: var(--text-main, #252a30);
  font-size: 14px;
  font-weight: 600;
}
.locked-top .icon-btn {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--text-sub, #8a9099);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}
.locked-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  gap: 14px;
}
.locked-form { display: flex; align-items: center; }
.locked-input {
  width: 240px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border-strong, #dfe2e8);
  border-right: none;
  border-radius: 4px 0 0 4px;
  outline: none;
  background: rgba(255, 255, 255, 0.9);
  color: #1f2329;
  font-size: 13px;
  box-sizing: border-box;
}
.locked-input:focus { border-color: var(--primary); }
.locked-submit {
  width: 72px;
  height: 36px;
  border: none;
  border-radius: 0 4px 4px 0;
  background: var(--primary);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}
.locked-submit:disabled { opacity: 0.7; cursor: default; }
.locked-foot { font-size: 12px; color: var(--text-muted, #a1a6ad); display: flex; align-items: center; gap: 6px; }
.locked-foot button { border: none; background: transparent; color: var(--primary); cursor: pointer; font-size: 12px; padding: 0; }
.locked-foot .dot { color: #c8ccd2; }
</style>
