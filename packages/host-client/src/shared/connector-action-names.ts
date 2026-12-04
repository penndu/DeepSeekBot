const ZH: Readonly<Record<string, string>> = {
  'create document': '创建文档',
  'create document markdown': '用 Markdown 创建文档',
  'update existing document': '修改文档',
  'update document markdown': '用 Markdown 修改文档',
  'insert text action': '插入文字',
  'replace all text': '替换全部文字',
  'delete content range': '删除一段内容',
  'create google sheet1': '创建表格',
  'create spreadsheet': '创建表格',
  'batch update': '批量更新',
  'values update': '更新单元格',
  'update values batch': '批量更新单元格',
  'spreadsheets values append': '追加行',
  'clear values': '清除单元格',
  'add sheet': '添加工作表',
  'upload file': '上传文件',
  'create file': '新建文件',
  'create folder': '新建文件夹',
  'send message': '发送消息',
  'create issue': '创建议题',
  'create page': '创建页面',
};

export function connectorActionName(name: string, locale: string | undefined): string {
  if (locale?.toLowerCase().startsWith('zh') !== true) return name;
  const key = name.toLowerCase();
  return Object.hasOwn(ZH, key) ? ZH[key]! : name;
}
