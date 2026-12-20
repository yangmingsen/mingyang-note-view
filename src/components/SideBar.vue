<script setup>
import { ref, computed, watch } from 'vue'
import Icon from './Icon.vue'
import FolderTree from './FolderTree.vue'
import { state, setLayout, userAvatar, showToast } from '@/utils/app'
import { dragState, clearDrag, findNode, buildBlockedIds } from '@/utils/dragState'
import { api } from '@/api'

const emit = defineEmits([
  'new-note', 'new-file-note', 'new-folder', 'select-view', 'select-folder', 'select-folder-root', 'select-tag',
  'new-tag', 'delete-tag', 'folder-menu', 'show-menu', 'logout',
  'open-profile', 'placeholder', 'folders-changed', 'notes-moved', 'open-crypto-key',
])

const showFolderTree = ref(true)
const showTagList = ref(false)
const popover = ref('') // 'folders' | 'tags' | ''

const navItems = [
  { key: 'latest', label: '最新', icon: 'clock' },
  { key: 'shared', label: '与我分享', icon: 'share' },
  { key: 'starred', label: '加星', icon: 'star' },
  { key: 'trash', label: '回收站', icon: 'trash' },
]

const compactNav = [
  { key: 'latest', label: '最新', icon: 'clock' },
  { key: 'folders', label: '我的文件夹', icon: 'folder' },
  { key: 'shared', label: '与我分享', icon: 'share' },
  { key: 'starred', label: '加星', icon: 'star' },
  { key: 'tags', label: '标签', icon: 'tag' },
  { key: 'trash', label: '回收站', icon: 'trash' },
]

const avatarUrl = computed(() => userAvatar())
const userNickname = computed(() => state.user?.nickname || state.user?.username || '我')
const layouts = [
  { key: 'three', icon: 'layout-three', title: '三栏布局' },
  { key: 'two', icon: 'layout-two', title: '两栏布局' },
  { key: 'one', icon: 'layout-one', title: '一栏（内容最大化）' },
]

function onNewClick(ev) {
  emit('show-menu', ev, [
    { label: '富文本笔记', icon: 'file-text', action: () => emit('new-note', 'rich_text') },
    { label: 'Markdown 笔记', icon: 'code', action: () => emit('new-note', 'markdown') },
    { label: '脑图笔记', icon: 'mindmap', action: () => emit('new-note', 'mindmap') },
    { label: '白板笔记', icon: 'whiteboard', action: () => emit('new-note', 'whiteboard') },
    { label: '表格笔记', icon: 'table', action: () => emit('new-note', 'sheet') },
    { divider: true },
    { label: '上传文件', icon: 'attachment', action: () => emit('new-file-note') },
    { label: '新建文件夹', icon: 'folder-plus', action: () => emit('new-folder', null) },
  ])
}

function onAvatarClick(ev) {
  emit('show-menu', ev, [
    { label: '消息通知', icon: 'bell', action: () => emit('placeholder', '消息通知') },
    { label: '个人信息', icon: 'user', action: () => emit('open-profile') },
    { label: '主题模式', icon: 'moon', arrow: true, action: () => emit('placeholder', '主题模式') },
    { label: '账号设置', icon: 'settings', arrow: true, action: () => emit('open-profile') },
    { divider: true },
    { label: '设置笔记加密秘钥', icon: 'lock', action: () => emit('open-crypto-key') },
    { label: '导入笔记', icon: 'import', action: () => emit('placeholder', '导入笔记') },
    { label: '帮助中心', icon: 'help', action: () => emit('placeholder', '帮助中心') },
    { divider: true },
    { label: '退出登录', icon: 'logout', danger: true, action: () => emit('logout') },
  ], ev.currentTarget)
}

function toggleFolderTree() {
  showFolderTree.value = !showFolderTree.value
  if (showFolderTree.value) showTagList.value = false
}

// 点击「我的文件夹」根标题：右侧列表切换到一级文件夹视图（有道云行为）
function onFolderRootClick() {
  showFolderTree.value = true
  showTagList.value = false
  emit('select-folder-root')
}

function toggleTagList() {
  showTagList.value = !showTagList.value
  if (showTagList.value) showFolderTree.value = false
}

