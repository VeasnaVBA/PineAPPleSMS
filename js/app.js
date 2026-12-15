/**
 * Main Application Bootstrapper
 * Coordinates theme, authentication lifecycle (/api/me),
 * and authenticated application shell.
 */
import { themeService } from './services/themeService.js';
import { fontService } from './services/fontService.js';
import { i18n } from './i18n/i18n.js';
import { authService } from './services/authService.js';
import { permissionService } from './services/permissionService.js';
import { WorkspaceSetupService } from './services/workspaceSetupService.js';
import { Sidebar } from './components/sidebar.js?v=3.1.41';
import { Topbar } from './components/topbar.js?v=3.0.88';
import { Router } from './router.js?v=3.2.11';
import { LoginPage } from './pages/login.js';
import { stopResourcePolling, preloadWorkspaceBootstrap } from './services/resourceService.js';

class SchoolApp {
  constructor() {
    this.sidebar = null;
    this.topbar = null;
    this.router = null;
    this.loginPage = null;
  }

  async init() {
    console.log('Initializing SmartSchool Management System...');

    // Listen to Auth changes
    authService.subscribe(async (user) => {
      if (user) {
        await this.loadUserPreferences();
        await this.showAppShell();
      } else {
        stopResourcePolling();
        this.sidebar = null;
        this.topbar = null;
        this.router = null;
        this.showLogin();
      }
    });

    // Show the login screen immediately. Session validation can wait on a cold
    // serverless function and Google Sheets, so it should not block first paint.
    i18n.init();
    this.showLogin();

    const user = await authService.checkSession();
    if (user && authService.getCurrentUser() === user) {
      await this.loadUserPreferences();
      if (authService.getCurrentUser() === user) {
        await this.showAppShell();
      }
    }

    console.log('SmartSchool Application ready.');
  }

  async loadUserPreferences() {
    try {
      await preloadWorkspaceBootstrap();
      await Promise.all([
        permissionService.load().catch(() => {}),
        themeService.init().catch(() => {}),
        fontService.init().catch(() => {}),
        i18n.init().catch(() => {})
      ]);
    } catch (err) {
      console.warn('Could not load user preferences:', err);
    }
  }

  showLogin() {
    const appShell = document.getElementById('app');
    const loginContainer = document.getElementById('login-container');

    if (appShell) appShell.classList.add('hidden');
    if (loginContainer) {
      loginContainer.classList.remove('hidden');
      this.loginPage = new LoginPage('login-container', async () => {
        await this.loadUserPreferences();
        await this.showAppShell();
      });
      this.loginPage.render();
    }
    this.hideStartupLoader();
  }

  hideStartupLoader() {
    document.getElementById('app-startup-loader')?.classList.add('is-hidden');
  }

  async showAppShell() {
    const appShell = document.getElementById('app');
    const loginContainer = document.getElementById('login-container');

    if (loginContainer) loginContainer.classList.add('hidden');
    if (appShell) appShell.classList.remove('hidden');

    const currentUser = authService.getCurrentUser();
    let defaultRoute = 'dashboard';
    if (currentUser?.role === 'ADMIN') {
      defaultRoute = 'users';
    } else if (currentUser?.role === 'OFFICER') {
      defaultRoute = 'teachers';
    }

    let targetRoute = defaultRoute;
    const currentHash = window.location.hash.replace('#', '').trim();

    if (currentUser?.role === 'ADMIN') {
      if (currentHash === 'users' || currentHash === 'settings' || currentHash === 'download-data') {
        targetRoute = currentHash;
      } else {
        targetRoute = 'users';
      }
    } else if (currentUser?.role === 'OFFICER') {
      if (currentHash && authService.canAccessRoute(currentHash)) {
        targetRoute = currentHash;
      } else {
        targetRoute = 'teachers';
      }
    } else if (currentUser) {
      const setup = await WorkspaceSetupService.getSetupStatus();
      if (!setup.isComplete && !WorkspaceSetupService.isSetupAllowedRoute(currentHash)) {
        targetRoute = setup.firstIncompleteRoute || 'schools';
      } else if (currentHash && authService.canAccessRoute(currentHash)) {
        targetRoute = currentHash;
      } else {
        targetRoute = defaultRoute;
      }
    }

    if (window.location.hash !== `#${targetRoute}`) {
      window.location.hash = `#${targetRoute}`;
    }

    if (!this.sidebar) {
      this.sidebar = new Sidebar('sidebar-container');
      this.sidebar.init(targetRoute);

      this.topbar = new Topbar('topbar-container', this.sidebar);
      this.topbar.init();

      this.router = new Router('page-content-container', this.sidebar);
      this.router.init();
      window.router = this.router;
    } else {
      window.router = this.router;
      this.sidebar.render();
      this.topbar?.render();
      if (!this.router.currentRoute || (currentHash && this.router.currentRoute !== currentHash)) {
        this.router?.handleRoute();
      }
    }

    // The initial route has already replaced the page area with its own loader.
    this.hideStartupLoader();
  }
}

function bootstrap() {
  const app = new SchoolApp();
  app.init().catch((err) => {
    console.error('Fatal initialization error:', err);
    app.showLogin();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
