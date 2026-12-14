/** Shared database facade for Google Sheets and a user-selected JSON file. */
import { useResource, clearResourceMemoryCache } from '../services/resourceService.js';

const MODE_KEY = 'smartschool-database-mode';
const HANDLE_DB = 'smartschool-local-database';
const HANDLE_STORE = 'handles';
const HANDLE_KEY = 'active-json-file';
const LOCAL_STORES = ['users', 'schools', 'teachers', 'classes', 'groups', 'subjects', 'students', 'registration_queue', 'attendance', 'scores', 'academicYears', 'settings', 'card_settings', 'report_settings', 'activityLogs'];

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(HANDLE_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeHandle(handle, owner) {
  const idb = await openHandleDb();
  await new Promise((resolve, reject) => {
    const tx = idb.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY + ':' + owner);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  idb.close();
}

async function readHandle() {
  const idb = await openHandleDb();
  const handle = await new Promise((resolve, reject) => {
    const request = idb.transaction(HANDLE_STORE).objectStore(HANDLE_STORE).get(HANDLE_KEY + ':' + activeOwner);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  idb.close();
  return handle;
}

function normalizeReportSettings(list = []) {
  return list.map((row) => {
    const settings = row?.settings && typeof row.settings === 'object' ? row.settings : {};
    return { ...settings, ...row, id: row.id || row.reportKey, reportKey: row.reportKey || row.id };
  });
}

function packReportSetting(item) {
  const reportKey = item.reportKey || item.key || item.id || 'default';
  const { id, createdAt, updatedAt, reportKey: _rk, settings, ...rest } = item;
  return { ...(id ? { id } : {}), ...(createdAt ? { createdAt } : {}), ...(updatedAt ? { updatedAt } : {}), reportKey, settings: { ...(settings && typeof settings === 'object' ? settings : {}), ...rest } };
}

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

function unpackDatabase(parsed) {
  if (parsed?.format === 'smartschool-personal-v1') {
    if (!parsed.account?.id || !parsed.account.passwordHash || !parsed.workspace || !parsed.adminSettings) {
      throw new Error('Incomplete personal database. Download it again from Settings.');
    }
    return { format: parsed.format, exportedAt: parsed.exportedAt, adminSettings: parsed.adminSettings,
      tables: { ...parsed.workspace, users: [parsed.account] } };
  }
  if (!parsed?.tables || !Array.isArray(parsed.tables.students)) throw new Error('Invalid SmartSchool database.');
  return parsed;
}

function packDatabase(data) {
  if (!data.format) return data;
  const { users, ...workspace } = data.tables;
  return { format: data.format, exportedAt: data.exportedAt, account: users[0], adminSettings: data.adminSettings, workspace };
}

class JsonFileStoreAdapter {
  constructor() {
    this.data = null;
    this.handle = null;
    this.fileName = '';
    this.writeQueue = Promise.resolve();
  }

  async selectFile() {
    if (!window.showOpenFilePicker) throw new Error('Choose a local database requires Chrome or Edge on a secure connection (HTTPS).');
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [{ description: 'SmartSchool JSON database', accept: { 'application/json': ['.json'] } }]
    });
    const permission = await handle.requestPermission({ mode: 'readwrite' });
    if (permission !== 'granted') throw new Error('Write access to the selected database file was not granted.');
    const parsed = JSON.parse(await (await handle.getFile()).text());
    const data = unpackDatabase(parsed);
    for (const store of LOCAL_STORES) if (!Array.isArray(data.tables[store])) data.tables[store] = [];
    const owner = data.format === 'smartschool-personal-v1' ? String(parsed.account.id) : activeOwner;
    if (!owner || (activeOwner && owner !== activeOwner)) throw new Error('Choose a database belonging to your account.');
    await storeHandle(handle, owner);
    localStorage.setItem(MODE_KEY + ':' + owner, 'offline');
    if (activeOwner === owner) {
      this.handle = handle;
      this.fileName = handle.name;
      this.data = data;
      clearResourceMemoryCache();
    }
    return handle.name;
  }

  async ensureReady() {
    if (this.data && this.handle) return;
    const handle = await readHandle();
    if (!handle) throw new Error('Choose a local database file in Settings before using offline mode.');
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted') throw new Error('Access to the local database file expired. Re-select it in Settings to continue.');
    const parsed = JSON.parse(await (await handle.getFile()).text());
    this.handle = handle;
    this.fileName = handle.name;
    if (parsed.format === 'smartschool-personal-v1' && String(parsed.account?.id) !== activeOwner) throw new Error('The selected file belongs to another account.');
    this.data = unpackDatabase(parsed);
    for (const store of LOCAL_STORES) if (!Array.isArray(this.data.tables[store])) this.data.tables[store] = [];
  }

  async persist() {
    await this.ensureReady();
    this.data.exportedAt = new Date().toISOString();
    this.writeQueue = this.writeQueue.catch(() => {}).then(async () => {
      const permission = await this.handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') throw new Error('Write permission to the local database file is required. Re-select it in Settings.');
      const writer = await this.handle.createWritable();
      await writer.write(JSON.stringify(packDatabase(this.data), null, 2));
      await writer.close();
    });
    return this.writeQueue;
  }

  async open() {
    return { objectStoreNames: { contains: (name) => LOCAL_STORES.includes(name) } };
  }
  async getAll(storeName) {
    await this.ensureReady();
    const rows = this.data.tables[storeName];
    if (!Array.isArray(rows)) return [];
    return storeName === 'report_settings' ? normalizeReportSettings(rows) : rows.map((row) => ({ ...row }));
  }
  async get(storeName, key) {
    const keyField = getKeyField(storeName);
    return (await this.getAll(storeName)).find((row) => String(row?.[keyField]) === String(key) || String(row?.id) === String(key)) || null;
  }
  async add(storeName, item) {
    await this.ensureReady();
    if (this.data.format && storeName === 'users') throw new Error('A personal database contains only its owner account.');
    if (!LOCAL_STORES.includes(storeName)) throw new Error(`Unsupported database table: ${storeName}`);
    const normalized = storeName === 'report_settings' ? packReportSetting(item) : { ...item };
    this.data.tables[storeName].push(normalized);
    await this.persist();
    return normalized.id || normalized[getKeyField(storeName)];
  }
  async put(storeName, item) {
    await this.ensureReady();
    if (this.data.format && storeName === 'users' && item.id !== this.data.tables.users[0]?.id) {
      throw new Error('Only the owner account can be updated in this database.');
    }
    if (!LOCAL_STORES.includes(storeName)) throw new Error(`Unsupported database table: ${storeName}`);
    const normalized = storeName === 'report_settings' ? packReportSetting(item) : { ...item };
    const keyField = getKeyField(storeName);
    const key = normalized[keyField] ?? normalized.id;
    const rows = this.data.tables[storeName];
    const index = rows.findIndex((row) => String(row?.[keyField]) === String(key) || String(row?.id) === String(key));
    if (index >= 0) rows[index] = { ...rows[index], ...normalized };
    else rows.push(normalized);
    await this.persist();
    return normalized.id || key;
  }
  async delete(storeName, key) {
    await this.ensureReady();
    if (this.data.format && storeName === 'users') throw new Error('The file owner cannot be removed.');
    const rows = this.data.tables[storeName] || [];
    const index = rows.findIndex((row) => String(row?.[getKeyField(storeName)]) === String(key) || String(row?.id) === String(key));
    if (index < 0) return false;
    rows.splice(index, 1);
    await this.persist();
    return true;
  }
  async batchSave(storeName, { toPut = [], toDelete = [] } = {}) {
    await this.ensureReady();
    if (this.data.format && storeName === 'users') throw new Error('Use the account editor to update the file owner.');
    if (!LOCAL_STORES.includes(storeName)) throw new Error(`Unsupported database table: ${storeName}`);
    const keyField = getKeyField(storeName);
    const rows = this.data.tables[storeName];
    for (const item of toPut) {
      const normalized = storeName === 'report_settings' ? packReportSetting(item) : { ...item };
      const key = normalized[keyField] ?? normalized.id;
      const index = rows.findIndex((row) => String(row?.[keyField]) === String(key) || String(row?.id) === String(key));
      if (index >= 0) rows[index] = normalized;
      else rows.push(normalized);
    }
    if (toDelete.length) {
      this.data.tables[storeName] = rows.filter((row) => !toDelete.some((key) => String(row?.[keyField]) === String(key) || String(row?.id) === String(key)));
    }
    if (toPut.length || toDelete.length) await this.persist();
    return true;
  }
  async count(storeName) { return (await this.getAll(storeName)).length; }
  async queryByIndex(storeName, indexName, value) {
    return (await this.getAll(storeName)).filter((row) => String(row?.[indexName] ?? '') === String(value ?? ''));
  }
  async clear(storeName) {
    await this.ensureReady();
    if (this.data.format && storeName === 'users') throw new Error('The file owner cannot be removed.');
    if (!LOCAL_STORES.includes(storeName)) return true;
    this.data.tables[storeName] = [];
    await this.persist();
    return true;
  }
  getInfo() { return { name: this.fileName ? `Local JSON (${this.fileName})` : 'Local JSON file', version: '1' }; }
  close() { }
}

const remoteDb = new RemoteStoreAdapter();
let localDb = new JsonFileStoreAdapter();
let activeOwner = '';
export function activateDatabaseAccount(id) {
  activeOwner = String(id || '');
  localDb = new JsonFileStoreAdapter();
  clearResourceMemoryCache();
}
export const getDatabaseMode = () => activeOwner && localStorage.getItem(MODE_KEY + ':' + activeOwner) === 'offline' ? 'offline' : 'online';
export const setDatabaseMode = (mode) => {
  localStorage.setItem(MODE_KEY + ':' + activeOwner, mode === 'offline' ? 'offline' : 'online');
  clearResourceMemoryCache();
};
export const selectLocalDatabaseFile = () => localDb.selectFile();
export const getLocalDatabaseName = async () => {
  try { await localDb.ensureReady(); return localDb.fileName; } catch { return ''; }
};
export const exportDatabaseSnapshot = async () => {
  clearResourceMemoryCache();
  const snapshot = { app: 'SmartSchool Management System', version: '1.0.0', exportedAt: new Date().toISOString(), tables: {} };
  for (const store of LOCAL_STORES) snapshot.tables[store] = await remoteDb.getAll(store);
  return JSON.stringify(snapshot, null, 2);
};
export const exportCurrentDatabaseSnapshot = async () => {
  const snapshot = { app: 'SmartSchool Management System', version: '1.0.0', exportedAt: new Date().toISOString(), tables: {} };
  for (const store of LOCAL_STORES) snapshot.tables[store] = await activeAdapter().getAll(store);
  return JSON.stringify(snapshot, null, 2);
};

function activeAdapter() { return getDatabaseMode() === 'offline' ? localDb : remoteDb; }
function createDatabaseFacade() {
  return new Proxy({}, {
    get(_target, property) {
      const adapter = activeAdapter();
      const value = adapter[property];
      return typeof value === 'function' ? value.bind(adapter) : value;
    }
  });
}

export const globalDb = createDatabaseFacade();
export const db = createDatabaseFacade();

export const WORKSPACE_SYNCABLE_STORES = new Set(Object.keys(STORE_TO_RESOURCE));
export function setWorkspaceMutationCallback() { }
export function setSuppressWorkspaceMutation() { }
export function isSuppressWorkspaceMutation() { return false; }
export async function initUserDatabase() { return db; }
export function closeUserDatabase() { }
export async function deleteWorkspaceDatabase() { return true; }
export function getActiveDb() { return db; }