function selectFolder(folder) {
  emit('select-folder', folder)
  popover.value = ''
}

function onFolderToggle(id) {
  const i = state.expandedFolders.indexOf(id)
  if (i === -1) state.expandedFolders.push(id)
  else state.expandedFolders.splice(i, 1)
}

// ===== 目录树拖拽移动 =====
// 拖文件夹时：自身及其所有后代都不能作为放置目标（否则会形成环）
const blockedIds = computed(() => {
  if (dragState.type !== 'folder' || !dragState.id) return new Set()
  return buildBlockedIds(state.folders, dragState.id)
})
const rootDropActive = ref(false)
watch(() => dragState.active, (active) => { if (!active) rootDropActive.value = false })

// 在树里定位节点，同时拿到它所在的兄弟数组与父 id
function locate(nodes, id, parentId = '0') {
  const index = nodes.findIndex((n) => n.id === id)
  if (index !== -1) return { node: nodes[index], siblings: nodes, index, parentId }
  for (const n of nodes) {
    const r = locate(n.children || [], id, n.id)
    if (r) return r
  }
  return null
}

// 同级重排：按给定顺序把 sortOrder 写成 0..n-1
async function persistOrder(parentId, orderedIds) {
  for (let i = 0; i < orderedIds.length; i++) {
    await api.updateFolder(orderedIds[i], { sortOrder: i })
  }
}

async function moveFolder(folderId, targetId, position) {
  const target = locate(state.folders, targetId)
  const src = locate(state.folders, folderId)
  if (!target || !src) return
  try {
    if (position === 'into') {
      // 拖到目标行中间：成为其子文件夹
      await api.updateFolder(folderId, { parentId: targetId })
      if (!state.expandedFolders.includes(targetId)) state.expandedFolders.push(targetId)
    } else {
      // 拖到目标行上/下边缘：同级排序，跨父级时先改父级
      const newParentId = target.parentId
      if (src.parentId !== newParentId) {
        await api.updateFolder(folderId, { parentId: newParentId })
      }
      const fresh = await api.folderTree()
      const siblings = newParentId === '0' ? fresh : (findNode(fresh, newParentId)?.children || [])
      const ordered = siblings.map((n) => n.id).filter((id) => id !== folderId)
      const at = ordered.indexOf(targetId)
      ordered.splice(position === 'before' ? at : at + 1, 0, folderId)
      await persistOrder(newParentId, ordered)
    }
    emit('folders-changed')
    showToast('已移动文件夹')
  } catch (e) {
    showToast('移动失败：' + (e.message || '未知错误'), 'error')
  }
}

async function onTreeDrop({ targetId, position }) {
  const { active, type, id, noteIds } = dragState
  const blocked = blockedIds.value
  clearDrag()
  if (!active || !id) return
  if (type === 'note') {
    const ids = noteIds?.length ? noteIds : [id]
    try {
      for (const noteId of ids) await api.moveNote(noteId, targetId)
      emit('notes-moved')
      showToast(ids.length > 1 ? `已移动 ${ids.length} 篇笔记` : '已移动笔记')
    } catch (e) {
      showToast('移动失败：' + (e.message || '未知错误'), 'error')
    }
    return
  }
  if (type === 'folder') {
    if (blocked.has(targetId)) {
      showToast('不能把文件夹移动到自己或子文件夹下', 'error')
      return
    }
    await moveFolder(id, targetId, position)
  }
}

function onRootDragOver(ev) {
  if (!dragState.active) return
  ev.preventDefault()
  ev.dataTransfer.dropEffect = 'move'
  rootDropActive.value = true
}
function onRootDragLeave(ev) {
  if (ev.currentTarget.contains(ev.relatedTarget)) return
  rootDropActive.value = false
}
async function onRootDrop(ev) {
  ev.preventDefault()
  ev.stopPropagation()
  rootDropActive.value = false
  const { active, type, id, noteIds } = dragState
  clearDrag()
  if (!active || !id) return
  try {
    if (type === 'note') {
      const ids = noteIds?.length ? noteIds : [id]
      for (const noteId of ids) await api.moveNote(noteId, '0')
      emit('notes-moved')
    } else if (type === 'folder') {
      await api.updateFolder(id, { parentId: '0' })
      emit('folders-changed')
    }
    showToast('已移动到根目录')
  } catch (e) {
    showToast('移动失败：' + (e.message || '未知错误'), 'error')
  }
}

