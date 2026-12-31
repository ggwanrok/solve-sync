import { API_BASE } from './config.js';

const QUEUE_KEY = 'pending-events';
const SYNC_STATE_KEY = 'sync-state';
const INSTALLATION_KEY = 'installation-id';
const CONNECTION_KEY = 'connection';
const MEMO_PROMPT_PREFIX = 'problem-memo-prompt:';
const MEMO_WINDOW_PREFIX = 'problem-memo-window:';
const RETRY_ALARM = 'retry-pending-events';
const RETRY_INTERVAL_MINUTES = 1;
const REQUEST_TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [60_000, 120_000, 300_000, 600_000, 1_800_000, 3_600_000];

let queueLock = Promise.resolve();
let flushChain = Promise.resolve();
let connectionPromise = null;

class SyncRequestError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'SyncRequestError';
    this.status = status;
  }
}

function withQueueLock(operation) {
  const result = queueLock.then(operation, operation);
  queueLock = result.catch(() => {});
  return result;
}

// 이전 버전이 큐에 남긴 이벤트에는 platform이 없으며 모두 프로그래머스입니다.
function eventPlatform(event) {
  return event.platform === 'boj' ? 'boj' : 'programmers';
}

function eventId(event) {
  return `${eventPlatform(event)}:${String(event.problemId)}`;
}

function normalizeQueueItem(value) {
  const event = value?.event || value;
  if (!event?.problemId) return null;

  return {
    id: value?.id || eventId(event),
    event,
    queuedAt: value?.queuedAt || new Date().toISOString(),
    attempts: Number.isInteger(value?.attempts) ? value.attempts : 0,
    nextAttemptAt: Number.isFinite(value?.nextAttemptAt) ? value.nextAttemptAt : 0,
    status: ['pending', 'auth-required', 'rejected'].includes(value?.status) ? value.status : 'pending',
    lastError: value?.lastError || null,
  };
}

function normalizeQueue(values) {
  if (!Array.isArray(values)) return [];
  return values.map(normalizeQueueItem).filter(Boolean);
}

async function readQueue() {
  return withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [QUEUE_KEY]: [] });
    return normalizeQueue(data[QUEUE_KEY]);
  });
}

async function enqueue(event) {
  return withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [QUEUE_KEY]: [] });
    const queue = normalizeQueue(data[QUEUE_KEY]);
    const id = eventId(event);
    const existingIndex = queue.findIndex((item) => item.id === id);
    const existing = existingIndex === -1 ? null : queue[existingIndex];
    // 보내기 전에 같은 문제를 다시 맞혀도 처음 맞힌 시각을 남긴다. 시작 시각이 정답 시각보다 늦으면 서버가 거절하므로 함께 둔다
    const { startedAt, acceptedAt, durationSeconds } = existing && existing.status !== 'rejected' ? existing.event : event;
    const item = {
      id,
      event: { ...event, startedAt, acceptedAt, durationSeconds },
      queuedAt: existing?.queuedAt || new Date().toISOString(),
      attempts: 0,
      nextAttemptAt: 0,
      status: 'pending',
      lastError: null,
    };

    if (existingIndex === -1) queue.push(item);
    else queue[existingIndex] = item;

    await chrome.storage.local.set({ [QUEUE_KEY]: queue });
    return item;
  });
}

async function updateQueueItem(id, update) {
  return withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [QUEUE_KEY]: [] });
    const queue = normalizeQueue(data[QUEUE_KEY]);
    const index = queue.findIndex((item) => item.id === id);
    if (index === -1) return null;

    queue[index] = { ...queue[index], ...update };
    await chrome.storage.local.set({ [QUEUE_KEY]: queue });
    return queue[index];
  });
}

async function removeQueueItem(id) {
  return withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [QUEUE_KEY]: [] });
    const queue = normalizeQueue(data[QUEUE_KEY]);
    const nextQueue = queue.filter((item) => item.id !== id);
    if (nextQueue.length !== queue.length) {
      await chrome.storage.local.set({ [QUEUE_KEY]: nextQueue });
    }
  });
}

async function updateSyncState(update) {
  return withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [SYNC_STATE_KEY]: {} });
    const state = { ...data[SYNC_STATE_KEY], ...update };
    await chrome.storage.local.set({ [SYNC_STATE_KEY]: state });
    return state;
  });
}

async function settings() {
  return chrome.storage.local.get({ token: '' });
}

