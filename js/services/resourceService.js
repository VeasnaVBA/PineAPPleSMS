/**
 * Shared Frontend Resource Hook / Service
 * Single source of truth: all reads and writes go through /api/[resource] (Google Sheets).
 * No localStorage, sessionStorage, or IndexedDB caching is used.
 */

const _inflightGets = new Map();
const _recentGets = new Map(); // Short-lived (60s) in-memory deduplication only; cleared on any write or manual refresh
const RECENT_GET_TTL_MS = 60000;
let _bootstrapPromise = null;

export function clearResourceMemoryCache(prefix = '') {
  if (!prefix) {
    _recentGets.clear();
    return;
  }
  for (const key of _recentGets.keys()) {
    if (key.startsWith(prefix)) _recentGets.delete(key);
  }
}

export function hasFreshResource(resourceName) {
  const url = `/api/${encodeURIComponent(resourceName)}`;
  const cached = _recentGets.get(url);
  return Boolean(cached && Date.now() - cached.ts < RECENT_GET_TTL_MS);
}

export async function preloadWorkspaceBootstrap() {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('smartschool-database-mode') === 'offline') return false;
  if (_bootstrapPromise) return _bootstrapPromise;
  _bootstrapPromise = (async () => {
    try {
      const res = await fetch('/api/bootstrap', { method: 'GET', credentials: 'include' });
      if (!res.ok) return false;
      const json = await res.json();
      const resources = json?.resources || {};
      const now = Date.now();
      for (const [name, data] of Object.entries(resources)) {
        _recentGets.set(`/api/${encodeURIComponent(name)}`, {
          ts: now,
          data: { data: Array.isArray(data) ? data : [] }
        });
      }
      return true;
    } catch {
      return false;
    } finally {
      _bootstrapPromise = null;
    }
  })();
  return _bootstrapPromise;
}

export async function apiRequest(url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();

  if (method !== 'GET') {
    const basePath = String(url).split('?')[0];
    clearResourceMemoryCache(basePath);
  } else {
    const cached = _recentGets.get(url);
    if (cached && Date.now() - cached.ts < RECENT_GET_TTL_MS) {
      return cached.data;
    }
    if (_inflightGets.has(url)) {
      return _inflightGets.get(url);
    }
  }

  const exec = (async () => {
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.status === 401) {
      clearResourceMemoryCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app:unauthorized'));
      }
      throw new Error(payload?.error || 'Session expired. Please log in again.');
    }

    if (!res.ok) {
      throw new Error(payload?.error || `Request failed (${res.status})`);
    }

    if (method === 'GET') {
      _recentGets.set(url, { ts: Date.now(), data: payload });
    }

    return payload;
  })();

  if (method === 'GET') {
    _inflightGets.set(url, exec);
    try {
      return await exec;
    } finally {
      _inflightGets.delete(url);
    }
  }

  return await exec;
}

/**
 * Shared resource hook (e.g. useResource('students'))
 */
export function useResource(resourceName) {
  const baseUrl = `/api/${encodeURIComponent(resourceName)}`;

  return {
    name: resourceName,

    async list() {
      const json = await apiRequest(baseUrl, { method: 'GET' });
      return Array.isArray(json?.data) ? json.data : [];
    },

    async getById(id) {
      const rows = await this.list();
      return rows.find((r) => String(r.id) === String(id)) || null;
    },

    async create(item) {
      await apiRequest(baseUrl, {
        method: 'POST',
        body: JSON.stringify(item)
      });
      return await this.list();
    },

    async batchUpsert(items) {
      await apiRequest(baseUrl, {
        method: 'POST',
        body: JSON.stringify({ items })
      });
      return await this.list();
    },

    async update(id, item) {
      await apiRequest(`${baseUrl}?id=${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(item)
      });
      return await this.list();
    },

    async remove(id) {
      await apiRequest(`${baseUrl}?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      return await this.list();
    }
  };
}

/**
 * Standard Save/Edit/Delete button wrapper:
 * 1. Disables button and shows "Saving..."
 * 2. Executes async action (API write + reload)
 * 3. Restores button on completion; rethrows on error so form data is preserved for retry
 */
export async function withSaveButton(buttonEl, actionFn, { savingText = 'Saving...' } = {}) {
  const btn = buttonEl || null;
  const origDisabled = btn ? btn.disabled : false;
  const origHtml = btn ? btn.innerHTML : '';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="inline-flex items-center gap-2"><span class="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin"></span><span>${savingText}</span></span>`;
  }

  try {
    return await actionFn();
  } finally {
    if (btn) {
      btn.disabled = origDisabled;
      btn.innerHTML = origHtml;
    }
  }
}

/**
 * Render a consistent loading spinner inside a page container
 */
export function renderLoadingSpinner(container, message = 'Loading from Google Sheets...') {
  if (!container) return;
  container.innerHTML = `
    <div class="min-h-[50vh] flex flex-col items-center justify-center p-8 text-center animate-fade-in">
      <div class="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-4"></div>
      <p class="text-sm font-medium text-muted-foreground">${message}</p>
    </div>
  `;
}

let _pollingTimer = null;

/**
 * Start 60-second auto-refresh for the active menu
 */
export function startResourcePolling(refreshFn, intervalMs = 60000) {
  stopResourcePolling();
  if (typeof window === 'undefined' || typeof refreshFn !== 'function') return;

  _pollingTimer = setInterval(() => {
    const activeEl = document.activeElement;
    const isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable);
    const hasOpenModal = Boolean(document.querySelector('.dialog-overlay, [role="dialog"], #theme-color-modal-overlay'));
    if (isTyping || hasOpenModal) return;

    refreshFn();
  }, intervalMs);
}

export function stopResourcePolling() {
  if (_pollingTimer) {
    clearInterval(_pollingTimer);
    _pollingTimer = null;
  }
}
