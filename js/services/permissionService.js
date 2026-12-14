/**
 * Centralized Permission Service
 * Manages role-based sidebar menus and granular capabilities.
 * Persists customized settings in IndexedDB (settings store).
 */
import { db, getDatabaseMode } from '../database/db.js';

export const MENU_KEYS = [
  'dashboard',
  'registration',
  'promotion',
  'schools',
  'classes',
  'teachers',
  'subjects',
  'students',
  'attendance',
  'scores',
  'reports',
  'settings'
];

/**
 * Dedicated Menu Keys for the OFFICER role
 * Currently strictly requested: Teacher Management ('teachers')
 */
export const OFFICER_MENU_KEYS = [
  'teachers',
  'students',
  'classes',
  'settings'
];

export const GRANULAR_PERMISSIONS = [
  'schools.view',
  'schools.create',
  'schools.edit',
  'schools.delete',
  'registration.view',
  'registration.import',
  'registration.verify',
  'registration.approve',
  'registration.delete',
  'promotion.view',
  'promotion.execute',
  'students.view',
  'students.create',
  'students.edit',
  'students.delete',
  'teachers.view',
  'teachers.create',
  'teachers.edit',
  'teachers.delete',
  'classes.view',
  'classes.create',
  'classes.edit',
  'classes.delete',
  'subjects.view',
  'subjects.create',
  'subjects.edit',
  'subjects.delete',
  'attendance.view',
  'attendance.create',
  'attendance.edit',
  'attendance.delete',
  'scores.view',
  'scores.create',
  'scores.edit',
  'scores.delete',
  'reports.view',
  'reports.export',
  'reports.print'
];

export const DEFAULT_ROLE_PERMISSIONS = {
  ADMIN: {
    dashboard: false,
    schools: false,
    registration: false,
    promotion: false,
    students: false,
    teachers: false,
    classes: false,
    subjects: false,
    attendance: false,
    scores: false,
    reports: false,
    settings: true,
    users: true,
    'download-data': true
  },
  DIRECTOR: {
    dashboard: true,
    schools: true,
    registration: true,
    promotion: true,
    students: true,
    teachers: true,
    classes: true,
    subjects: true,
    attendance: true,
    scores: true,
    reports: true,
    settings: true,
    users: false,
    'download-data': false
  },
  TEACHER: {
    dashboard: true,
    schools: true,
    registration: false,
    promotion: false,
    students: true,
    teachers: true,
    classes: true,
    subjects: true,
    attendance: true,
    scores: true,
    reports: true,
    settings: false,
    users: false,
    'download-data': false
  },
  OFFICER: {
    teachers: true,
    students: true,
    classes: true,
    settings: true
  }
};

class PermissionService {
  constructor() {
    this.customPermissions = null;
    this.listeners = [];
  }

