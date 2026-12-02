/**
 * Sync State Manager
 * All writes now save directly to Google Sheets via /api/[resource].
 * Retained as a lightweight status notifier for UI components.
 */
export const AUTO_SAVE_INTERVAL_KEY = 'school_auto_save_interval';
export const DEFAULT_AUTO_SAVE_INTERVAL = 0;
export const AUTO_SAVE_PRESETS = [];

class SyncStateManager {
  constructor() {
    this.listeners = [];
    this.dirty = false;
  }

  getAutoSyncInterval() { return 0; }
  setAutoSyncInterval() {}
  getIntervalLabel() { return 'Live'; }
  init() {}
  markDirty() {}
  markClean() {
    this.dirty = false;
    this.notify();
  }
  scheduleAutoSync() {}
  async triggerAutoSync() { return true; }
  isDirty() { return false; }
  getSyncStatus() { return { dirty: false, syncing: false }; }
  subscribe(fn) {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }
  notify() {
    this.listeners.forEach((fn) => {
      try { fn(this.getSyncStatus()); } catch (_) {}
    });
  }
}

export const syncStateManager = new SyncStateManager();
