/**
 * Client-side Hash Router
 * Handles navigation without page reloads, compatible with browser & Electron
 * Enforces route-level RBAC permissions (ADMIN, DIRECTOR, TEACHER)
 */
import { authService } from './services/authService.js';
import { WorkspaceSetupService } from './services/workspaceSetupService.js';
import { getIcon } from './components/icons.js';
import { i18n } from './i18n/i18n.js';
import { renderLoadingSpinner, startResourcePolling, stopResourcePolling, hasFreshResource } from './services/resourceService.js';
import { getDatabaseMode } from './database/db.js';

const routes = {
  dashboard: () => import('./pages/dashboard.js?v=3.0.99').then((module) => module.DashboardPage),
  registration: () => import('./pages/registration.js?v=3.0.99').then((module) => module.RegistrationPage),
  promotion: () => import('./pages/promotion.js?v=3.0.99').then((module) => module.PromotionPage),
  schools: () => import('./pages/schools.js?v=3.1.16').then((module) => module.SchoolsPage),
  classes: () => import('./pages/classes.js?v=3.1.38').then((module) => module.ClassesPage),
  teachers: () => import('./pages/teachers.js?v=3.1.20').then((module) => module.TeachersPage),
  officerTeachers: () => import('./pages/officerTeachers.js?v=3.2.02').then((module) => module.OfficerTeachersPage),
  subjects: () => import('./pages/subjects.js?v=3.0.99').then((module) => module.SubjectsPage),
  students: () => import('./pages/students.js?v=3.2.09').then((module) => module.StudentsPage),
  attendance: () => import('./pages/attendance.js?v=3.1.17').then((module) => module.AttendancePage),
  scores: () => import('./pages/scores.js?v=3.2.11').then((module) => module.ScoresPage),
  reports: () => import('./pages/reports.js?v=3.1.15').then((module) => module.ReportsPage),
  settings: () => import('./pages/settings.js?v=3.1.00').then((module) => module.SettingsPage),
  users: () => import('./pages/users.js?v=3.0.99').then((module) => module.UsersPage),
  'download-data': () => import('./pages/downloadData.js?v=3.1.08').then((module) => module.DownloadDataPage)
};

