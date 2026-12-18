<script setup>
import { ref, watch, computed } from 'vue'
import Icon from './Icon.vue'
import { api } from '@/api'
import { state, userAvatar, showToast } from '@/utils/app'

defineOptions({ name: 'ProfileModal' })

const props = defineProps({ show: Boolean })
const emit = defineEmits(['close'])

const form = ref({
  nickname: '',
  gender: 'secret',
  regionProvince: '',
  regionCity: '',
  signature: '',
})
const previewAvatar = ref('')      // 上传后后端返回的访问地址（/api/files/{fileId}）
const uploadingAvatar = ref(false)
const saving = ref(false)
const fileInput = ref(null)

// 精简省市数据（后续可替换为完整行政区划接口）
const regions = {
  广东: ['广州', '深圳', '珠海', '东莞', '佛山'],
  北京: ['北京'],
  上海: ['上海'],
  浙江: ['杭州', '宁波', '温州'],
  江苏: ['南京', '苏州', '无锡'],
  四川: ['成都', '绵阳'],
  湖北: ['武汉', '宜昌'],
  福建: ['福州', '厦门'],
  山东: ['济南', '青岛'],
}
const provinces = Object.keys(regions)
const cities = computed(() => regions[form.value.regionProvince] || [])

function syncForm() {
  const u = state.user || {}
  form.value = {
    nickname: u.nickname || '',
    gender: u.gender || 'secret',
    regionProvince: u.regionProvince || '',
    regionCity: u.regionCity || '',
    signature: u.signature || '',
  }
  previewAvatar.value = ''
}

watch(() => props.show, (v) => { if (v) syncForm() })

const displayedAvatar = computed(() => previewAvatar.value || userAvatar())
const accountText = computed(() => state.user?.email || state.user?.username || '')

function onProvinceChange() {
  form.value.regionCity = ''
}

function pickAvatar() {
  fileInput.value?.click()
}

async function onAvatarFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
    showToast('仅支持 JPG、PNG、GIF、WEBP 格式', 'error')
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast('图片大小需小于 5MB', 'error')
    return
  }
  uploadingAvatar.value = true
  try {
    const res = await api.uploadAvatar(file)
    // fileId 已写入后端 user.avatar；预览改用文件服务器访问地址
    Object.assign(state.user, res.user)
    previewAvatar.value = res.accessUrl || userAvatar(state.user)
    showToast('头像已上传')
  } catch (err) {
    showToast(err.message || '头像上传失败', 'error')
  } finally {
    uploadingAvatar.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const payload = {
      nickname: form.value.nickname.trim() || state.user?.username,
      gender: form.value.gender,
      regionProvince: form.value.regionProvince,
      regionCity: form.value.regionCity,
      signature: form.value.signature,
    }
    // 头像在选图时已通过 /api/auth/avatar 上传并落库，无需随资料再次提交
    const updated = await api.updateProfile(payload)
    Object.assign(state.user, updated)
    previewAvatar.value = ''
    showToast('个人信息已保存')
    emit('close')
  } catch (e) {
    showToast(e.message, 'error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="show" class="modal-mask" @click.self="emit('close')">
    <div class="modal-box profile-box">
      <div class="modal-header">
        <span>个人信息</span>
        <button class="icon-btn" @click="emit('close')"><Icon name="close" :size="16" /></button>
      </div>
      <div class="profile-body">
        <div class="profile-row avatar-row">
          <span class="profile-label">头像</span>
          <img class="profile-avatar" :src="displayedAvatar" alt="头像" />
          <div class="avatar-upload">
            <button class="btn btn-outline btn-sm" :disabled="uploadingAvatar" @click="pickAvatar">{{ uploadingAvatar ? '上传中…' : '上传新头像' }}</button>
            <small>支持 JPG、PNG、GIF、WEBP，小于 5MB</small>
            <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden @change="onAvatarFile" />
          </div>
        </div>

        <div class="profile-row">
          <span class="profile-label">账号</span>
          <span class="account-text">{{ accountText }}</span>
        </div>

        <div class="profile-row">
          <span class="profile-label">昵称</span>
          <input v-model="form.nickname" class="input" placeholder="请输入昵称" maxlength="32" />
        </div>

        <div class="profile-row">
          <span class="profile-label">性别</span>
          <div class="gender-group">
            <label v-for="g in [{ v: 'male', t: '男' }, { v: 'female', t: '女' }, { v: 'secret', t: '保密' }]" :key="g.v" class="radio-item">
              <input v-model="form.gender" type="radio" :value="g.v" />
              <span>{{ g.t }}</span>
            </label>
          </div>
        </div>

        <div class="profile-row">
          <span class="profile-label">地区</span>
          <div class="region-group">
            <select v-model="form.regionProvince" class="input" @change="onProvinceChange">
              <option value="">省 / 直辖市</option>
              <option v-for="p in provinces" :key="p" :value="p">{{ p }}</option>
            </select>
            <select v-model="form.regionCity" class="input" :disabled="!form.regionProvince">
              <option value="">市</option>
              <option v-for="c in cities" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
        </div>

        <div class="profile-row signature-row">
          <span class="profile-label">签名</span>
          <textarea v-model="form.signature" class="input" rows="3" maxlength="200" placeholder="写点什么吧…"></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" @click="emit('close')">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.profile-box { width: 480px; }
.profile-body { padding: 6px 22px 14px; display: flex; flex-direction: column; gap: 14px; }
.profile-row { display: flex; align-items: center; gap: 14px; }
.profile-label { width: 44px; flex: none; font-size: 13px; color: var(--text-sub); }
.profile-row .input { flex: 1; margin: 0; }
.avatar-row { align-items: center; }
.profile-avatar { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; border: 1px solid var(--border); flex: none; }
.avatar-upload { display: flex; flex-direction: column; gap: 4px; }
.avatar-upload small { font-size: 11px; color: var(--text-muted); }
.account-text { font-size: 13px; color: var(--text-sub); }
.gender-group { display: flex; align-items: center; gap: 20px; }
.radio-item { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; color: var(--text-main); cursor: pointer; }
.radio-item input { accent-color: var(--primary); }
.region-group { flex: 1; display: flex; gap: 10px; }
.region-group .input { flex: 1; }
.signature-row { align-items: flex-start; }
.signature-row .profile-label { padding-top: 8px; }
.signature-row textarea { resize: vertical; font-family: inherit; line-height: 1.5; }
</style>