function onCompactNav(key) {
  if (key === 'folders') {
    // 仿有道云：单击文件夹图标直接进入「我的文件夹」根视图，不弹目录树浮层
    popover.value = ''
    emit('select-folder-root')
    return
  }
  if (key === 'tags') {
    popover.value = popover.value === 'tags' ? '' : 'tags'
    return
  }
  popover.value = ''
  emit('select-view', key)
}
</script>

<template>
  <!-- ===== 三栏：完整文字侧边栏 ===== -->
  <aside v-if="state.layout === 'three'" class="sidebar full">
    <div class="user-area">
      <button class="avatar" title="账号菜单" @click.stop="onAvatarClick">
        <img :src="avatarUrl" :alt="userNickname" />
      </button>
    </div>

    <button class="new-btn" @click.stop="onNewClick">
      <Icon name="plus" :size="16" /> 新建
    </button>

    <div class="nav-scroll">
      <button
        v-for="item in navItems.slice(0, 1)"
        :key="item.key"
        class="nav-item"
        :class="{ active: state.view === item.key }"
        @click="emit('select-view', item.key)"
      >
        <Icon :name="item.icon" :size="16" /> <span>{{ item.label }}</span>
      </button>

      <div
        class="nav-item folder-root"
        :class="{ active: state.view === 'folders', 'root-drop': rootDropActive }"
        @dragover="onRootDragOver"
        @dragleave="onRootDragLeave"
        @drop="onRootDrop"
      >
        <button class="root-arrow" :class="{ open: showFolderTree }" title="展开/收起目录树" @click.stop="toggleFolderTree">
          <Icon name="chevron-right" :size="12" />
        </button>
        <button class="folder-root-link" title="我的文件夹" @click="onFolderRootClick">
          <Icon name="folder" :size="15" /> <span>我的文件夹</span>
        </button>
      </div>
      <FolderTree
        v-show="showFolderTree"
        :nodes="state.folders"
        :selected-id="state.view === 'folder' ? state.folderId : ''"
        :expanded-ids="state.expandedFolders"
        :blocked-ids="blockedIds"
        @select="(f) => emit('select-folder', f)"
        @toggle="onFolderToggle"
        @create-child="(f) => emit('new-folder', f)"
        @menu="(ev, f) => emit('folder-menu', ev, f)"
        @drop="onTreeDrop"
      />

      <button
        v-for="item in navItems.slice(1, 2)"
        :key="item.key"
        class="nav-item"
        :class="{ active: state.view === item.key }"
        @click="emit('select-view', item.key)"
      >
        <Icon :name="item.icon" :size="16" /> <span>{{ item.label }}</span>
      </button>

      <button class="nav-item" :class="{ active: state.view === 'starred' }" @click="emit('select-view', 'starred')">
        <Icon name="star" :size="16" /> <span>加星</span>
      </button>

      <button class="nav-item" :class="{ active: state.view === 'tag' }" @click="toggleTagList">
        <Icon name="tag" :size="16" /> <span>标签</span>
      </button>
      <div v-show="showTagList" class="tag-list">
        <div v-for="tag in state.tags" :key="tag.id" class="tag-item"
             :class="{ active: state.view === 'tag' && state.tagId === tag.id }"
             @click="emit('select-tag', tag)">
          <Icon name="tag" :size="12" /> <span>{{ tag.name }}</span>
          <small>{{ tag.noteCount }}</small>
          <button class="tag-del" title="删除标签" @click.stop="emit('delete-tag', tag)">
            <Icon name="close" :size="10" />
          </button>
        </div>
        <button class="tag-add" @click="emit('new-tag')"><Icon name="plus" :size="12" /> 新建标签</button>
      </div>

      <button class="nav-item" :class="{ active: state.view === 'trash' }" @click="emit('select-view', 'trash')">
        <Icon name="trash" :size="16" /> <span>回收站</span>
      </button>
      <button class="nav-item" @click="emit('select-view', 'shared')">
        <Icon name="cloud" :size="16" /> <span>云协作</span>
      </button>
    </div>

    <div class="sidebar-footer">
      <div class="layout-switch">
        <button v-for="l in layouts" :key="l.key" :title="l.title"
                :class="{ active: state.layout === l.key }" @click="setLayout(l.key)">
          <Icon :name="l.icon" :size="15" />
        </button>
      </div>
    </div>
  </aside>

  <!-- ===== 两栏：窄图标侧边栏 ===== -->
  <aside v-else class="sidebar compact">
    <button class="avatar small" title="账号菜单" @click.stop="onAvatarClick">
      <img :src="avatarUrl" :alt="userNickname" />
    </button>
    <button class="plus-square" title="新建" @click.stop="onNewClick">
      <Icon name="plus" :size="18" />
    </button>

    <div class="compact-nav">
      <button v-for="item in compactNav" :key="item.key" :title="item.label"
              :class="{ active: (item.key === 'folders' && (state.view === 'folder' || state.view === 'folders')) || state.view === item.key || popover === item.key }"
              @click.stop="onCompactNav(item.key)">
        <Icon :name="item.icon" :size="18" />
      </button>
    </div>

    <div class="compact-footer">
      <div class="layout-switch vertical">
        <button v-for="l in layouts" :key="l.key" :title="l.title"
                :class="{ active: state.layout === l.key }" @click="setLayout(l.key)">
          <Icon :name="l.icon" :size="14" />
        </button>
      </div>
    </div>

    <!-- 目录树浮层 -->
    <div v-if="popover === 'folders'" class="side-popover" @click.stop>
      <div
        class="popover-title"
        :class="{ 'root-drop': rootDropActive }"
        @dragover="onRootDragOver"
        @dragleave="onRootDragLeave"
        @drop="onRootDrop"
      >
        <span>我的文件夹</span>
        <button class="icon-btn" @click="emit('new-folder', null)"><Icon name="folder-plus" :size="14" /></button>
      </div>
      <div class="popover-scroll">
        <FolderTree
          :nodes="state.folders"
          :selected-id="state.view === 'folder' ? state.folderId : ''"
          :expanded-ids="state.expandedFolders"
          :blocked-ids="blockedIds"
          @select="selectFolder"
          @toggle="onFolderToggle"
          @create-child="(f) => emit('new-folder', f)"
          @menu="(ev, f) => emit('folder-menu', ev, f)"
          @drop="onTreeDrop"
        />
      </div>
    </div>
    <!-- 标签浮层 -->
    <div v-if="popover === 'tags'" class="side-popover" @click.stop>
      <div class="popover-title">
        <span>标签</span>
        <button class="icon-btn" @click="emit('new-tag')"><Icon name="plus" :size="14" /></button>
      </div>
      <div class="popover-scroll">
        <div v-for="tag in state.tags" :key="tag.id" class="tag-item"
             :class="{ active: state.view === 'tag' && state.tagId === tag.id }"
             @click="emit('select-tag', tag); popover = ''">
          <Icon name="tag" :size="12" /> <span>{{ tag.name }}</span><small>{{ tag.noteCount }}</small>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  flex: none;
  background: var(--bg-side);
  border-right: 1px solid var(--border);
  user-select: none;
}
.sidebar.full { width: 198px; }
.sidebar.compact { width: 56px; align-items: center; position: relative; z-index: 20; }

