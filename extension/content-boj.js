// 백준 채점 현황에서 로그인한 본인 제출이 "맞았습니다!!"가 되는 순간을 감지합니다.
// 사용자가 연 페이지의 DOM만 읽고 acmicpc.net에는 어떤 요청도 보내지 않습니다(백준 이용 규칙: 스크래핑 금지).
const RECENT_ACCEPTED_MS = 3 * 60_000;
const PENDING_RESULTS = ['result-wait', 'result-rejudge-wait', 'result-compile', 'result-judging'];
const settled = new Set();

function loggedInUser() {
  return document.querySelector('a.username')?.textContent.trim() || null;
}

function submission(row) {
  const problemLink = row.querySelector('a.problem_title');
  const problemId = problemLink?.getAttribute('href')?.match(/^\/problem\/(\d+)$/)?.[1];
  const language = row.cells[7]?.textContent.split('/')[0].trim() || null;
  return {
    id: row.id,
    user: row.cells[1]?.textContent.trim(),
    result: row.querySelector('.result-text'),
    submittedAt: Number(row.querySelector('[data-timestamp]')?.dataset.timestamp) * 1000,
    event: problemId ? { problemId, title: problemLink.dataset.originalTitle || '', language, acceptedAt: new Date().toISOString() } : null,
  };
}

// 프로그래머스와 같은 문제 메모 창을 연다. 오프라인으로 보관만 된 경우에는 열지 않는다.
async function openProblemMemoWindow(event, response) {
  if (response.queued || !response.memoPrompt?.enabled) return;
  const shown = response.memoPrompt.problem || {};
  const result = await chrome.runtime.sendMessage({
    type: 'OPEN_PROBLEM_MEMO_WINDOW',
    prompt: {
      problem: { ...event, platform: 'boj', problemType: 'algorithm', title: shown.title || event.title, tierLabel: shown.tierLabel || null },
      memo: response.memoPrompt.memo,
    },
  });
  if (!result?.ok) console.info('[SolveSync] 문제 메모 창을 열지 못했습니다:', result?.error);
}

async function send(event) {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'BOJ_ACCEPTED', event });
    if (!response?.ok) return console.info('[SolveSync] 백준 풀이 기록을 보관하지 못했습니다:', response?.error);
    await openProblemMemoWindow(event, response);
  } catch (error) {
    console.info('[SolveSync] 확장 프로그램 연결에 실패했습니다:', error?.message);
  }
}

// 처음 열었을 때 이미 맞은 제출은 최근 것만 보냅니다. 이후에는 채점 중이던 제출이 맞으면 보냅니다.
function scan(initial = false) {
  const me = loggedInUser();
  if (!me) return;
  for (const row of document.querySelectorAll('#status-table tbody tr[id^="solution-"]')) {
    if (settled.has(row.id)) continue;
    const item = submission(row);
    if (item.user !== me || !item.event) { settled.add(row.id); continue; }
    if (!item.result || PENDING_RESULTS.some((name) => item.result.classList.contains(name))) continue;
    settled.add(row.id);
    if (!item.result.classList.contains('result-ac')) continue;
    if (initial && !(Date.now() - item.submittedAt < RECENT_ACCEPTED_MS)) continue;
    void send(item.event);
  }
}

scan(true);
const statusTable = document.querySelector('#status-table');
if (statusTable) new MutationObserver(() => scan()).observe(statusTable, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