function randomBase64Url(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  let binary = '';
  new Uint8Array(digest).forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getInstallationId() {
  const data = await chrome.storage.local.get({ [INSTALLATION_KEY]: '' });
  if (data[INSTALLATION_KEY]) return data[INSTALLATION_KEY];
  const installationId = crypto.randomUUID();
  await chrome.storage.local.set({ [INSTALLATION_KEY]: installationId });
  return installationId;
}

function getDeviceName() {
  const userAgent = navigator.userAgent;
  const platform = /Windows/i.test(userAgent)
    ? 'Windows PC'
    : /Macintosh|Mac OS X/i.test(userAgent)
      ? 'Mac'
      : /CrOS/i.test(userAgent)
        ? 'Chromebook'
        : /Linux/i.test(userAgent)
          ? 'Linux PC'
          : 'Chrome 기기';
  return `${platform} · Chrome`;
}

async function performConnectAccount() {
  const installationId = await getInstallationId();
  const deviceName = getDeviceName();
  const redirectUri = chrome.identity.getRedirectURL('solvesync');
  const state = randomBase64Url(32);
  const codeVerifier = randomBase64Url(64);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const connectUrl = new URL(`${API_BASE.replace(/\/$/, '')}/extension/connect`);
  connectUrl.searchParams.set('installationId', installationId);
  connectUrl.searchParams.set('deviceName', deviceName);
  connectUrl.searchParams.set('redirectUri', redirectUri);
  connectUrl.searchParams.set('state', state);
  connectUrl.searchParams.set('codeChallenge', codeChallenge);

  const finalUrl = await chrome.identity.launchWebAuthFlow({ url: connectUrl.toString(), interactive: true });
  if (!finalUrl) throw new Error('연결 승인이 끝나지 않았어요.');

  const callback = new URL(finalUrl);
  if (callback.origin !== new URL(redirectUri).origin || callback.searchParams.get('state') !== state) {
    throw new Error('연결 응답을 확인하지 못했어요. 다시 시도해 주세요.');
  }
  if (callback.searchParams.get('error') === 'access_denied') throw new Error('기기 연결을 취소했어요.');
  const code = callback.searchParams.get('code');
  if (!code) throw new Error('연결 코드가 전달되지 않았어요.');

  const response = await fetch(`${API_BASE.replace(/\/$/, '')}/api/extension/connect/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, codeVerifier, installationId }),
  });
  const result = await parseResponse(response);
  if (!response.ok || !result.token) throw new Error(result.error || '기기 연결을 끝내지 못했어요.');

  const connection = {
    installationId: result.installationId || installationId,
    deviceName: result.deviceName || deviceName,
    connectedAt: result.connectedAt || new Date().toISOString(),
  };
  await chrome.storage.local.set({ token: result.token, [CONNECTION_KEY]: connection });
  await updateSyncState({ authRequired: false, lastError: null });
  const syncStatus = await flush({ force: true });
  return { ok: true, ...syncStatus, connection };
}

// 로그인 창이 열리면 팝업은 닫히므로, 결과는 저장해 두고 실패하면 아이콘 배지로 알립니다.
function connectAccount() {
  if (!connectionPromise) {
    connectionPromise = performConnectAccount()
      .then(async (result) => {
        await chrome.action.setBadgeText({ text: '' });
        return result;
      })
      .catch(async (error) => {
        // 연결 창을 닫거나 거부한 것은 사용자가 고른 일이라 오류 배지와 최근 오류를 남기지 않는다.
        const message = error instanceof Error ? error.message : String(error);
        if (message === '기기 연결을 취소했어요.' || /did not approve|cancel|closed/i.test(message)) {
          throw new Error('연결을 취소했어요.');
        }
        await updateSyncState({ lastError: { message: `계정 연결 실패: ${message}`, at: new Date().toISOString() } });
        await chrome.action.setBadgeBackgroundColor({ color: '#d92d20' });
        await chrome.action.setBadgeText({ text: '!' });
        throw error;
      })
      .finally(() => { connectionPromise = null; });
  }
  return connectionPromise;
}

async function disconnectAccount() {
  const data = await chrome.storage.local.get({ token: '' });
  if (data.token) {
    const response = await fetch(`${API_BASE.replace(/\/$/, '')}/api/extension/connect/current`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${data.token}` },
    });
    const result = await parseResponse(response);
    if (!response.ok && response.status !== 401) throw new Error(result.error || '기기 연결을 해제하지 못했어요.');
  }

  await chrome.storage.local.remove(['token', CONNECTION_KEY]);
  await updateSyncState({ authRequired: false, lastError: null });
  return { ok: true, ...await getSyncStatus() };
}