.user-area { display: flex; align-items: center; justify-content: center; padding: 20px 14px 16px; }
.avatar {
  width: 64px; height: 64px; border-radius: 50%; flex: none; overflow: hidden;
  border: 2px solid #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
  transition: box-shadow 0.15s;
}
.avatar:hover { box-shadow: 0 3px 14px rgba(0, 0, 0, 0.18); }
.avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar.small { width: 38px; height: 38px; margin-top: 16px; border-width: 1px; }

.new-btn {
  display: flex; align-items: center; justify-content: center; gap: 5px;
  height: 32px; margin: 4px 14px 14px; border-radius: 6px;
  background: var(--primary); color: #fff; font-size: 13px; font-weight: 500;
  box-shadow: 0 2px 6px rgba(52, 120, 246, 0.22);
}
.new-btn:hover { background: var(--primary-hover); }
.plus-square {
  width: 32px; height: 32px; margin: 12px 0 10px; border-radius: 7px;
  background: var(--primary); color: #fff;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 6px rgba(52, 120, 246, 0.22);
}
.plus-square:hover { background: var(--primary-hover); }

.nav-scroll { flex: 1; overflow-y: auto; overflow-x: hidden; padding-bottom: 10px; }
.nav-item {
  display: flex; align-items: center; gap: 9px;
  width: calc(100% - 16px); height: 32px; margin: 1px 8px;
  padding: 0 9px; border-radius: 6px;
  color: var(--text-sub); font-size: 12.5px; text-align: left;
}
.nav-item:hover { background: var(--bg-hover); color: var(--text-main); }
.nav-item.active { background: var(--bg-active); color: var(--primary); font-weight: 500; }
.nav-item .y-icon { color: #8f959e; }
.nav-item.active .y-icon { color: var(--primary); }

/* 「我的文件夹」作为目录树根标题：三角与一级目录对齐（同级缩进） */
.nav-item.folder-root { padding-left: 0; gap: 2px; }
.root-arrow {
  width: 18px; height: 22px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-muted); background: none; border: none; cursor: pointer;
  transition: transform 0.15s;
}
.root-arrow:hover { color: var(--text-main); }
.root-arrow.open { transform: rotate(90deg); }
.folder-root-link {
  flex: 1; min-width: 0; height: 100%;
  display: flex; align-items: center; gap: 8px;
  color: inherit; background: none; border: none; cursor: pointer; text-align: left;
}
.folder-root-link span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nav-item.folder-root.root-drop, .popover-title.root-drop {
  outline: 1px dashed var(--primary);
  outline-offset: -2px;
  background: var(--primary-light);
  color: var(--primary);
}

