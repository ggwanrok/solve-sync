import { API_BASE } from './config.js';

const $ = (selector) => document.querySelector(selector);
const statusDot = $('#statusDot');
const connectionStatus = $('#connectionStatus');
const detail = $('#detail');
const queueStatus = $('#queueStatus');
const lastError = $('#lastError');
const connectAccount = $('#connectAccount');
const syncNow = $('#syncNow');
const disconnectAccount = $('#disconnectAccount');
const rejected = $('#rejected');
const rejectedList = $('#rejectedList');
const clearRejected = $('#clearRejected');

function formatDate(value) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function showError(message) {
  lastError.hidden = !message;
  lastError.textContent = message || '';
}

function render(status) {
  const needsReconnect = status.connected && status.authRequired;
  statusDot.dataset.state = needsReconnect ? 'warning' : status.connected ? 'connected' : '';
  connectionStatus.textContent = needsReconnect ? '다시 연결이 필요해요' : status.connected ? '연결됨' : '연결되지 않음';
  detail.textContent = status.connected
    ? [status.connection?.deviceName, status.lastSuccessAt && `마지막 동기화 ${formatDate(status.lastSuccessAt)}`].filter(Boolean).join(' · ')
    : '프로그래머스와 백준에서 맞은 문제를 자동으로 기록해요.';

  const queue = [status.pendingCount && `동기화 대기 ${status.pendingCount}건`, status.rejectedCount && `확인 필요 ${status.rejectedCount}건`].filter(Boolean);
  queueStatus.hidden = !queue.length;
  queueStatus.textContent = queue.join(' · ');
  showError(status.lastError ? `최근 오류: ${status.lastError.message}` : '');

  // "확인 필요"인 풀이를 제목과 이유로 보여 주고, 확인했으면 지울 수 있게 한다.
  const rejectedItems = status.rejected || [];
  rejected.hidden = !rejectedItems.length;
  rejectedList.replaceChildren(...rejectedItems.map((item) => {
    const row = document.createElement('li');
    row.textContent = item.message ? `${item.title} · ${item.message}` : item.title;
    return row;
  }));

  connectAccount.hidden = status.connected && !status.authRequired;
  connectAccount.textContent = needsReconnect ? '계정 다시 연결' : '계정 연결';
  syncNow.hidden = !status.connected || !status.pendingCount;
  disconnectAccount.hidden = !status.connected;
}

async function run(button, busyText, message) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    const status = await chrome.runtime.sendMessage(message);
    if (status.error) throw new Error(status.error);
    render(status);
  } catch (error) {
    showError(error.message);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

// 연결은 백그라운드에서 끝까지 진행되므로 로그인 창이 열리며 팝업이 닫혀도 괜찮습니다.
connectAccount.addEventListener('click', () => run(connectAccount, '연결 화면 여는 중', { type: 'CONNECT_ACCOUNT' }));

syncNow.addEventListener('click', () => run(syncNow, '동기화 중', { type: 'FLUSH_PENDING_EVENTS' }));

disconnectAccount.addEventListener('click', () => {
  if (!confirm('이 기기의 연결을 해제할까요? 보관 중인 풀이 기록은 삭제되지 않아요.')) return;
  void run(disconnectAccount, '해제 중', { type: 'DISCONNECT_ACCOUNT' });
});

clearRejected.addEventListener('click', () => run(clearRejected, '지우는 중', { type: 'CLEAR_REJECTED' }));

$('#openHomepage').addEventListener('click', () => chrome.tabs.create({ url: API_BASE }));

void chrome.action.setBadgeText({ text: '' });
// 저장된 상태를 먼저 그리고, 서버에 연결이 아직 유효한지 확인한 결과로 다시 그린다.
chrome.runtime.sendMessage({ type: 'GET_SYNC_STATUS' })
  .then((status) => {
    if (status.error) throw new Error(status.error);
    render(status);
    return chrome.runtime.sendMessage({ type: 'REFRESH_SYNC_STATUS' });
  })
  .then((status) => {
    if (status && !status.error) render(status);
  })
  .catch((error) => {
    connectionStatus.textContent = '상태를 확인하지 못했어요';
    showError(error.message);
  });
