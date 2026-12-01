// Database sync: the Go backend (SQLite) is the source of truth.
// localStorage is kept as an offline cache so the UI loads instantly
// and keeps working if the backend is down.

const API = import.meta.env?.VITE_API_URL || '/api';
const SAVE_DEBOUNCE_MS = 600;
const RETRY_MS = 10000;

async function http(method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(data.error || r.statusText);
    e.status = r.status;
    throw e;
  }
  return data;
}

/**
 * createSync wires a reducer-backed store to the backend.
 *  - onRemoteState(state): replace local state with server state
 *  - onStatus({status, version, savedAt, error})
 * status: 'loading' | 'synced' | 'saving' | 'offline' | 'error'
 */
export function createSync({ onRemoteState, onStatus }) {
  let version = 0;
  let hydrated = false;
  let pending = null; // latest state waiting to be saved
  let timer = null;
  let retry = null;
  let inflight = false;
  let stopped = false;

  const status = (s, extra = {}) => onStatus({ status: s, version, ...extra });

  async function pull(localState) {
    status('loading');
    try {
      const env = await http('GET', '/state');
      version = env.version || 0;
      hydrated = true;
      if (env.state) {
        pending = null; // server wins over the stale local cache
        onRemoteState(env.state);
        status('synced', { savedAt: env.updatedAt });
      } else {
        // empty database → seed it with what we have locally
        pending = localState;
        await flush();
      }
    } catch (e) {
      status('offline', { error: e.message });
      scheduleRetry(() => pull(pending || localState));
    }
  }

  function scheduleRetry(fn) {
    clearTimeout(retry);
    if (!stopped) retry = setTimeout(fn, RETRY_MS);
  }

  async function flush() {
    if (!hydrated || inflight || !pending) return;
    const body = pending;
    pending = null;
    inflight = true;
    status('saving');
    try {
      const res = await http('PUT', `/state?base=${version}`, body);
      version = res.version;
      status('synced', { savedAt: res.updatedAt });
    } catch (e) {
      if (e.status === 409) {
        // someone else (another tab/device) saved first → take server copy
        hydrated = false;
        await pull(body);
      } else if (!e.status || e.status >= 500) {
        pending = pending || body; // keep newest, retry later
        status('offline', { error: e.message });
        scheduleRetry(flush);
      } else {
        status('error', { error: e.message });
      }
    } finally {
      inflight = false;
      if (pending) flush();
    }
  }

  return {
    start(localState) {
      pull(localState);
    },
    push(state) {
      pending = state;
      if (!hydrated) return; // will be sent after first successful pull
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DEBOUNCE_MS);
    },
    retryNow() {
      clearTimeout(retry);
      if (hydrated) flush();
      else pull(pending);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(retry);
    },
  };
}
