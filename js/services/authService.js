/**
 * Authentication and Session Service
 * Uses /api/login, /api/logout, and /api/me with httpOnly JWT cookies.
 * Zero localStorage, sessionStorage, or IndexedDB usage.
 */
import { globalDb, getDatabaseMode, hasPersonalDatabase } from '../database/db.js';
import { apiRequest, clearResourceMemoryCache } from './resourceService.js';
import { permissionService } from './permissionService.js';
import { LocationService } from './locationService.js';
import { SchoolService } from './schoolService.js';
import { TeacherCatalogService } from './teacherCatalogService.js';

export async function hashPassword(plainText) {
  return plainText;
}

class AuthService {
  constructor() {
    this.currentUser = null;
    this.listeners = [];

    permissionService.subscribe(() => {
      if (this.currentUser) {
        this.notify(this.currentUser);
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('app:unauthorized', () => {
        if (this.currentUser) {
          this.currentUser = null;
          this.clearServiceCaches();
          this.notify(null);
        }
      });
    }
  }

  getCurrentUser() {
    return this.currentUser;
  }

  isAuthenticated() {
    return this.currentUser !== null;
  }

  isAdmin() {
    return (this.currentUser?.role || '').toUpperCase() === 'ADMIN';
  }

  isDirector() {
    return (this.currentUser?.role || '').toUpperCase() === 'DIRECTOR';
  }

  isTeacher() {
    return (this.currentUser?.role || '').toUpperCase() === 'TEACHER';
  }

  isOfficer() {
    return (this.currentUser?.role || '').toUpperCase() === 'OFFICER';
  }

  hasRole(...roles) {
    const userRole = (this.currentUser?.role || '').toUpperCase();
    const upperRoles = roles.map((r) => String(r).toUpperCase());
    return userRole ? upperRoles.includes(userRole) : false;
  }

  getAssignedClassId() {
    const user = this.currentUser;
    if (!user || (user.role || '').toUpperCase() !== 'TEACHER') return null;
    return user.classId || user.assignedClassId || null;
  }

  async setAssignedClassId(classId) {
    const user = this.currentUser;
    if (!user) return;
    if (user.classId === classId && user.assignedClassId === classId) return;
    user.classId = classId;
    user.assignedClassId = classId;
    this.updateSessionUser({ classId, assignedClassId: classId });
    try {
      await globalDb.put('users', {
        id: user.id,
        classId,
        assignedClassId: classId
      });
    } catch (e) {
      console.warn('Could not persist assigned classId:', e);
    }
  }

  canAccessRoute(routeKey) {
    const user = this.currentUser;
    if (!user) return false;
    const role = (user.role || '').toUpperCase();
    return permissionService.canRoleAccessRoute(role, routeKey);
  }

  can(action) {
    const user = this.currentUser;
    if (!user) return false;
    const role = (user.role || '').toUpperCase();
    return permissionService.canRole(role, action);
  }

  clearServiceCaches() {
    try {
      if (LocationService && typeof LocationService.clearCache === 'function') {
        LocationService.clearCache();
      }
      if (SchoolService && typeof SchoolService.clearCache === 'function') {
        SchoolService.clearCache();
      }
      if (TeacherCatalogService && typeof TeacherCatalogService.clearCache === 'function') {
        TeacherCatalogService.clearCache();
      }
    } catch (e) {
      console.warn('Error clearing service caches:', e);
    }
  }

  async clearAllCaches() {
    this.clearServiceCaches();
  }

  /**
   * Check existing httpOnly JWT cookie session on page load
   */
  async checkSession() {
    if (await hasPersonalDatabase().catch(() => true)) return null;
    try {
      const res = await fetch('/api/me', {
        method: 'GET',
        credentials: 'include'
      });
      if (!res.ok) {
        this.currentUser = null;
        return null;
      }
      const data = await res.json();
      if (data && data.user) {
        this.currentUser = {
          ...data.user,
          role: String(data.user.role || '').toUpperCase()
        };
        return this.currentUser;
      }
      this.currentUser = null;
      return null;
    } catch {
      this.currentUser = null;
      return null;
    }
  }

  /**
   * Login via /api/login (verifies bcrypt passwordHash in Google Sheets Users tab, sets httpOnly JWT cookie)
   */
  async login(username, password) {
    const cleanUsername = (username || '').trim().toLowerCase();
    const cleanPassword = (password || '').trim();
    if (!cleanUsername || !cleanPassword) {
      throw new Error('Please enter both username and password.');
    }

    if (await hasPersonalDatabase()) {
      const user = await this.checkOfflinePassword(cleanUsername, cleanPassword);
      this.clearServiceCaches();
      this.currentUser = user;
      this.notify(user);
      return user;
    }
    const res = await fetch('/api/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: cleanUsername, password: cleanPassword })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Invalid username or password.');
    }

    const user = data.user;
    this.clearServiceCaches();
    this.currentUser = {
      ...user,
      role: String(user.role || '').toUpperCase()
    };

    const currentHash = (typeof window !== 'undefined' && window.location.hash)
      ? window.location.hash.replace('#', '').trim()
      : '';
    if (this.currentUser.role === 'ADMIN') {
      if (currentHash !== 'users' && currentHash !== 'settings' && currentHash !== 'download-data') {
        window.location.hash = '#users';
      }
    } else if (this.currentUser.role === 'OFFICER') {
      if (!currentHash || !permissionService.canRoleAccessRoute(this.currentUser.role, currentHash)) {
        window.location.hash = '#teachers';
      }
    } else {
      if (!currentHash || !permissionService.canRoleAccessRoute(this.currentUser.role, currentHash)) {
        window.location.hash = '#dashboard';
      }
    }

    this.notify(this.currentUser);
    return this.currentUser;
  }

  async checkOfflinePassword(username, password) {
    const accounts = await globalDb.getAll('users');
    const account = accounts.find(row => String(row.username).toLowerCase() === username);
    if (!accounts.some(row => /^\$2[aby]\$/.test(row.passwordHash || ''))) {
      throw new Error('Choose a personal database downloaded from Settings to sign in offline.');
    }
    await import('../../assets/vendor/bcrypt.js');
    if (!account || String(account.status || 'ACTIVE').toUpperCase() !== 'ACTIVE' ||
        !await globalThis.bcrypt.compare(password, account.passwordHash || '')) {
      throw new Error('Invalid offline username or password.');
    }
    const { passwordHash, password: unused, ...safeUser } = account;
    return safeUser;
  }

  updateSessionUser(updates = {}) {
    if (!this.currentUser) return null;
    this.currentUser = { ...this.currentUser, ...updates };
    this.notify(this.currentUser);
    return this.currentUser;
  }

  async verifyCurrentPassword(plainPassword) {
    const currentUser = this.currentUser;
    if (!currentUser || !currentUser.username) {
      throw new Error('No active user session.');
    }
    const cleanPassword = (plainPassword || '').trim();
    if (!cleanPassword) {
      throw new Error('Please enter your password.');
    }
    if (await hasPersonalDatabase()) {
      return Boolean(await this.checkOfflinePassword(currentUser.username.toLowerCase(), cleanPassword).catch(() => null));
    }
    const res = await fetch('/api/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: currentUser.username, password: cleanPassword })
    });
    return res.ok;
  }

  async logout() {
    try {
      if (getDatabaseMode() === 'online') await apiRequest('/api/logout', { method: 'POST' });
    } catch (_) {}
    clearResourceMemoryCache();
    this.currentUser = null;
    this.clearAllCaches();
    if (typeof window !== 'undefined') {
      window.location.hash = '';
    }
    this.notify(null);
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  notify(user) {
    this.listeners.forEach((fn) => {
      try {
        fn(user);
      } catch (err) {
        console.error('Auth listener error:', err);
      }
    });
  }
}

export const authService = new AuthService();
