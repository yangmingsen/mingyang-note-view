<script setup>
import { ref, computed } from 'vue'
import Icon from './Icon.vue'
import FolderTree from './FolderTree.vue'
import { state, setLayout } from '@/utils/app'

const emit = defineEmits([
  'new-note', 'new-folder', 'select-view', 'select-folder', 'select-tag',
  'new-tag', 'delete-tag', 'folder-menu', 'show-menu', 'logout',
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

const userInitial = computed(() => (state.user?.nickname || state.user?.username || '我').slice(0, 1))
const layouts = [
  { key: 'three', icon: 'layout-three', title: '三栏布局' },
  { key: 'two', icon: 'layout-two', title: '两栏布局' },
  { key: 'one', icon: 'layout-one', title: '一栏（内容最大化）' },
]

function onNewClick(ev) {
  emit('show-menu', ev, [
    { label: '新建笔记', icon: 'file-text', action: () => emit('new-note') },
    { label: '新建文件夹', icon: 'folder-plus', action: () => emit('new-folder', null) },
  ])
}

function onAvatarClick(ev) {
  emit('show-menu', ev, [
    { label: state.user?.nickname || '我的账号', icon: 'user', disabled: true },
    { divider: true },
    { label: '退出登录', icon: 'logout', danger: true, action: () => emit('logout') },
  ])
}

function toggleFolderTree() {
  showFolderTree.value = !showFolderTree.value
  if (showFolderTree.value) showTagList.value = false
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

function onCompactNav(key) {
  if (key === 'folders') {
    popover.value = popover.value === 'folders' ? '' : 'folders'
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
      <button class="avatar" title="账号菜单" @click="onAvatarClick">{{ userInitial }}</button>
      <div class="user-meta">
        <span class="nickname">{{ state.user?.nickname || state.user?.username }}</span>
        <span class="vip-badge"><Icon name="crown" :size="11" filled /> 开通会员</span>
      </div>
    </div>

    <button class="new-btn" @click="onNewClick">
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

      <button class="nav-item folder-root" @click="toggleFolderTree">
        <span class="root-arrow" :class="{ open: showFolderTree }">
          <Icon name="chevron-right" :size="12" />
        </span>
        <Icon name="folder" :size="15" /> <span>我的文件夹</span>
      </button>
      <FolderTree
        v-show="showFolderTree"
        :nodes="state.folders"
        :selected-id="state.view === 'folder' ? state.folderId : ''"
        :expanded-ids="state.expandedFolders"
        @select="(f) => emit('select-folder', f)"
        @toggle="onFolderToggle"
        @create-child="(f) => emit('new-folder', f)"
        @menu="(ev, f) => emit('folder-menu', ev, f)"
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
      <div class="footer-links">
        <button><Icon name="monitor" :size="13" /> 官网</button>
        <button><Icon name="download" :size="13" /> 客户端下载</button>
      </div>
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
    <button class="avatar small" title="账号菜单" @click="onAvatarClick">{{ userInitial }}</button>
    <span class="mini-vip" title="开通会员"><Icon name="crown" :size="11" filled /></span>
    <button class="plus-square" title="新建" @click.stop="onNewClick">
      <Icon name="plus" :size="18" />
    </button>

    <div class="compact-nav">
      <button v-for="item in compactNav" :key="item.key" :title="item.label"
              :class="{ active: (item.key === 'folders' && state.view === 'folder') || state.view === item.key || popover === item.key }"
              @click.stop="onCompactNav(item.key)">
        <Icon :name="item.icon" :size="18" />
      </button>
    </div>

    <div class="compact-footer">
      <button title="官网"><Icon name="monitor" :size="16" /></button>
      <button title="客户端下载"><Icon name="download" :size="16" /></button>
      <div class="layout-switch vertical">
        <button v-for="l in layouts" :key="l.key" :title="l.title"
                :class="{ active: state.layout === l.key }" @click="setLayout(l.key)">
          <Icon :name="l.icon" :size="14" />
        </button>
      </div>
    </div>

    <!-- 目录树浮层 -->
    <div v-if="popover === 'folders'" class="side-popover" @click.stop>
      <div class="popover-title">
        <span>我的文件夹</span>
        <button class="icon-btn" @click="emit('new-folder', null)"><Icon name="folder-plus" :size="14" /></button>
      </div>
      <div class="popover-scroll">
        <FolderTree
          :nodes="state.folders"
          :selected-id="state.view === 'folder' ? state.folderId : ''"
          :expanded-ids="state.expandedFolders"
          @select="selectFolder"
          @toggle="onFolderToggle"
          @create-child="(f) => emit('new-folder', f)"
          @menu="(ev, f) => emit('folder-menu', ev, f)"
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

.user-area { display: flex; align-items: center; gap: 10px; padding: 20px 14px 12px; }
.avatar {
  width: 36px; height: 36px; border-radius: 50%; flex: none;
  background: linear-gradient(135deg, #ffb199, #ff7a7a);
  color: #fff; font-size: 15px; font-weight: 600;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 8px rgba(255, 122, 122, 0.28);
}
.avatar.small { width: 32px; height: 32px; margin-top: 16px; font-size: 13px; }
.user-meta { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nickname { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vip-badge {
  display: inline-flex; align-items: center; gap: 3px;
  font-size: 10px; color: #b07d2b; background: #fdf1d8;
  padding: 1px 5px; border-radius: 3px; width: fit-content;
}
.mini-vip { color: #d59b3c; margin-top: 2px; }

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
.nav-item.folder-root { padding-left: 0; gap: 4px; }
.root-arrow {
  width: 14px; height: 18px; flex: none;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--text-muted);
  transition: transform 0.15s;
}
.root-arrow.open { transform: rotate(90deg); }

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
.footer-links { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.footer-links button { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--text-muted); }
.footer-links button:hover { color: var(--primary); }
.layout-switch { display: flex; align-items: center; gap: 2px; justify-content: center; }
.layout-switch button {
  width: 26px; height: 22px; border-radius: 4px;
  display: flex; align-items: center; justify-content: center; color: #9aa0a8;
}
.layout-switch button:hover { background: var(--bg-hover); color: var(--text-main); }
.layout-switch button.active { color: var(--primary); background: var(--primary-light); }
.layout-switch.vertical { flex-direction: column; }
.compact-footer { margin-top: auto; padding: 8px 0 12px; display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; border-top: 1px solid var(--border); }
.compact-footer > button { width: 30px; height: 28px; display: flex; align-items: center; justify-content: center; color: var(--text-muted); border-radius: 5px; }
.compact-footer > button:hover { background: var(--bg-hover); color: var(--text-main); }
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
