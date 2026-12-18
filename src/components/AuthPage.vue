<script setup>
import { ref } from 'vue'
import Icon from './Icon.vue'
import { api } from '@/api'
import { showToast } from '@/utils/app'

const emit = defineEmits(['success'])

const mode = ref('login')
const loading = ref(false)
const form = ref({ username: '', password: '', nickname: '', email: '' })

function switchMode(m) {
  mode.value = m
  form.value.password = ''
}

async function submit() {
  if (!form.value.username.trim() || !form.value.password) {
    showToast('请输入用户名和密码', 'error')
    return
  }
  if (mode.value === 'register' && form.value.password.length < 4) {
    showToast('密码长度不能少于 4 位', 'error')
    return
  }
  loading.value = true
  try {
    const data = mode.value === 'login'
      ? await api.login(form.value.username.trim(), form.value.password)
      : await api.register({
          username: form.value.username.trim(),
          password: form.value.password,
          nickname: form.value.nickname.trim(),
          email: form.value.email.trim(),
        })
    showToast(mode.value === 'login' ? '欢迎回来' : '注册成功，欢迎使用')
    emit('success', data)
  } catch (e) {
    showToast(e.message, 'error')
  } finally {
    loading.value = false
  }
}

function fillDemo(user, pwd) {
  mode.value = 'login'
  form.value.username = user
  form.value.password = pwd
}
</script>

<template>
  <div class="auth-page">
    <div class="auth-brand">
      <div class="brand-inner">
        <div class="brand-logo">
          <div class="logo-mark"><Icon name="file-text" :size="26" /></div>
          <span>明阳云笔记</span>
        </div>
        <h1>记录每一刻灵感<br />让知识有序沉淀</h1>
        <p class="brand-desc">简洁高效的多用户云笔记，支持文件夹目录树、富文本编辑、标签、加星与多栏布局自由切换。</p>
        <div class="brand-features">
          <div><Icon name="folder" :size="16" /><span>多级文件夹目录树</span></div>
          <div><Icon name="edit" :size="16" /><span>所见即所得富文本编辑</span></div>
          <div><Icon name="layout-three" :size="16" /><span>三栏 / 两栏 / 一栏随心切</span></div>
          <div><Icon name="cloud" :size="16" /><span>多用户数据隔离与云端保存</span></div>
        </div>
        <div class="brand-dots"><i /><i /><i /></div>
      </div>
    </div>

    <div class="auth-form-panel">
      <div class="auth-card">
        <div class="tabs">
          <button :class="{ active: mode === 'login' }" @click="switchMode('login')">登录</button>
          <button :class="{ active: mode === 'register' }" @click="switchMode('register')">注册</button>
        </div>
        <h2>{{ mode === 'login' ? '欢迎回来' : '创建账号' }}</h2>
        <p class="subtitle">{{ mode === 'login' ? '登录明阳云笔记，继续你的记录' : '开始构建属于你的知识库' }}</p>

        <form @submit.prevent="submit">
          <label class="field">
            <span>用户名</span>
            <input v-model="form.username" class="input" placeholder="请输入用户名" autocomplete="username" />
          </label>
          <label v-if="mode === 'register'" class="field">
            <span>昵称 <em>选填</em></span>
            <input v-model="form.nickname" class="input" placeholder="怎么称呼你" />
          </label>
          <label v-if="mode === 'register'" class="field">
            <span>邮箱 <em>选填</em></span>
            <input v-model="form.email" class="input" placeholder="name@example.com" autocomplete="email" />
          </label>
          <label class="field">
            <span>密码</span>
            <input v-model="form.password" class="input" type="password" placeholder="请输入密码" autocomplete="current-password" />
          </label>
          <button class="btn btn-primary submit-btn" type="submit" :disabled="loading">
            {{ loading ? '请稍候...' : (mode === 'login' ? '登 录' : '注 册') }}
          </button>
        </form>

        <div class="demo-tip">
          <span>体验账号</span>
          <button @click="fillDemo('yms', '123')">yms / 123</button>
          <button @click="fillDemo('demo', '123456')">demo / 123456</button>
        </div>
      </div>
      <p class="copyright">明阳云笔记 · 本地个人版</p>
    </div>
  </div>
</template>

<style scoped>
.auth-page { display: flex; width: 100%; height: 100%; background: #fff; }
.auth-brand {
  width: 46%;
  min-width: 380px;
  background: linear-gradient(145deg, #eaf2ff 0%, #dbe8ff 48%, #cfe0ff 100%);
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
}
.auth-brand::after {
  content: '';
  position: absolute;
  right: -120px;
  bottom: -140px;
  width: 420px;
  height: 420px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.35);
}
.auth-brand::before {
  content: '';
  position: absolute;
  left: -80px;
  top: -100px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.28);
}
.brand-inner { position: relative; z-index: 1; padding: 0 64px; }
.brand-logo { display: flex; align-items: center; gap: 12px; font-size: 20px; font-weight: 700; color: #1d3f7a; margin-bottom: 42px; }
.logo-mark {
  width: 42px; height: 42px; border-radius: 11px;
  background: var(--primary); color: #fff;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 6px 16px rgba(52, 120, 246, 0.3);
}
.auth-brand h1 { font-size: 34px; line-height: 1.45; margin: 0 0 18px; color: #17325e; font-weight: 700; }
.brand-desc { font-size: 14px; line-height: 1.8; color: #4b668f; max-width: 380px; margin: 0 0 34px; }
.brand-features { display: flex; flex-direction: column; gap: 13px; }
.brand-features div { display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: #33527e; }
.brand-features .y-icon { color: var(--primary); }
.brand-dots { display: flex; gap: 7px; margin-top: 46px; }
.brand-dots i { width: 7px; height: 7px; border-radius: 50%; background: rgba(52, 120, 246, 0.28); }
.brand-dots i:first-child { width: 22px; border-radius: 4px; background: var(--primary); }

.auth-form-panel { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.auth-card { width: 360px; }
.tabs { display: flex; gap: 26px; border-bottom: 1px solid var(--border); margin-bottom: 26px; }
.tabs button { padding: 0 2px 12px; font-size: 16px; color: var(--text-muted); position: relative; font-weight: 500; }
.tabs button.active { color: var(--primary); font-weight: 600; }
.tabs button.active::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--primary); border-radius: 2px; }
.auth-card h2 { font-size: 24px; margin: 0 0 6px; font-weight: 600; }
.subtitle { font-size: 13px; color: var(--text-muted); margin: 0 0 26px; }
.field { display: block; margin-bottom: 16px; }
.field span { display: block; font-size: 12.5px; color: var(--text-sub); margin-bottom: 7px; }
.field em { font-style: normal; color: var(--text-muted); font-size: 11px; }
.field .input { height: 40px; }
.submit-btn { width: 100%; height: 42px; font-size: 14.5px; font-weight: 600; margin-top: 6px; }
.submit-btn:disabled { opacity: 0.65; cursor: not-allowed; }
.demo-tip {
  display: flex; align-items: center; gap: 8px;
  margin-top: 22px; padding: 11px 13px;
  background: #f7f9fc; border: 1px solid var(--border); border-radius: 8px;
  font-size: 12px; color: var(--text-muted);
}
.demo-tip button { color: var(--primary); font-size: 12px; padding: 3px 7px; border-radius: 4px; background: #eaf1ff; }
.demo-tip button:hover { background: #dbe8ff; }
.copyright { position: fixed; bottom: 22px; font-size: 12px; color: var(--text-muted); }
</style>