  /**
   * Load stored permissions from database
   */
  async load() {
    let cachedPermissions = null;
    try {
      const cached = localStorage.getItem('role_permissions_cache');
      if (cached) cachedPermissions = JSON.parse(cached);
    } catch (_) {}

    if (cachedPermissions) {
      this.customPermissions = cachedPermissions;
      this.refreshCachedPermissions();
      return this.customPermissions;
    }

    if (getDatabaseMode() === 'offline') {
      const record = await db.get('settings', 'role_permissions').catch(() => null);
      this.customPermissions = record?.value || JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
      try { localStorage.setItem('role_permissions_cache', JSON.stringify(this.customPermissions)); } catch (_) {}
      return this.customPermissions;
    }

    try {
      // The admin manages menu permissions centrally, including for teachers with their own Sheet.
      let record = null;
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch('/api/settings?key=role_permissions', {
            cache: 'no-store',
            credentials: 'include'
          });
          if (!response.ok) throw new Error(`Permission lookup failed (HTTP ${response.status})`);
          ({ data: record } = await response.json());
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
      if (lastError) throw lastError;
      if (record && record.value) {
        this.customPermissions = record.value;
        try { localStorage.setItem('role_permissions_cache', JSON.stringify(record.value)); } catch (_) {}
        if (this.customPermissions.TEACHER) {
          if (!this.customPermissions.TEACHER.schools) this.customPermissions.TEACHER.schools = true;
          if (!this.customPermissions.TEACHER.teachers) this.customPermissions.TEACHER.teachers = true;
          if (!this.customPermissions.TEACHER.classes) this.customPermissions.TEACHER.classes = true;
          if (!this.customPermissions.TEACHER.dashboard) this.customPermissions.TEACHER.dashboard = true;
        }
        if (this.customPermissions.DIRECTOR) {
          if (!this.customPermissions.DIRECTOR.schools) this.customPermissions.DIRECTOR.schools = true;
          if (!this.customPermissions.DIRECTOR.teachers) this.customPermissions.DIRECTOR.teachers = true;
          if (!this.customPermissions.DIRECTOR.classes) this.customPermissions.DIRECTOR.classes = true;
          if (!this.customPermissions.DIRECTOR.dashboard) this.customPermissions.DIRECTOR.dashboard = true;
        }
        if (this.customPermissions.OFFICER) {
          if (this.customPermissions.OFFICER.teachers === undefined) this.customPermissions.OFFICER.teachers = true;
          if (this.customPermissions.OFFICER.students === undefined || this.customPermissions.OFFICER.students === false) this.customPermissions.OFFICER.students = true;
          if (this.customPermissions.OFFICER.classes === undefined || this.customPermissions.OFFICER.classes === false) this.customPermissions.OFFICER.classes = true;
          if (this.customPermissions.OFFICER.settings === undefined) this.customPermissions.OFFICER.settings = true;
        } else {
          this.customPermissions.OFFICER = { teachers: true, students: true, classes: true, settings: true };
        }
      } else {
        this.customPermissions = JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
        try { localStorage.removeItem('role_permissions_cache'); } catch (_) {}
      }
    } catch (err) {
      console.warn('Could not load permissions from DB, using defaults:', err);
      this.customPermissions = cachedPermissions || JSON.parse(JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
    }
    return this.customPermissions;
  }

  async refreshCachedPermissions() {
    try {
      const response = await fetch('/api/settings?key=role_permissions', {
        cache: 'no-store',
        credentials: 'include'
      });
      if (!response.ok) return;
      const { data: record } = await response.json();
      if (!record?.value) return;
      const changed = JSON.stringify(this.customPermissions) !== JSON.stringify(record.value);
      this.customPermissions = record.value;
      try { localStorage.setItem('role_permissions_cache', JSON.stringify(record.value)); } catch (_) {}
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app:refresh-data'));
      }
    } catch (err) {
      console.warn('Could not refresh role permissions:', err);
    }
  }

  /**
   * Get all permissions for DIRECTOR, TEACHER, and OFFICER
   */
  async getAll() {
    if (!this.customPermissions) {
      await this.load();
    }
    return {
      DIRECTOR: { ...DEFAULT_ROLE_PERMISSIONS.DIRECTOR, ...(this.customPermissions?.DIRECTOR || {}) },
      TEACHER: { ...DEFAULT_ROLE_PERMISSIONS.TEACHER, ...(this.customPermissions?.TEACHER || {}) },
      OFFICER: { ...DEFAULT_ROLE_PERMISSIONS.OFFICER, ...(this.customPermissions?.OFFICER || {}) }
    };
  }

  /**
   * Get permissions for a specific role
   */
  async getForRole(role) {
    if (role === 'ADMIN') {
      const adminPerms = {};
      MENU_KEYS.forEach(k => { adminPerms[k] = false; });
      adminPerms['settings'] = true;
      adminPerms['users'] = true;
      return adminPerms;
    }
    const all = await this.getAll();
    return all[role] || {};
  }

