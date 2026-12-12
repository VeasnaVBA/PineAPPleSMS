/**
 * User Management Service
 * Manages user accounts directly via /api/users (Google Sheets Users tab).
 */
import { globalDb, db } from '../database/db.js';
import { authService } from './authService.js';
import { clearResourceMemoryCache } from './resourceService.js';
import { i18n } from '../i18n/i18n.js';

export const UserService = {
  async getAll() {
    const users = await globalDb.getAll('users');
    return users.map((u) => {
      const { passwordHash, password, ...safeUser } = u;
      return safeUser;
    });
  },

  async getById(id) {
    const user = await globalDb.get('users', id);
    if (!user) return null;
    const { passwordHash, password, ...safeUser } = user;
    return safeUser;
  },

  async _getRawById(id) {
    return await globalDb.get('users', id);
  },

  async usernameExists(username, excludeId = null) {
    const cleanUsername = (username || '').trim().toLowerCase();
    if (!cleanUsername) return false;
    const users = await globalDb.getAll('users');
    const match = users.find((u) => (u.username || '').trim().toLowerCase() === cleanUsername);
    if (match) {
      if (excludeId && String(match.id) === String(excludeId)) return false;
      return true;
    }
    return false;
  },

  async countActiveAdmins() {
    const users = await globalDb.getAll('users');
    return users.filter((u) => String(u.role || '').trim().toUpperCase() === 'ADMIN' && String(u.status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE').length;
  },

  async create({ displayName, username, password, role, classId = null, sheetId = '' }) {
    const isKm = i18n?.getLocale?.() === 'km';
    const cleanUsername = (username || '').trim().toLowerCase();
    if (!cleanUsername) {
      throw new Error(isKm ? 'សូមបញ្ចូលឈ្មោះគណនី (Username)។' : 'Username is required.');
    }
    if (cleanUsername.length < 3) {
      throw new Error(isKm ? 'ឈ្មោះគណនីត្រូវមានយ៉ាងហោចណាស់ ៣ តួអក្សរ។' : 'Username must be at least 3 characters long.');
    }
    if (!/^[a-z0-9_.-]+$/.test(cleanUsername)) {
      throw new Error(isKm ? 'ឈ្មោះគណនីអាចប្រើបានតែអក្សរ លេខ និងសញ្ញា (_ . -) ប៉ុណ្ណោះ។' : 'Username can only contain letters, numbers, and (_ . -).');
    }
    if (!password || password.trim().length < 8) {
      throw new Error(isKm ? 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងហោចណាស់ ៨ តួអក្សរ។' : 'Password must be at least 8 characters long.');
    }
    const cleanRole = (role || '').trim().toUpperCase();
    if (!['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'].includes(cleanRole)) {
      throw new Error(isKm ? 'តួនាទីគណនីមិនត្រឹមត្រូវទេ។' : 'Invalid account role.');
    }

    const exists = await this.usernameExists(cleanUsername);
    if (exists) {
      throw new Error(
        isKm
          ? `ឈ្មោះគណនី "${cleanUsername}" នេះមានរួចហើយ! សូមជ្រើសរើសឈ្មោះផ្សេង។`
          : `Username "${cleanUsername}" is already taken! Please choose another username.`
      );
    }

    const newUser = {
      username: cleanUsername,
      password: password.trim(),
      displayName: (displayName || cleanUsername).trim(),
      role: cleanRole,
      classId: cleanRole === 'TEACHER' ? classId : null,
      status: 'ACTIVE',
      permissions: cleanRole === 'ADMIN' ? null : {},
      sheetId: String(sheetId || '').trim()
    };

    const res = await fetch('/api/users', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newUser)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || `Failed to create user (${res.status})`);
    }
    clearResourceMemoryCache('/api/users');
    return json;
  },

  async update(id, { displayName, role, classId = undefined, password = null, sheetId = undefined } = {}) {
    const user = await this._getRawById(id);
    if (!user) throw new Error('User not found.');

    const updates = { id: user.id };
    if (displayName) updates.displayName = displayName.trim();
    const cleanRole = String(role || '').trim().toUpperCase();
    if (role && ['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER'].includes(cleanRole)) {
      if (String(user.role || '').trim().toUpperCase() === 'ADMIN' && cleanRole !== 'ADMIN') {
        const activeAdmins = await this.countActiveAdmins();
        if (activeAdmins <= 1) {
          throw new Error('Cannot change the role of the last active Admin account.');
        }
      }
      updates.role = cleanRole;
    }

    const effectiveRole = updates.role || user.role;
    if (effectiveRole === 'TEACHER') {
      const finalClassId = (classId !== undefined && classId !== null && classId !== '')
        ? classId
        : (classId === '' || classId === null ? null : (user.classId || user.assignedClassId || null));
      updates.classId = finalClassId;
    } else {
      updates.classId = null;
    }

    if (password && password.trim()) {
      if (password.trim().length < 8) {
        throw new Error('Password must be at least 8 characters long.');
      }
      updates.password = password.trim();
    }

    if (sheetId !== undefined) {
      updates.sheetId = String(sheetId || '').trim();
    }

    await globalDb.put('users', updates);
    return await this.getById(id);
  },

  async toggleStatus(id) {
    const user = await this._getRawById(id);
    if (!user) throw new Error('User not found.');

    const newStatus = String(user.status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    if (newStatus === 'DISABLED' && String(user.role || '').trim().toUpperCase() === 'ADMIN') {
      const activeAdmins = await this.countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new Error('Cannot disable the last active Admin account.');
      }
    }

    await globalDb.put('users', { id: user.id, status: newStatus });
    return newStatus;
  },

  async delete(id) {
    const user = await this._getRawById(id);
    if (!user) throw new Error('User not found.');

    if (String(user.role || '').trim().toUpperCase() === 'ADMIN') {
      const activeAdmins = await this.countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new Error('Cannot delete the last active Admin account.');
      }
    }

    await globalDb.delete('users', id);
    return true;
  },

  async deleteUserWithData(targetUser, { deleteDriveFile = true, onProgress } = {}) {
    if (!targetUser) throw new Error('Target user is required.');
    if (String(targetUser.role || '').toUpperCase() === 'ADMIN') {
      throw new Error('Cannot delete an Admin account.');
    }

    if (deleteDriveFile && targetUser.sheetId) onProgress?.('deletingDrive');
    onProgress?.('deletingAccount');

    const query = new URLSearchParams({
      id: String(targetUser.id),
      deleteWorkspace: deleteDriveFile ? 'true' : 'false'
    });
    const response = await fetch(`/api/users?${query.toString()}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || `Failed to delete account (${response.status}).`);
    }
    if (!payload.deleted) throw new Error('The user account was not deleted.');
    clearResourceMemoryCache('/api/users');

    try {
      await authService.clearAllCaches();
    } catch (_) {}

    try {
      await db.add('activityLogs', {
        action: 'DELETE_USER',
        module: 'users',
        details: `Deleted user @${targetUser.username} (${targetUser.role}).`
      });
    } catch (_) {}

    return {
      success: true,
      driveDeleted: Boolean(payload.workspaceDeleted),
      workspaceRetained: Boolean(payload.workspaceRetained),
      userDeleted: true
    };
  },
};
