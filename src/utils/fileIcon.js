import {
  FileTextOutlined, FileMarkdownOutlined, FilePdfOutlined, FileWordOutlined,
  FileExcelOutlined, FilePptOutlined, FileImageOutlined, FileZipOutlined,
  FileOutlined, CodeOutlined, ApartmentOutlined, EditOutlined, TableOutlined,
} from '@ant-design/icons-vue'

// 按扩展名归类，用于列表图标和文件笔记卡片图标
export function fileCategory(name = '') {
  const ext = String(name).toLowerCase().split('.').pop()
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'pdf') return 'pdf'
  if (['doc', 'docx'].includes(ext)) return 'word'
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'excel'
  if (['ppt', 'pptx'].includes(ext)) return 'ppt'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'image'
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip'
  if (['txt', 'rtf'].includes(ext)) return 'text'
  if (['js', 'ts', 'jsx', 'tsx', 'java', 'py', 'json', 'xml', 'html', 'css', 'sql', 'sh', 'yaml', 'yml'].includes(ext)) return 'code'
  return 'other'
}

const categoryIcons = {
  markdown: FileMarkdownOutlined,
  pdf: FilePdfOutlined,
  word: FileWordOutlined,
  excel: FileExcelOutlined,
  ppt: FilePptOutlined,
  image: FileImageOutlined,
  zip: FileZipOutlined,
  text: FileTextOutlined,
  code: CodeOutlined,
  other: FileOutlined,
}

export function fileIconFor(category) {
  return categoryIcons[category] || FileOutlined
}

export function noteIcon(note) {
  const type = note?.noteType || 'rich_text'
  if (type === 'markdown') return FileMarkdownOutlined
  if (type === 'mindmap') return ApartmentOutlined
  if (type === 'whiteboard') return EditOutlined
  if (type === 'sheet') return TableOutlined
  if (type === 'file') return fileIconFor(fileCategory(note.fileName || note.title))
  return FileTextOutlined
}

export function noteIconClass(note) {
  if (note?.noteType === 'file') return `file-icon-${fileCategory(note.fileName || note.title)}`
  if (note?.noteType === 'markdown') return 'file-icon-markdown'
  if (note?.noteType === 'mindmap') return 'file-icon-mindmap'
  if (note?.noteType === 'whiteboard') return 'file-icon-whiteboard'
  if (note?.noteType === 'sheet') return 'file-icon-sheet'
  return ''
}
