/**
 * Remote API Database Adapter (Replaces IndexedDB)
 * Every read/write goes directly to /api/[resource] (Google Sheets).
 * Zero localStorage, sessionStorage, or IndexedDB caching is used.
 */
import { useResource } from '../services/resourceService.js';

const STORE_TO_RESOURCE = {
  users: 'users',
  schools: 'schools',
  teachers: 'teachers',
  classes: 'classes',
  groups: 'groups',
  subjects: 'subjects',
  students: 'students',
  registration_queue: 'registration_queue',
  attendance: 'attendance',
  scores: 'scores',
  academicYears: 'academic_years',
  settings: 'settings',
  card_settings: 'card_settings',
  report_settings: 'report_settings',
  activityLogs: 'activity_logs'
};

const KEYED_STORES = {
  settings: 'key',
  card_settings: 'key',
  report_settings: 'reportKey'
};

function getResourceForStore(storeName) {
  const resourceName = STORE_TO_RESOURCE[storeName] || storeName;
  return useResource(resourceName);
}

function getKeyField(storeName) {
  return KEYED_STORES[storeName] || 'id';
}

function normalizeRecordForStore(storeName, item) {
  if (!item || typeof item !== 'object') return item;
  if (storeName === 'report_settings') {
    const reportKey = item.reportKey || item.key || item.id || 'default';
    const { id, createdAt, updatedAt, reportKey: _rk, settings: existingSettings, ...rest } = item;
    const packedSettings = {
      ...(existingSettings && typeof existingSettings === 'object' ? existingSettings : {}),
      ...rest
    };
    return {
      ...(id ? { id } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(updatedAt ? { updatedAt } : {}),
      reportKey,
      settings: packedSettings
    };
  }
  return item;
}

class RemoteStoreAdapter {
  async open() {
    return {
      objectStoreNames: {
        contains: (name) => Boolean(STORE_TO_RESOURCE[name])
      }
    };
  }

  async getAll(storeName) {
    const res = getResourceForStore(storeName);
    const list = await res.list();
    if (storeName === 'report_settings') {
      return list.map((r) => {
        let unpacked = {};
        if (r.settings && typeof r.settings === 'object') {
          unpacked = r.settings;
        } else if (typeof r.settings === 'string' && r.settings.trim()) {
          try {
            const parsed = JSON.parse(r.settings);
            if (parsed && typeof parsed === 'object') unpacked = parsed;
          } catch (_) {}
        }
        return {
          ...unpacked,
          ...r,
          id: r.id || r.reportKey,
          reportKey: r.reportKey || r.id
        };
      });
    }
    return list;
  }

  async get(storeName, key) {
    if (key === undefined || key === null) return null;
    const list = await this.getAll(storeName);
    const keyField = getKeyField(storeName);
    return (
      list.find(
        (r) => String(r[keyField]) === String(key) || String(r.id) === String(key)
      ) || null
    );
  }

  async add(storeName, item) {
    const res = getResourceForStore(storeName);
    const normalized = normalizeRecordForStore(storeName, item);
    await res.create(normalized);
    return normalized.id || normalized[getKeyField(storeName)];
  }

  async put(storeName, item) {
    const res = getResourceForStore(storeName);
    const normalized = normalizeRecordForStore(storeName, item);
    const keyField = getKeyField(storeName);
    const lookupKey = normalized[keyField] || normalized.id;

    if (lookupKey) {
      const existing = await this.get(storeName, lookupKey);
      if (existing && existing.id) {
        await res.update(existing.id, normalized);
        return existing.id;
      }
    }

    await res.create(normalized);
    return normalized.id || lookupKey;
  }

  async delete(storeName, key) {
    const res = getResourceForStore(storeName);
    const existing = await this.get(storeName, key);
    if (!existing?.id) return false;
    await res.remove(existing.id);
    return true;
  }

  async batchSave(storeName, { toPut = [], toDelete = [] } = {}) {
    const res = getResourceForStore(storeName);
    if (Array.isArray(toPut) && toPut.length > 0) {
      const normalized = toPut.map((item) => normalizeRecordForStore(storeName, item));
      await res.batchUpsert(normalized);
    }
    if (Array.isArray(toDelete) && toDelete.length > 0) {
      for (const id of toDelete) {
        await this.delete(storeName, id);
      }
    }
    return true;
  }

  async count(storeName) {
    const list = await this.getAll(storeName);
    return list.length;
  }

  async queryByIndex(storeName, indexName, value) {
    const list = await this.getAll(storeName);
    return list.filter((item) => String(item?.[indexName] ?? '') === String(value ?? ''));
  }

  async clear(storeName) {
    const list = await this.getAll(storeName);
    const res = getResourceForStore(storeName);
    for (const item of list) {
      if (item && item.id) {
        await res.remove(item.id);
      }
    }
    return true;
  }

  getInfo() {
    return { name: 'Google Sheets API', version: 'v4' };
  }

  close() { }
}

export const globalDb = new RemoteStoreAdapter();
export const db = new RemoteStoreAdapter();

export const WORKSPACE_SYNCABLE_STORES = new Set(Object.keys(STORE_TO_RESOURCE));
export function setWorkspaceMutationCallback() { }
export function setSuppressWorkspaceMutation() { }
export function isSuppressWorkspaceMutation() { return false; }
export async function initUserDatabase() { return db; }
export function closeUserDatabase() { }
export async function deleteWorkspaceDatabase() { return true; }
export function getActiveDb() { return db; }