async function getExternalConnectionStatus() {
  const data = await chrome.storage.local.get({ token: '', [CONNECTION_KEY]: null });
  if (!data.token) {
    return { installed: true, connected: false, authRequired: false, connection: data[CONNECTION_KEY] || null };
  }

  try {
    const response = await fetch(`${API_BASE.replace(/\/$/, '')}/api/extension/connect/current`, {
      headers: { authorization: `Bearer ${data.token}` },
    });
    const result = await parseResponse(response);
    if (response.status === 401) {
      await updateSyncState({ authRequired: true });
      return { installed: true, connected: false, authRequired: true, connection: data[CONNECTION_KEY] || null };
    }
    if (!response.ok) {
      return { installed: true, connected: false, unavailable: true, error: result.error || '연동 상태를 확인하지 못했어요.' };
    }

    await updateSyncState({ authRequired: false });
    return {
      installed: true,
      connected: true,
      authRequired: false,
      accountId: result.accountId,
      connection: result.connection || data[CONNECTION_KEY] || null,
    };
  } catch (error) {
    return {
      installed: true,
      connected: false,
      unavailable: true,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function parseResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function sendEvent(token, event) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE.replace(/\/$/, '')}/api/events/${eventPlatform(event)}/accepted`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(event),
      signal: controller.signal,
    });
    const result = await parseResponse(response);
    if (!response.ok) throw new SyncRequestError(result.error || '풀이 기록을 보내지 못했어요.', response.status);
    return result;
  } catch (error) {
    if (error?.name === 'AbortError') throw new SyncRequestError('서버가 제때 응답하지 않았어요.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function saveProblemMemo(input) {
  const { token } = await settings();
  if (!token) return { ok: false, authRequired: true, error: '기기 연결이 필요해요.' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE.replace(/\/$/, '')}/api/problem-memos/${input.platform === 'boj' ? 'boj' : 'programmers'}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    const result = await parseResponse(response);
    if (!response.ok) {
      return {
        ok: false,
        authRequired: response.status === 401,
        error: result.error || '문제 메모를 저장하지 못했어요.',
      };
    }
    return { ok: true, updatedAt: result.updatedAt };
  } catch (error) {
    return {
      ok: false,
      error: error?.name === 'AbortError'
        ? '서버가 제때 응답하지 않았어요.'
        : error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function openProblemMemoWindow(input) {
  if (!input?.problem?.problemId) return { ok: false, error: '문제 정보를 확인하지 못했어요.' };

  const promptId = crypto.randomUUID();
  const promptKey = `${MEMO_PROMPT_PREFIX}${promptId}`;
  await chrome.storage.session.set({
    [promptKey]: {
      problem: input.problem,
      memo: input.memo || null,
      createdAt: new Date().toISOString(),
    },
  });

  try {
    const popup = await chrome.windows.create({
      url: chrome.runtime.getURL(`problem-memo.html?prompt=${encodeURIComponent(promptId)}`),
      type: 'popup',
      width: 760,
      height: 880,
      focused: true,
    });
    if (popup?.id == null) throw new Error('문제 메모 창을 열지 못했어요.');
    await chrome.storage.session.set({ [`${MEMO_WINDOW_PREFIX}${popup.id}`]: promptKey });
    return { ok: true, windowId: popup.id };
  } catch (error) {
    await chrome.storage.session.remove(promptKey);
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function retryDelay(attempts) {
  return RETRY_DELAYS_MS[Math.min(Math.max(attempts - 1, 0), RETRY_DELAYS_MS.length - 1)];
}

async function markFailure(item, error) {
  const attempts = item.attempts + 1;
  const statusCode = Number(error?.status || 0);
  const authRequired = statusCode === 401 || statusCode === 403;
  const rejected = statusCode >= 400 && statusCode < 500 && !authRequired && statusCode !== 408 && statusCode !== 429;
  const message = error instanceof Error ? error.message : String(error);
  const status = authRequired ? 'auth-required' : rejected ? 'rejected' : 'pending';
  const nextAttemptAt = authRequired
    ? Date.now() + 30 * 60_000
    : rejected
      ? 0
      : Date.now() + retryDelay(attempts);

  await updateQueueItem(item.id, {
    attempts,
    status,
    nextAttemptAt,
    lastError: { message, statusCode, at: new Date().toISOString() },
  });
  await updateSyncState({
    lastAttemptAt: new Date().toISOString(),
    lastError: { message, statusCode, at: new Date().toISOString() },
    authRequired,
  });
  // 연결이 없거나 끊겨서 보관만 하는 중이면 아이콘에 "!"를 띄워 팝업을 열어 보게 한다. 팝업을 열면 지운다.
  if (authRequired) {
    await chrome.action.setBadgeBackgroundColor({ color: '#d92d20' });
    await chrome.action.setBadgeText({ text: '!' });
  }

  return { authRequired, rejected };
}

async function performFlush({ force = false, onlyId = null } = {}) {
  const queue = await readQueue();
  const now = Date.now();
  const eligible = queue.filter((item) => {
    if (onlyId && item.id !== onlyId) return false;
    if (item.status === 'rejected') return false;
    return force || item.nextAttemptAt <= now;
  });
  if (!eligible.length) return { outcomes: {}, ...await getSyncStatus() };

  const { token } = await settings();
  const outcomes = {};
  if (!token) {
    for (const item of eligible) {
      const error = new SyncRequestError('기기 연결이 필요해요.', 401);
      await markFailure(item, error);
      outcomes[item.id] = { ok: false, queued: true, authRequired: true, error: error.message };
    }
    return { outcomes, ...await getSyncStatus() };
  }

  for (let index = 0; index < eligible.length; index += 1) {
    const item = eligible[index];
    try {
      await updateSyncState({ lastAttemptAt: new Date().toISOString() });
      const result = await sendEvent(token, item.event);
      // The server is idempotent. A duplicate response is also a completed delivery.
      await removeQueueItem(item.id);
      await updateSyncState({
        lastSuccessAt: new Date().toISOString(),
        lastError: null,
        authRequired: false,
      });
      outcomes[item.id] = {
        ok: true,
        queued: false,
        duplicate: Boolean(result.duplicate),
        memoPrompt: result.memoPrompt || { enabled: false, memo: null },
      };
    } catch (error) {
      const failure = await markFailure(item, error);
      outcomes[item.id] = {
        ok: false,
        queued: true,
        authRequired: failure.authRequired,
        rejected: failure.rejected,
        error: error instanceof Error ? error.message : String(error),
      };

      // Network/server/auth failures will affect the remaining items too. Retry them later.
      if (failure.authRequired) {
        for (const remaining of eligible.slice(index + 1)) {
          await markFailure(remaining, error);
          outcomes[remaining.id] = {
            ok: false,
            queued: true,
            authRequired: true,
            rejected: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }
      if (!failure.rejected) break;
    }
  }

  return { outcomes, ...await getSyncStatus() };
}

function flush(options) {
  const result = flushChain.then(() => performFlush(options));
  flushChain = result.catch(() => {});
  return result;
}

async function record(event) {
  let item;
  try {
    // Persist first. From this point, a worker/browser shutdown can only cause a duplicate retry.
    item = await enqueue(event);
  } catch (error) {
    return { ok: false, queued: false, error: `풀이 기록을 이 기기에 보관하지 못했어요: ${error.message}` };
  }

  try {
    const result = await flush({ force: true, onlyId: item.id });
    const outcome = result.outcomes[item.id];
    if (outcome?.ok) return { ...outcome, pendingCount: result.pendingCount };

    // Safely queued is considered accepted by the content script; alarms handle delivery later.
    return {
      ok: true,
      queued: true,
      pendingCount: result.pendingCount,
      authRequired: Boolean(outcome?.authRequired),
      error: outcome?.error || result.lastError?.message || null,
    };
  } catch (error) {
    return {
      ok: true,
      queued: true,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function getSyncStatus() {
  const [queue, data] = await Promise.all([
    readQueue(),
    chrome.storage.local.get({ token: '', [SYNC_STATE_KEY]: {}, [CONNECTION_KEY]: null }),
  ]);
  const state = data[SYNC_STATE_KEY] || {};
  return {
    connected: Boolean(data.token),
    connection: data[CONNECTION_KEY] || null,
    pendingCount: queue.filter((item) => item.status !== 'rejected').length,
    rejectedCount: queue.filter((item) => item.status === 'rejected').length,
    rejected: queue.filter((item) => item.status === 'rejected').map((item) => ({
      id: item.id,
      title: item.event?.title || `문제 ${item.event?.problemId || ''}`.trim(),
      message: item.lastError?.message || '',
    })),
    authRequired: queue.some((item) => item.status === 'auth-required') || Boolean(state.authRequired),
    lastSuccessAt: state.lastSuccessAt || null,
    lastAttemptAt: state.lastAttemptAt || null,
    lastError: state.lastError || null,
  };
}

// 서버가 받지 않은 풀이(형식 오류 등)는 다시 보내도 같다. 사용자가 확인한 뒤 목록에서 지운다.
// 다른 큐 작업과 같은 잠금 안에서 지운다(그 순간 기록된 풀이를 덮어쓰지 않게). 상태는 잠금 밖에서 읽는다(readQueue가 잠금을 다시 잡는다).
async function clearRejected() {
  await withQueueLock(async () => {
    const data = await chrome.storage.local.get({ [QUEUE_KEY]: [] });
    const queue = normalizeQueue(data[QUEUE_KEY]).filter((item) => item.status !== 'rejected');
    await chrome.storage.local.set({ [QUEUE_KEY]: queue });
  });
  return getSyncStatus();
}

async function ensureRetryAlarm() {
  const alarm = await chrome.alarms.get(RETRY_ALARM);
  if (!alarm) {
    await chrome.alarms.create(RETRY_ALARM, { periodInMinutes: RETRY_INTERVAL_MINUTES });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message.type === 'PROGRAMMERS_ACCEPTED') {
    record(message.event).then(respond).catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'BOJ_ACCEPTED') {
    record({ ...message.event, platform: 'boj' }).then(respond).catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'GET_SYNC_STATUS') {
    getSyncStatus().then(respond).catch((error) => respond({ error: error.message }));
    return true;
  }

  // 팝업을 열 때 서버에 연결이 아직 유효한지 물어본 뒤 상태를 돌려준다(다른 PC에서 해제된 연결이 "연결됨"으로 남지 않게).
  if (message.type === 'REFRESH_SYNC_STATUS') {
    getExternalConnectionStatus()
      .catch(() => null)
      .then(() => getSyncStatus())
      .then(respond)
      .catch((error) => respond({ error: error.message }));
    return true;
  }

  if (message.type === 'CLEAR_REJECTED') {
    clearRejected().then(respond).catch((error) => respond({ error: error.message }));
    return true;
  }

  if (message.type === 'SAVE_PROBLEM_MEMO') {
    saveProblemMemo(message.memo).then(respond).catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'OPEN_PROBLEM_MEMO_WINDOW') {
    openProblemMemoWindow(message.prompt).then(respond).catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === 'FLUSH_PENDING_EVENTS') {
    flush({ force: true }).then(respond).catch((error) => respond({ error: error.message }));
    return true;
  }

  if (message.type === 'CONNECT_ACCOUNT') {
    connectAccount().then(respond).catch((error) => respond({ error: error.message }));
    return true;
  }

  if (message.type === 'DISCONNECT_ACCOUNT') {
    disconnectAccount().then(respond).catch((error) => respond({ error: error.message }));
    return true;
  }

  if (message.type === 'TOKEN_UPDATED') {
    updateSyncState({ authRequired: false, lastError: null })
      .then(() => flush({ force: true }))
      .then(respond)
      .catch((error) => respond({ error: error.message }));
    return true;
  }
});

chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  let trustedOrigin = false;
  try {
    trustedOrigin = Boolean(sender.url) && new URL(sender.url).origin === new URL(API_BASE).origin;
  } catch {
    trustedOrigin = false;
  }
  if (!trustedOrigin || message?.type !== 'GET_CONNECTION_STATUS') return;

  getExternalConnectionStatus()
    .then(respond)
    .catch((error) => respond({ installed: true, connected: false, unavailable: true, error: error instanceof Error ? error.message : String(error) }));
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RETRY_ALARM) void flush();
});

chrome.windows.onRemoved.addListener((windowId) => {
  const windowKey = `${MEMO_WINDOW_PREFIX}${windowId}`;
  void chrome.storage.session.get(windowKey).then(async (stored) => {
    const promptKey = stored[windowKey];
    await chrome.storage.session.remove(promptKey ? [windowKey, promptKey] : windowKey);
  });
});

chrome.runtime.onStartup.addListener(() => {
  void ensureRetryAlarm();
  void flush({ force: true });
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureRetryAlarm();
  void flush({ force: true });
});

void ensureRetryAlarm();