  /**
   * Synchronous check using in-memory cache
   */
  canRoleAccessRoute(role, rawRouteKey) {
    if (!role) return false;
    const cleanRole = (role || '').trim().toUpperCase();
    const [routeKey] = String(rawRouteKey || '').trim().replace(/^#/, '').split('?');
    // Admin has access strictly to User Accounts, System Settings, and Download Data
    if (role === 'ADMIN') {
      return routeKey === 'users' || routeKey === 'settings' || routeKey === 'download-data';
    }

    // Only Admin can access users and download data management
    if (routeKey === 'users' || routeKey === 'download-data') {
      return false;
    }

    // Registration queue and Promotion are strictly for DIRECTOR; forbidden for TEACHER and ADMIN
    if (routeKey === 'registration' || routeKey === 'promotion') {
      return role === 'DIRECTOR';
    }

    // Teachers and Directors always have access to core setup and operational modules
    if ((role === 'TEACHER' || role === 'DIRECTOR') &&
        (routeKey === 'schools' || routeKey === 'teachers' || routeKey === 'classes' || routeKey === 'dashboard')) {
      return true;
    }

    // Officer role routing guard (strictly requested menus only)
    if (cleanRole === 'OFFICER') {
      const officerPerms = {
        ...(DEFAULT_ROLE_PERMISSIONS.OFFICER || {}),
        ...(this.customPermissions?.OFFICER || {})
      };
      if (routeKey === 'teachers') {
        return officerPerms.teachers !== false;
      }
      if (routeKey === 'students') {
        return officerPerms.students !== false;
      }
      if (routeKey === 'classes') {
        return officerPerms.classes !== false;
      }
      if (routeKey === 'settings') {
        return officerPerms.settings !== false;
      }
      return false;
    }

    const rolePerms = {
      ...(DEFAULT_ROLE_PERMISSIONS[role] || {}),
      ...(this.customPermissions?.[role] || {})
    };
    // Ensure Teachers have access to classes module unless explicitly forbidden
    if (role === 'TEACHER' && routeKey === 'classes') {
      return rolePerms[routeKey] !== undefined ? Boolean(rolePerms[routeKey]) : true;
    }
    return Boolean(rolePerms[routeKey]);
  }

  /**
   * Granular capability check (e.g. 'students.delete', 'reports.export')
   */
  canRole(role, action) {
    if (!role) return false;
    const cleanRole = (role || '').trim().toUpperCase();
    if (role === 'ADMIN') {
      // Admin has administrative user/permission and settings capabilities strictly
      const [moduleName] = action.split('.');
      if (moduleName && moduleName !== 'users' && moduleName !== 'settings') {
        return false;
      }
      return true;
    }

    // Allow schools module management for both TEACHER and DIRECTOR
    if (action.startsWith('schools.')) {
      if (role === 'OFFICER') return false;
      return true;
    }

    if (cleanRole === 'OFFICER' && (action.startsWith('teachers.') || action.startsWith('students.') || action.startsWith('classes.'))) {
      return true;
    }

    // Check parent module first (e.g. 'students' from 'students.create')
    const [moduleName] = action.split('.');
    if (moduleName && !this.canRoleAccessRoute(role, moduleName)) {
      return false;
    }

    // Role-specific granular rules
    if (role === 'TEACHER') {
      // Teachers cannot delete records in other academic modules
      if (action.endsWith('.delete')) return false;
      // Teachers can view, create, and edit their single classroom, but cannot delete
      if (action === 'classes.create' || action === 'classes.edit' || action === 'classes.view') return true;
      if (action.startsWith('classes.')) return false;
      // Teachers can create and edit their single teacher profile, but not delete
      if (action === 'teachers.create' || action === 'teachers.edit' || action === 'teachers.view') return true;
      if (action.startsWith('teachers.')) return false;
    }

    return true;
  }

  /**
   * Save customized permissions for a role or all roles
   */
  async savePermissions(allPermissions, options = {}) {
    const pendingPermissions = JSON.parse(JSON.stringify(allPermissions));
    if (pendingPermissions) {
      if (!pendingPermissions.OFFICER) {
        pendingPermissions.OFFICER = { teachers: true, students: true, classes: true, settings: true };
      } else {
        if (pendingPermissions.OFFICER.teachers === undefined) pendingPermissions.OFFICER.teachers = true;
        if (pendingPermissions.OFFICER.students === undefined || pendingPermissions.OFFICER.students === false) {
          pendingPermissions.OFFICER.students = true;
        }
        if (pendingPermissions.OFFICER.classes === undefined || pendingPermissions.OFFICER.classes === false) {
          pendingPermissions.OFFICER.classes = true;
        }
        if (pendingPermissions.OFFICER.settings === undefined) {
          pendingPermissions.OFFICER.settings = true;
        }
      }
    }
    await db.put('settings', {
      key: 'role_permissions',
      value: pendingPermissions,
      updatedAt: new Date().toISOString()
    });

    this.customPermissions = pendingPermissions;
    try { localStorage.setItem('role_permissions_cache', JSON.stringify(pendingPermissions)); } catch (_) {}

    try {
      await db.put('activityLogs', {
        id: 'log-' + Date.now(),
        action: 'CHANGE_PERMISSIONS',
        details: 'Updated role sidebar menu permissions for Director and Teacher',
        timestamp: new Date().toISOString()
      });
    } catch (e) {
      console.warn('Could not write to activityLogs:', e);
    }

    this.notify();
    return this.customPermissions;
  }

  /**
   * Save customized permissions strictly for the OFFICER role
   */
  async saveOfficerPermissions(officerPermissions, options = {}) {
    if (!this.customPermissions) {
      await this.load();
    }
    const merged = {
      ...(this.customPermissions || {}),
      OFFICER: {
        ...(DEFAULT_ROLE_PERMISSIONS.OFFICER || {}),
        ...officerPermissions
      }
    };
    return await this.savePermissions(merged, options);
  }

  /**
   * Reset permissions to factory defaults
   */
  async resetDefaults() {
    return await this.savePermissions(DEFAULT_ROLE_PERMISSIONS);
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(fn => {
      try {
        fn(this.customPermissions);
      } catch (err) {
        console.error('Permission listener error:', err);
      }
    });
  }
}

export const permissionService = new PermissionService();