.tag-list { margin: 0 8px 4px 30px; }
.tag-item {
  display: flex; align-items: center; gap: 6px;
  height: 27px; padding: 0 7px; border-radius: 5px;
  color: var(--text-sub); font-size: 12px; cursor: pointer;
}
.tag-item:hover { background: var(--bg-hover); }
.tag-item.active { background: var(--bg-active); color: var(--primary); }
.tag-item .y-icon { color: var(--folder-color); }
.tag-item span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tag-item small { font-size: 10px; color: var(--text-muted); }
.tag-del { display: none; color: var(--text-muted); }
.tag-item:hover .tag-del { display: inline-flex; }
.tag-item:hover small { display: none; }
.tag-add {
  display: flex; align-items: center; gap: 5px;
  height: 26px; padding: 0 7px; font-size: 11.5px; color: var(--text-muted);
}
.tag-add:hover { color: var(--primary); }

.sidebar-footer { border-top: 1px solid var(--border); padding: 8px 12px 10px; }
.layout-switch { display: flex; align-items: center; gap: 2px; justify-content: center; }
.layout-switch button {
  width: 26px; height: 22px; border-radius: 4px;
  display: flex; align-items: center; justify-content: center; color: var(--text-sub);
}
.layout-switch button:hover { background: var(--bg-hover); color: var(--text-main); }
.layout-switch button.active { color: var(--primary); background: var(--primary-light); }
.layout-switch.vertical { flex-direction: column; }
.compact-footer { margin-top: auto; padding: 8px 0 12px; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; border-top: 1px solid var(--border); }
.compact-nav { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; width: 100%; align-items: center; }
.compact-nav button {
  width: 36px; height: 34px; border-radius: 7px;
  display: flex; align-items: center; justify-content: center; color: #8f959e;
}
.compact-nav button:hover { background: var(--bg-hover); color: var(--text-main); }
.compact-nav button.active { background: var(--primary-light); color: var(--primary); }

.side-popover {
  position: absolute;
  left: 52px; top: 130px;
  width: 210px; max-height: 460px;
  background: #fff; border: 1px solid var(--border);
  border-radius: 8px; box-shadow: var(--shadow);
  display: flex; flex-direction: column;
  z-index: 40;
}
.popover-title {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 12px 6px; font-size: 12px; font-weight: 600; color: var(--text-sub);
}
.popover-scroll { overflow-y: auto; padding: 4px 4px 8px; }
</style>