export class Router {
  constructor(contentContainerId, sidebar) {
    this.container = document.getElementById(contentContainerId);
    this.sidebar = sidebar;
    this.currentRoute = ''; // Empty until the first route loads so the initial page also shows its loader.
    this.currentRawHash = '';
    this._refreshDebounce = null;
    this._routeLoadId = 0;

    window.addEventListener('hashchange', () => this.handleRoute());
    
    // Re-render active route when language changes so translated text updates
    i18n.subscribe(() => {
      this.loadRoute(this.currentRoute, true);
    });

    // Debounced refresh when data changes in background, avoiding jarring flickers
    window.addEventListener('app:refresh-data', (e) => {
      const source = e.detail?.source || '';

      // 1. Never reload if active page is scores or attendance - both pages manage their own live grid
      if (this.currentRoute === 'scores' || this.currentRoute === 'attendance') {
        return;
      }

      // Ignore background startup admin sync if no visual settings changed and not on users page
      if (e.detail?.adminSync && !e.detail?.settingsUpdated && this.currentRoute !== 'users') {
        return;
      }

      // 2. Never reload if user is actively focusing/typing in any input, textarea, or editable element
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)) {
        return;
      }

      if (this._refreshDebounce) clearTimeout(this._refreshDebounce);
      this._refreshDebounce = setTimeout(() => {
        // Only refresh if no modal is currently open to avoid disrupting user interaction
        if (!document.querySelector('.dialog-overlay, [role="dialog"], #theme-color-modal-overlay')) {
          this.loadRoute(this.currentRoute, true);
        }
      }, 350);
    });
  }

  init() {
    this.handleRoute();
  }

  async handleRoute() {
    const rawHash = window.location.hash.replace('#', '').trim();
    const [baseRoute] = rawHash.split('?');

    // Replace the previous page immediately while any new route and its data load.
    if (getDatabaseMode() === 'online' && routes[baseRoute] && baseRoute !== this.currentRoute) {
      const isKm = i18n.getLocale() === 'km';
      renderLoadingSpinner(this.container, isKm ? 'កំពុងផ្ទុកទំព័រ...' : 'Loading page...');
    }

    const currentUser = authService.getCurrentUser();
    const cleanRole = (currentUser?.role || '').trim().toUpperCase();
    let defaultRoute = 'dashboard';
    if (cleanRole === 'ADMIN') {
      defaultRoute = 'users';
    } else if (cleanRole === 'OFFICER') {
      defaultRoute = (baseRoute === 'students' || baseRoute === 'classes' || baseRoute === 'settings') ? baseRoute : 'teachers';
    }
    let route = routes[baseRoute] ? baseRoute : defaultRoute;

    // Automatic redirect if user does not have permission to access this route
    if (currentUser && !authService.canAccessRoute(route)) {
      if (!WorkspaceSetupService.isSetupAllowedRoute(route)) {
        window.location.hash = `#${defaultRoute}`;
        return;
      }
    }

    // Check mandatory initial setup for Director & Teacher accounts
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'OFFICER') {
      const setup = await WorkspaceSetupService.getSetupStatus();
      if (!setup.isComplete && !WorkspaceSetupService.isSetupAllowedRoute(route)) {
        const target = setup.firstIncompleteRoute || 'schools';
        window.location.hash = `#${target}`;
        return;
      }
    }

    if (!window.location.hash || !routes[baseRoute]) {
      window.location.hash = `#${route}`;
      return;
    }
    this.loadRoute(route, false, rawHash);
  }

  async loadRoute(routeKey, force = false, rawHash = '') {
    if (!rawHash) {
      rawHash = window.location.hash.replace('#', '').trim();
    }
    const [baseRoute] = rawHash.split('?');
    const effectiveRouteKey = routeKey || baseRoute;

    const currentUser = authService.getCurrentUser();
    const cleanRole = (currentUser?.role || '').trim().toUpperCase();
    let defaultRoute = 'dashboard';
    if (cleanRole === 'ADMIN') {
      defaultRoute = 'users';
    } else if (cleanRole === 'OFFICER') {
      defaultRoute = (effectiveRouteKey === 'students' || effectiveRouteKey === 'classes' || effectiveRouteKey === 'settings') ? effectiveRouteKey : 'teachers';
    }

    // Automatic redirect if user does not have permission to access this route
    if (currentUser && !authService.canAccessRoute(effectiveRouteKey)) {
      if (!WorkspaceSetupService.isSetupAllowedRoute(effectiveRouteKey)) {
        window.location.hash = `#${defaultRoute}`;
        return;
      }
    }

    // Check mandatory initial setup for Director & Teacher accounts
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'OFFICER') {
      const setup = await WorkspaceSetupService.getSetupStatus();
      if (!setup.isComplete && !WorkspaceSetupService.isSetupAllowedRoute(effectiveRouteKey)) {
        const target = setup.firstIncompleteRoute || 'schools';
        window.location.hash = `#${target}`;
        return;
      }
    }

    let fallbackRoute = 'dashboard';
    if (cleanRole === 'ADMIN') {
      fallbackRoute = 'users';
    } else if (cleanRole === 'OFFICER') {
      fallbackRoute = ['students', 'classes', 'settings'].includes(effectiveRouteKey) ? effectiveRouteKey : 'officerTeachers';
    }
    const pageLoader = effectiveRouteKey === 'teachers' && cleanRole === 'OFFICER'
      ? routes.officerTeachers
      : routes[effectiveRouteKey] || routes[fallbackRoute];

    const hashChanged = this.currentRawHash !== rawHash;
    this.currentRawHash = rawHash;

    // Prevent jarring re-render/blink if clicking on the already active tab with identical hash
    if (!force && this.currentRoute === effectiveRouteKey && !hashChanged && this.container?.children?.length > 0) {
      this.sidebar?.setActive(effectiveRouteKey, rawHash);
      return;
    }

    this.currentRoute = effectiveRouteKey;
    const routeLoadId = ++this._routeLoadId;
    // Presentation hook for route-specific visual styles only.
    if (this.container) this.container.dataset.pageRoute = effectiveRouteKey;
    this.sidebar?.setActive(effectiveRouteKey, rawHash);

    if (!this.container) return;

    // Enforce Route-level Permission Guard (setup routes always allowed)
    if (!WorkspaceSetupService.isSetupAllowedRoute(effectiveRouteKey) && !authService.canAccessRoute(effectiveRouteKey)) {
      const isKm = i18n.getLocale() === 'km';
      let backHref = '#dashboard';
      let backLabel = isKm ? 'ត្រឡប់ទៅផ្ទាំងព័ត៌មាន' : 'Back to Dashboard';
      if (currentUser?.role === 'ADMIN') {
        backHref = '#users';
        backLabel = isKm ? 'ត្រឡប់ទៅការគ្រប់គ្រងគណនី' : 'Back to User Accounts';
      } else if (currentUser?.role === 'OFFICER') {
        backHref = '#teachers';
        backLabel = isKm ? 'ត្រឡប់ទៅគ្រប់គ្រងគ្រូបង្រៀន' : 'Back to Teacher Management';
      }

      this.container.innerHTML = `
        <div class="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center animate-fade-in">
          <div class="w-16 h-16 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center mb-4">
            ${getIcon('lock', 'w-8 h-8')}
          </div>
          <h2 class="text-2xl font-bold tracking-tight text-foreground ${isKm ? 'font-khmer' : ''}">
            ${isKm ? 'គ្មានសិទ្ធិចូលប្រើប្រាស់' : 'Access Denied'}
          </h2>
          <p class="text-xs sm:text-sm text-muted-foreground mt-2 max-w-md">
            ${isKm 
              ? 'អ្នកមិនមានសិទ្ធិចូលមើលទំព័រនេះទេ។ សូមទាក់ទងអ្នកគ្រប់គ្រងប្រព័ន្ធ។'
              : 'You do not have permission to access this page. Please contact your system administrator.'}
          </p>
          <a href="${backHref}" class="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm shadow transition-all">
            ${getIcon('arrowRight', 'w-4 h-4 rotate-180')}
            <span>${backLabel}</span>
          </a>
        </div>
      `;
      return;
    }

    try {
      const routeResourceMap = {
        schools: 'schools',
        teachers: 'teachers',
        classes: 'classes',
        subjects: 'subjects',
        students: 'students',
        attendance: 'attendance',
        scores: 'scores',
        users: 'users',
        settings: 'settings',
        registration: 'registration_queue'
      };
      const primaryResource = routeResourceMap[effectiveRouteKey];
      if (getDatabaseMode() === 'online' && !force && (!primaryResource || !hasFreshResource(primaryResource))) {
        renderLoadingSpinner(this.container);
      }
      const page = await pageLoader();
      if (routeLoadId !== this._routeLoadId) return;
      await page.render(this.container);
      if (routeLoadId !== this._routeLoadId) {
        this.loadRoute(this.currentRoute, true, this.currentRawHash);
        return;
      }
      if (getDatabaseMode() === 'online') {
        startResourcePolling(() => {
          if (this.currentRoute && this.currentRoute !== 'scores' && this.currentRoute !== 'attendance') {
            this.loadRoute(this.currentRoute, true, this.currentRawHash);
          }
        }, 60000);
      } else {
        stopResourcePolling();
      }
    } catch (err) {
      console.error(`Error rendering page [${routeKey}]:`, err);
      this.container.innerHTML = `
        <div class="p-6 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-sm">
          <h4 class="font-bold">Error loading view</h4>
          <p class="mt-1">${err.message}</p>
        </div>
      `;
    }
  }
}
