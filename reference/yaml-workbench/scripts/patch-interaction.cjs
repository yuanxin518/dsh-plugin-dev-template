const fs = require('fs');
const lines = fs.readFileSync('src/client.jsx', 'utf8').split('\n');

function insertAfter(needle, text) {
  const i = lines.findIndex(l => l.includes(needle));
  if (i < 0) throw new Error('not found: ' + needle);
  lines.splice(i + 1, 0, text);
}

insertAfter("    dispatching: '正在提交任务…',",
  [
    "    approvalNeeded: '需要你确认操作',",
    "    approve: '批准',",
    "    reject: '拒绝',",
    "    answerPlaceholder: '输入你的回答（或选择上方选项）',",
    "    submitAnswer: '提交答复',",
  ].join('\n'));

insertAfter("    dispatching: 'Submitting task…',",
  [
    "    approvalNeeded: 'Approval required for',",
    "    approve: 'Approve',",
    "    reject: 'Reject',",
    "    answerPlaceholder: 'Type your answer, or pick an option above',",
    "    submitAnswer: 'Submit answer',",
  ].join('\n'));

fs.writeFileSync('src/client.jsx', lines.join('\n'));
console.log('interaction strings:', lines.filter(l => l.includes('approvalNeeded:')).length);
