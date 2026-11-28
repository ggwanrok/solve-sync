const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const contentScript = readFileSync(new URL('../extension/content-boj.js', `file://${__filename}`), 'utf8');

function row({ id, user, problemId = '1000', result, submittedAt }) {
  const resultNode = { classList: new Set([result]) };
  resultNode.classList.contains = resultNode.classList.has;
  return {
    id: `solution-${id}`,
    cells: [{}, { textContent: user }, {}, {}, {}, {}, {}, { textContent: 'C++17 / 수정' }],
    setResult(next) { resultNode.classList = new Set([next]); resultNode.classList.contains = resultNode.classList.has; },
    querySelector(selector) {
      if (selector === 'a.problem_title') return { getAttribute: () => `/problem/${problemId}`, dataset: { originalTitle: 'A+B' } };
      if (selector === '.result-text') return resultNode;
      if (selector === '[data-timestamp]') return { dataset: { timestamp: String(Math.floor(submittedAt / 1000)) } };
      return null;
    },
  };
}

function load(rows) {
  const sent = [];
  let onMutation = () => {};
  const context = vm.createContext({
    chrome: { runtime: { sendMessage: async (message) => { sent.push(message); return { ok: true }; } } },
    console,
    Date,
    document: {
      querySelector: (selector) => {
        if (selector === 'a.username') return { textContent: ' me ' };
        if (selector === '#status-table') return {};
        return null;
      },
      querySelectorAll: () => rows,
    },
    MutationObserver: class { constructor(callback) { onMutation = callback; } observe() {} },
  });
  vm.runInContext(contentScript, context);
  return { sent, mutate: () => onMutation() };
}

test('처음 연 채점 현황에서는 최근에 맞은 본인 제출만 보낸다', () => {
  const now = Date.now();
  const { sent } = load([
    row({ id: 1, user: 'me', result: 'result-ac', submittedAt: now - 30_000 }),
    row({ id: 2, user: 'me', problemId: '2000', result: 'result-ac', submittedAt: now - 3_600_000 }),
    row({ id: 3, user: 'other', problemId: '3000', result: 'result-ac', submittedAt: now }),
    row({ id: 4, user: 'me', problemId: '4000', result: 'result-wa', submittedAt: now }),
  ]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'BOJ_ACCEPTED');
  assert.equal(sent[0].event.problemId, '1000');
  assert.equal(sent[0].event.title, 'A+B');
  assert.equal(sent[0].event.language, 'C++17');
});

test('채점 중이던 본인 제출이 맞으면 한 번만 보낸다', () => {
  const judging = row({ id: 5, user: 'me', result: 'result-judging', submittedAt: Date.now() - 3_600_000 });
  const { sent, mutate } = load([judging]);
  assert.equal(sent.length, 0);
  judging.setResult('result-ac');
  mutate();
  mutate();
  assert.equal(sent.length, 1);
});
