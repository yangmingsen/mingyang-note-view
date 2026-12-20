// 表格笔记数据与 Univer 工作簿快照对齐。
// 笔记正文 content 保存的是本文件序列化后的 IWorkbookData JSON 字符串。
// 采用 Univer 的 workbook.save() 全量快照，保证公式/样式/多 sheet/合并单元格可完整回显。

const DEFAULT_SHEET_NAME = 'Sheet1'
const DEFAULT_ROW_COUNT = 100
const DEFAULT_COLUMN_COUNT = 20

// 构造一个空白工作簿快照（Univer IWorkbookData 的最小可用结构）。
export function createDefaultWorkbookData() {
  return {
    id: 'mingyang-sheet',
    name: '无标题表格',
    appVersion: '1.6.3',
    locale: 'zhCN',
    sheetOrder: ['sheet-001'],
    styles: {},
    sheets: {
      'sheet-001': {
        id: 'sheet-001',
        name: DEFAULT_SHEET_NAME,
        tabColor: '#4b7bd5',
        rowCount: DEFAULT_ROW_COUNT,
        columnCount: DEFAULT_COLUMN_COUNT,
        defaultRowHeight: 24,
        defaultColumnWidth: 88,
        cellData: {},
        mergeData: [],
        rowData: {},
        columnData: {},
        showGridLine: true,
        frozen: {},
      },
    },
    activeSheet: 'sheet-001',
  }
}

export function createDefaultSheetContent() {
  return JSON.stringify(createDefaultWorkbookData())
}

// 解析正文：容错处理空内容/损坏数据，缺失字段用默认值补齐。
export function parseSheetContent(content) {
  const fallback = createDefaultWorkbookData()
  if (!content || typeof content !== 'string') return fallback
  try {
    const parsed = JSON.parse(content)
    if (!parsed || typeof parsed !== 'object' || !parsed.sheets) return fallback
    const data = { ...fallback, ...parsed }
    // 确保 sheetOrder 与 sheets 一致
    if (!Array.isArray(data.sheetOrder) || data.sheetOrder.length === 0) {
      data.sheetOrder = Object.keys(data.sheets)
    }
    // 确保 activeSheet 有效
    if (!data.activeSheet || !data.sheets[data.activeSheet]) {
      data.activeSheet = data.sheetOrder[0]
    }
    return data
  } catch (_) {
    return fallback
  }
}

// 序列化工作簿快照：固定 appVersion/locale，避免脏数据。
export function serializeWorkbookData(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.sheets) {
    return createDefaultSheetContent()
  }
  return JSON.stringify({
    ...snapshot,
    appVersion: snapshot.appVersion || '1.6.3',
    locale: snapshot.locale || 'zhCN',
  })
}

// 从工作簿快照抽取摘要文本（取前几个非空单元格的值），避免列表展示整段 JSON。
export function extractSheetSummary(snapshot) {
  const sheets = snapshot?.sheets
  if (!sheets) return ''
  const order = Array.isArray(snapshot.sheetOrder) && snapshot.sheetOrder.length
    ? snapshot.sheetOrder
    : Object.keys(sheets)
  const texts = []
  for (const sheetId of order) {
    const cellData = sheets[sheetId]?.cellData
    if (!cellData) continue
    for (const row of Object.values(cellData)) {
      if (!row) continue
      for (const cell of Object.values(row)) {
        const v = cell?.v
        if (v !== null && v !== undefined && v !== '') {
          texts.push(String(v))
          if (texts.length >= 6) return texts.join(' · ')
        }
      }
    }
  }
  return texts.join(' · ')
}
