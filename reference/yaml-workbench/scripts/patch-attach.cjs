const fs = require('fs');
const lines = fs.readFileSync('src/client.jsx', 'utf8').split('\n');

function insertAfter(needle, text) {
  const i = lines.findIndex(l => l.includes(needle));
  if (i < 0) throw new Error('not found: ' + needle);
  lines.splice(i + 1, 0, text);
}

insertAfter("    modelSwitched: '默认模型已切换',",
  [
    "    attachmentsLabel: '附件（图片 / 文件）',",
    "    addAttachment: '添加附件',",
    "    attachHint: '点击添加，或把图片/文件拖到这里、直接粘贴截图；图片会随任务一起发送给模型。',",
    "    removeAttachment: '移除',",
    "    uploadFailed: '上传失败',",
    "    preparing: '正在创建对话…',",
    "    uploadingFiles: '正在上传附件…',",
    "    dispatching: '正在提交任务…',",
  ].join('\n'));

insertAfter("    modelSwitched: 'Default model switched',",
  [
    "    attachmentsLabel: 'Attachments (images / files)',",
    "    addAttachment: 'Add attachment',",
    "    attachHint: 'Click to add, drag files here, or paste a screenshot. Images are sent to the model with the task.',",
    "    removeAttachment: 'Remove',",
    "    uploadFailed: 'Upload failed',",
    "    preparing: 'Creating conversation…',",
    "    uploadingFiles: 'Uploading attachments…',",
    "    dispatching: 'Submitting task…',",
  ].join('\n'));

fs.writeFileSync('src/client.jsx', lines.join('\n'));
console.log('attachment strings:', lines.filter(l => l.includes('attachmentsLabel:')).length);
