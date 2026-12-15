/**
 * System Settings & Disaster Recovery Module (Sections 21, 22, 23, 28)
 * Manages Themes, Languages, Academic Years, Full JSON Backup & Safe Restore,
 * Automatic Backup Reminders, Storage Diagnostics, and Danger Zone.
 */
import { t, i18n } from '../i18n/i18n.js';
import { themeService, PRESET_PRIMARY_COLORS } from '../services/themeService.js';
import { fontService, ENGLISH_FONTS, KHMER_FONTS, FONT_SIZES } from '../services/fontService.js';
import { authService } from '../services/authService.js';
import { SettingsService } from '../services/settingsService.js';
import { BackupService } from '../services/backupService.js';
import { SyncService } from '../services/syncService.js';
import { Modal } from '../components/modal.js';
import { ThemeColorModal } from '../components/themeColorModal.js';
import { getIcon } from '../components/icons.js';
import { toast } from '../components/toast.js';
import { db, getDatabaseMode, getLocalDatabaseName, selectLocalDatabaseFile, setDatabaseMode } from '../database/db.js';
import { syncStateManager, AUTO_SAVE_PRESETS } from '../services/syncStateManager.js';

export const SettingsPage = {
  queueSettingsSync() {
    // All settings now save directly to Google Sheets via /api/settings
  },

  async render(container) {
    this.container = container;
    const currentUser = authService.getCurrentUser();
    const currentTheme = themeService.getTheme();
    const currentColor = themeService.getPrimaryColor() ? themeService.getPrimaryColor().toLowerCase() : null;
    const currentLocale = i18n.getLocale();
    const currentEnFont = fontService.getEnglishFont();
    const currentKmFont = fontService.getKhmerFont();
    const currentFontSize = fontService.getFontSize();
    if (getDatabaseMode() === 'offline' && !await getLocalDatabaseName()) {
      container.innerHTML = `<div class="p-6 space-y-4"><h2>Reconnect your local database</h2>
        <p>Select your JSON file to grant access again, or use Google Sheets for this account.</p>
        <button class="btn-primary" data-reconnect>Choose JSON file</button>
        <button data-online>Use Google Sheets</button></div>`;
      container.querySelector('[data-reconnect]').onclick = async () => {
        try { await selectLocalDatabaseFile(); window.location.reload(); }
        catch (err) { if (err.name !== 'AbortError') toast.error(err.message); }
      };
      container.querySelector('[data-online]').onclick = () => { setDatabaseMode('online'); window.location.reload(); };
      return;
    }
    const [academicYears, activeYear] = await Promise.all([
      SettingsService.getAcademicYears(),
      SettingsService.getActiveAcademicYear()
    ]);
    const autoBackup = BackupService.getAutoBackupInterval();
    const currentAutoSaveInterval = syncStateManager.getAutoSyncInterval();
    const databaseMode = getDatabaseMode();
    const localDatabaseName = databaseMode === 'offline' ? await getLocalDatabaseName() : '';

    container.innerHTML = `
      <div class="space-y-6 max-w-4xl animate-fade-in pb-16 select-none">
        <!-- Header -->
        <div>
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">${t('settings.title')}</h1>
          <p class="text-sm text-muted-foreground mt-1">${t('settings.subtitle')}</p>
        </div>

        <!-- User Accounts & Security Card (Admin Only) -->
        ${authService.isAdmin() ? `
          <div class="p-6 rounded-xl border border-primary/25 bg-primary/5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3.5">
              <div class="p-3 rounded-xl bg-primary text-primary-foreground shadow-sm">
                ${getIcon('users', 'w-6 h-6')}
              </div>
              <div>
                <h3 class="text-base font-semibold text-foreground">${currentLocale === 'km' ? 'គ្រប់គ្រងគណនី និងសិទ្ធិអ្នកប្រើប្រាស់' : 'User Accounts & Security'}</h3>
                <p class="text-xs text-muted-foreground mt-0.5">${currentLocale === 'km' ? 'បង្កើត គ្រប់គ្រងគណនី Director, Teacher និងបែងចែកបន្ទប់រៀន' : 'Create & manage Admin, Director, and Teacher accounts and classroom assignments'}</p>
              </div>
            </div>
            <a href="#users" class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm shadow-sm transition-all whitespace-nowrap">
              <span>${currentLocale === 'km' ? 'ចូលទៅគ្រប់គ្រងគណនី' : 'Manage User Accounts'}</span>
              ${getIcon('arrowRight', 'w-4 h-4')}
            </a>
          </div>
        ` : ''}

        <!-- 1. Appearance / Theme Section -->
        <div class="appearance-panel p-6 rounded-xl border border-border bg-card shadow-sm space-y-5">
          <div>
            <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.appearance')}</h3>
            <p class="text-xs text-muted-foreground">${t('settings.appearanceDesc')}</p>
          </div>

          <div class="appearance-choices">
            <!-- Light -->
            <button data-theme-choice="light" aria-pressed="${currentTheme === 'light'}" class="theme-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentTheme === 'light' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="p-2 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  ${getIcon('sun', 'w-5 h-5')}
                </div>
                <div>
                  <p class="text-sm font-medium text-foreground">${t('settings.themeLight')}</p>
                  <p class="text-xs text-muted-foreground">${currentLocale === 'km' ? 'ផ្ទៃភ្លឺ' : 'Light background'}</p>
                </div>
              </div>
              <span class="check-icon ${currentTheme === 'light' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>

            <!-- Dark -->
            <button data-theme-choice="dark" aria-pressed="${currentTheme === 'dark'}" class="theme-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentTheme === 'dark' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="p-2 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  ${getIcon('moon', 'w-5 h-5')}
                </div>
                <div>
                  <p class="text-sm font-medium text-foreground">${t('settings.themeDark')}</p>
                  <p class="text-xs text-muted-foreground">${currentLocale === 'km' ? 'ផ្ទៃងងឹត' : 'Dark background'}</p>
                </div>
              </div>
              <span class="check-icon ${currentTheme === 'dark' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>

            <!-- Liquid Glass -->
            <button data-theme-choice="glass" aria-pressed="${currentTheme === 'glass'}" class="theme-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentTheme === 'glass' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="glass-sample">
                  
                </div>
                <div>
                  <p class="text-sm font-medium text-foreground">Liquid Glass</p>
                  <p class="text-xs text-muted-foreground">${currentLocale === 'km' ? 'ផ្ទៃកញ្ចក់ថ្លា' : 'Translucent surfaces'}</p>
                </div>
              </div>
              <span class="check-icon ${currentTheme === 'glass' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>

            <!-- System -->
            <button data-theme-choice="system" aria-pressed="${currentTheme === 'system'}" class="theme-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentTheme === 'system' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="p-2 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  ${getIcon('laptop', 'w-5 h-5')}
                </div>
                <div>
                  <p class="text-sm font-medium text-foreground">${t('settings.themeSystem')}</p>
                  <p class="text-xs text-muted-foreground">${currentLocale === 'km' ? 'តាមឧបករណ៍' : 'Follow device'}</p>
                </div>
              </div>
              <span class="check-icon ${currentTheme === 'system' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>
          </div>

          <!-- Primary Theme Color Customizer -->
          <div class="pt-4 border-t border-border/60 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 class="text-xs font-semibold text-foreground tracking-tight">${t('theme.colorTitle')}</h4>
                <p class="text-[11px] text-muted-foreground">${t('theme.colorSubtitle')}</p>
              </div>
              <button id="btn-open-theme-color-modal" type="button" class="btn-primary px-3 py-1.5 rounded-md text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer">
                ${getIcon('palette', 'w-3.5 h-3.5')}
                <span>${t('theme.openPicker')}</span>
              </button>
            </div>
            
            <div class="flex items-center gap-2 flex-wrap pt-1">
              ${PRESET_PRIMARY_COLORS.map(c => {
                const isSelected = (!currentColor && c.id === 'default') || (currentColor === c.hex.toLowerCase());
                return `
                  <button type="button"
                          class="settings-color-swatch w-9 h-9 rounded-lg flex items-center justify-center transition-all shadow-xs cursor-pointer border ${isSelected ? 'ring-2 ring-offset-2 ring-primary ring-offset-background scale-105 border-foreground' : 'border-border/60 hover:scale-105'}"
                          data-hex="${c.hex}" aria-pressed="${isSelected}" aria-label="${currentLocale === 'km' ? c.nameKm : c.name}"
                          title="${currentLocale === 'km' ? c.nameKm : c.name}"
                          style="background-color: ${c.hex};">
                    ${isSelected ? `<span class="text-white drop-shadow-md">${getIcon('check', 'w-3.5 h-3.5')}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

        </div>

        <!-- Typography / Font Settings Card -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-5">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-3">
              <div class="p-2.5 rounded-lg bg-primary/10 text-primary">
                ${getIcon('type', 'w-5 h-5')}
              </div>
              <div>
                <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.typography')}</h3>
                <p class="text-xs text-muted-foreground">${t('settings.typographyDesc')}</p>
              </div>
            </div>
            <span class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-muted text-muted-foreground border border-border">
              Offline-ready
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <!-- English Font Selector -->
            <div class="p-4 rounded-lg border border-border bg-muted/20 space-y-3">
              <div>
                <label for="select-font-en" class="block text-xs font-semibold text-foreground">${t('settings.englishFont')}</label>
                <p class="text-[11px] text-muted-foreground mt-0.5">${t('settings.englishFontDesc')}</p>
              </div>
              <select id="select-font-en" class="w-full h-10 px-3 py-2 pr-9 rounded-md border border-input bg-card text-xs font-medium text-foreground focus:ring-1 focus:ring-primary focus:outline-none transition-colors box-border shadow-xs">
                ${Object.keys(ENGLISH_FONTS).map(key => `
                  <option value="${key}" ${currentEnFont === key ? 'selected' : ''}>${ENGLISH_FONTS[key].label} ${key === 'Inter' ? '(Default)' : ''}</option>
                `).join('')}
              </select>
              <!-- Live Preview English -->
              <div class="p-3 rounded-md bg-background border border-border/80 space-y-1">
                <span class="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">${t('settings.previewEn')}</span>
                <p id="preview-font-en" class="text-sm text-foreground leading-relaxed truncate" style="font-family: ${fontService.getEnglishStack(currentEnFont)};">
                  The quick brown fox jumps over the lazy dog. 0123456789
                </p>
              </div>
            </div>

            <!-- Khmer Font Selector -->
            <div class="p-4 rounded-lg border border-border bg-muted/20 space-y-3">
              <div>
                <label for="select-font-km" class="block text-xs font-semibold text-foreground">${t('settings.khmerFont')}</label>
                <p class="text-[11px] text-muted-foreground mt-0.5">${t('settings.khmerFontDesc')}</p>
              </div>
              <select id="select-font-km" class="w-full h-10 px-3 py-2 pr-9 rounded-md border border-input bg-card text-xs font-medium text-foreground focus:ring-1 focus:ring-primary focus:outline-none transition-colors box-border shadow-xs">
                ${Object.keys(KHMER_FONTS).map(key => `
                  <option value="${key}" ${currentKmFont === key ? 'selected' : ''}>${KHMER_FONTS[key].label} ${key === 'Kantumruy Pro' ? '(Default)' : ''}</option>
                `).join('')}
              </select>
              <!-- Live Preview Khmer -->
              <div class="p-3 rounded-md bg-background border border-border/80 space-y-1">
                <span class="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">${t('settings.previewKm')}</span>
                <p id="preview-font-km" class="text-sm text-foreground leading-relaxed truncate" style="font-family: ${fontService.getKhmerStack(currentKmFont)};">
                  ប្រព័ន្ធគ្រប់គ្រងសាលារៀន ស្មាតស្គូល ២០២៤–២០២៥ (០១២៣៤៥៦៧៨៩)
                </p>
              </div>
            </div>
          </div>

          <!-- Global Font Size / Root Scaling Section -->
          <div class="pt-3 border-t border-border space-y-3">
            <div>
              <div class="flex items-center justify-between">
                <label class="block text-xs font-semibold text-foreground">${t('settings.fontSize')}</label>
                <span id="font-size-badge" class="px-2 py-0.5 text-[11px] font-mono font-medium rounded bg-primary/10 text-primary border border-primary/20">
                  ${FONT_SIZES[currentFontSize]?.size || '16px'} (${FONT_SIZES[currentFontSize]?.percent || '100%'})
                </span>
              </div>
              <p class="text-[11px] text-muted-foreground mt-0.5">${t('settings.fontSizeDesc')}</p>
            </div>

            <!-- Segmented Font Size Radio/Buttons matching shadcn/ui -->
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              ${Object.keys(FONT_SIZES).map(key => {
                const opt = FONT_SIZES[key];
                const isSelected = currentFontSize === key;
                return `
                  <button type="button"
                    data-font-size-choice="${key}"
                    class="font-size-choice-btn flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all ${
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary text-primary font-semibold'
                        : 'border-border hover:bg-muted/50 text-foreground'
                    }">
                    <span class="text-xs ${isSelected ? 'font-bold' : 'font-medium'}">
                      ${currentLocale === 'km' ? opt.labelKm : opt.labelEn}
                    </span>
                    <span class="text-[10px] text-muted-foreground mt-0.5 font-mono">
                      ${opt.size} (${opt.percent})
                    </span>
                  </button>
                `;
              }).join('')}
            </div>

            <!-- Real-time Live Scaled Preview Box -->
            <div class="p-4 rounded-lg bg-background border border-border/80 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
                  ${currentLocale === 'km' ? 'គំរូអក្សរផ្ទាល់ពេលផ្លាស់ប្តូរទំហំ (Live Preview)' : 'Live Typography Scaling Preview'}
                </span>
                <span class="text-[10px] text-muted-foreground font-mono" id="preview-current-scale-label">
                  Root: ${FONT_SIZES[currentFontSize]?.size || '16px'}
                </span>
              </div>
              <div id="font-size-live-preview" class="space-y-1.5 transition-all duration-150">
                <p id="live-preview-en" class="text-foreground leading-normal font-sans" style="font-size: ${FONT_SIZES[currentFontSize]?.size || '16px'}; font-family: ${fontService.getEnglishStack(currentEnFont)};">
                  ${t('settings.fontSizePreviewEn')}
                </p>
                <p id="live-preview-km" class="text-foreground leading-relaxed font-khmer" style="font-size: ${FONT_SIZES[currentFontSize]?.size || '16px'}; font-family: ${fontService.getKhmerStack(currentKmFont)};">
                  ${t('settings.fontSizePreviewKm')}
                </p>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. Language Selection -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-4">
          <div>
            <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.languageTitle')}</h3>
            <p class="text-xs text-muted-foreground">${t('settings.languageDesc')}</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <!-- Khmer -->
            <button data-lang-choice="km" class="lang-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentLocale === 'km' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                  ខ្មែរ
                </div>
                <div>
                  <p class="text-sm font-semibold font-khmer text-foreground">ភាសាខ្មែរ (Khmer)</p>
                  <p class="text-xs text-muted-foreground">Local national language</p>
                </div>
              </div>
              <span class="check-icon ${currentLocale === 'km' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>

            <!-- English -->
            <button data-lang-choice="en" class="lang-choice-btn flex items-center justify-between p-4 rounded-lg border text-left transition-all ${currentLocale === 'en' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                  EN
                </div>
                <div>
                  <p class="text-sm font-semibold text-foreground">English</p>
                  <p class="text-xs text-muted-foreground">International format</p>
                </div>
              </div>
              <span class="check-icon ${currentLocale === 'en' ? 'text-primary' : 'hidden'}">${getIcon('check', 'w-4 h-4')}</span>
            </button>
          </div>
        </div>

        <!-- 3. Academic Year Management -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.academicYearTitle')}</h3>
                ${authService.isTeacher() ? `
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20">
                    ${currentLocale === 'km' ? 'អតិបរមា ១ ឆ្នាំសិក្សា' : 'Max 1 study year'}
                  </span>
                ` : ''}
              </div>
              <p class="text-xs text-muted-foreground">${t('settings.academicYearDesc')}</p>
            </div>
            ${(!authService.isTeacher() || academicYears.length === 0) ? `
              <button id="btn-add-ay" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium shadow-sm hover:bg-primary/90 transition-colors self-start sm:self-auto cursor-pointer">
                ${getIcon('plus', 'w-3.5 h-3.5')}
                <span>${t('settings.addAcademicYear')}</span>
              </button>
            ` : `
              <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-muted-foreground text-xs font-medium self-start sm:self-auto" title="${t('settings.teacherOnlyOneYearNotice')}">
                ${getIcon('info', 'w-3.5 h-3.5 text-primary')}
                <span>${currentLocale === 'km' ? 'កំណត់ត្រឹម ១ ឆ្នាំសិក្សា' : 'Limited to 1 year'}</span>
              </div>
            `}
          </div>

          <div class="space-y-2 pt-1">
            ${academicYears.map(ay => {
              const normDash = (str) => String(str || '').replace(/[–—−]/g, '-').trim().toLowerCase();
              const isActive = (ay.isActive === true) || (normDash(ay.name) === normDash(activeYear)) || (ay.id === activeYear);
              const canDelete = !authService.isTeacher() && academicYears.length > 1;

              return `
                <div class="p-3.5 rounded-lg border border-border flex items-center justify-between ${isActive ? 'bg-primary/5 border-primary/40' : 'bg-card'}">
                  <div class="flex items-center gap-3">
                    <span class="text-primary">${getIcon('calendar', 'w-4 h-4')}</span>
                    <div>
                      <p class="text-sm font-bold text-foreground font-mono">${ay.name}</p>
                      <span class="text-[11px] text-muted-foreground">${ay.startDate ? `${ay.startDate} to ${ay.endDate}` : 'Full Session'}</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2">
                    <!-- Edit Button -->
                    <button type="button" class="btn-edit-ay p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer" data-id="${ay.id || ''}" data-name="${ay.name}" data-start="${ay.startDate || ''}" data-end="${ay.endDate || ''}" title="${t('settings.editAcademicYear')}">
                      ${getIcon('edit', 'w-4 h-4')}
                    </button>
                    ${isActive ? `
                      <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        ${currentLocale === 'km' ? 'សកម្ម' : 'Active'}
                      </span>
                    ` : `
                      <button type="button" class="btn-set-active-ay px-3 py-1 rounded text-xs font-medium border border-border hover:bg-muted text-foreground transition-colors cursor-pointer" data-id="${ay.id || ''}" data-year="${ay.name}">
                        ${currentLocale === 'km' ? 'កំណត់ជាសកម្ម' : 'Set Active'}
                      </button>
                    `}
                    ${canDelete ? `
                      <button type="button" class="btn-delete-ay p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer" data-id="${ay.id || ay.name}" data-name="${ay.name}" title="${t('settings.removeAcademicYear')}">
                        ${getIcon('trash', 'w-4 h-4')}
                      </button>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Offline Data Synchronization & Distribution Hub -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <div class="p-1.5 rounded-md bg-primary/10 text-primary">
                  ${getIcon('rotateCw', 'w-4 h-4')}
                </div>
                <h3 class="text-base font-semibold text-foreground tracking-tight">${t('sync.title')}</h3>
              </div>
              <p class="text-xs text-muted-foreground mt-1">${t('sync.subtitle')}</p>
            </div>
            <button id="btn-settings-open-sync" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold shadow-xs hover:bg-primary/90 transition-colors self-start sm:self-auto cursor-pointer">
              ${getIcon('rotateCw', 'w-3.5 h-3.5')}
              <span>${t('sync.btnLabel')}</span>
            </button>
          </div>

          <div class="p-4 rounded-lg bg-muted/40 border border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="font-medium text-foreground">${currentLocale === 'km' ? 'តួនាទីបច្ចុប្បន្ន' : 'Current Role'}:</span>
                <span class="px-2 py-0.5 rounded-full font-semibold ${currentUser?.role === 'ADMIN' ? 'bg-destructive/10 text-destructive border border-destructive/20' : currentUser?.role === 'DIRECTOR' ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20' : currentUser?.role === 'OFFICER' ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20' : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'}">${currentUser?.role || 'Guest'}</span>
              </div>
              ${currentUser?.role === 'TEACHER' ? `
                <p class="text-muted-foreground">${t('sync.assignedClass')}: <span class="font-bold text-foreground">${currentUser.classId || currentUser.assignedClassId || 'Not Assigned'}</span></p>
              ` : ''}
              ${currentUser?.role === 'OFFICER' ? `
                <p class="text-muted-foreground">${currentLocale === 'km' ? 'គណនីមន្ត្រីការិយាល័យ (Office Staff Account)' : 'Office Staff Account'}</p>
              ` : ''}
              ${currentUser?.role === 'DIRECTOR' ? `
                <p class="text-muted-foreground">${currentLocale === 'km' ? 'ស្ថានីយ៍មេគ្រប់គ្រងសាលារៀន (Director Master Node)' : 'Director Master School Node'}</p>
              ` : ''}
              ${currentUser?.role === 'ADMIN' ? `
                <p class="text-muted-foreground">${currentLocale === 'km' ? 'បង្កើតកញ្ចប់ទិន្នន័យ (.schoolpkg) តាមរយៈទំព័រ គ្រប់គ្រងគណនី (Users)' : 'Generate config packages via the User Accounts management tab'}</p>
              ` : ''}
            </div>

            ${currentUser?.role === 'TEACHER' && (currentUser.classId || currentUser.assignedClassId) ? `
              <button id="btn-settings-export-return" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-input bg-background hover:bg-accent text-foreground font-medium text-xs shadow-xs transition-colors cursor-pointer">
                ${getIcon('download', 'w-3.5 h-3.5 text-primary')}
                <span>${t('sync.exportReturnPkg')}</span>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Admin Central Data Sheet (Master Cloud Sync for Settings, Accounts, Passwords & Roles) -->
        ${!authService.isOfficer() ? `
        <div class="p-6 rounded-xl border border-primary/30 bg-primary/5 shadow-sm space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <div class="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  ${getIcon('fileSpreadsheet', 'w-4 h-4')}
                </div>
                <h3 class="text-base font-semibold text-foreground tracking-tight">${currentLocale === 'km' ? 'Google Sheets API (Vercel Serverless)' : 'Google Sheets API (Vercel Serverless)'}</h3>
              </div>
              <p class="text-xs text-muted-foreground mt-1">${currentLocale === 'km' ? 'ទិន្នន័យទាំងអស់ត្រូវបានរក្សាទុក និងផ្ទុកដោយផ្ទាល់ពី Google Sheets តាមរយៈ /api/*' : 'All modules read and write directly to Google Sheets via /api/* with no local cache.'}</p>
            </div>
          </div>
        </div>
        ` : ''}

        <!-- Database mode -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-4">
          <div>
            <h3 class="text-base font-semibold text-foreground tracking-tight">Database</h3>
            <p class="text-xs text-muted-foreground mt-1">Choose where this app reads and saves its data. Local changes are written directly to the selected JSON file.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button id="btn-database-online" type="button" aria-pressed="${databaseMode === 'online'}" class="p-4 rounded-lg border text-left transition-colors ${databaseMode === 'online' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <span class="block text-sm font-semibold text-foreground">Online · Google Sheets</span>
              <span class="block text-xs text-muted-foreground mt-1">Use the connected Google Sheets database.</span>
            </button>
            <button id="btn-database-offline" type="button" aria-pressed="${databaseMode === 'offline'}" class="p-4 rounded-lg border text-left transition-colors ${databaseMode === 'offline' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'}">
              <span class="block text-sm font-semibold text-foreground">Offline · JSON file</span>
              <span class="block text-xs text-muted-foreground mt-1">Use a file on this device. Updates save to that file.</span>
            </button>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-3">
            <button id="download-personal-db" type="button" class="btn-primary px-4 py-2 rounded-lg text-sm" ${databaseMode === 'offline' ? 'disabled' : ''}>
              ${currentLocale === 'km' ? 'ទាញយកមូលដ្ឋានទិន្នន័យផ្ទាល់ខ្លួន (JSON)' : 'Download my offline database (JSON)'}
            </button>
            <button id="btn-select-local-database" type="button" class="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted/70 text-xs sm:text-sm font-medium transition-colors">
              ${getIcon('folder', 'w-4 h-4')}<span>${localDatabaseName ? 'Choose another database file' : 'Choose local database file'}</span>
            </button>
            <span class="text-xs text-muted-foreground" id="local-database-status">${localDatabaseName ? `Selected: ${localDatabaseName}` : 'No local database file selected.'}</span>
          </div>
          <p class="text-[11px] text-muted-foreground">Download your personal database while online. Open it here or on the sign-in page to use your offline account.</p>
        </div>

        <!-- Google Sheets Direct API Status -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-2">
          <div class="flex items-center gap-2">
            <div class="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              ${getIcon('cloudUpload', 'w-4 h-4')}
            </div>
            <h3 class="text-base font-semibold text-foreground tracking-tight">${currentLocale === 'km' ? 'ស្ថានភាព Google Sheets' : 'Google Sheets Connection'}</h3>
          </div>
          <p class="text-xs text-muted-foreground">${currentLocale === 'km' ? 'រាល់ការកែប្រែទាំងអស់ត្រូវបានរក្សាទុកដោយផ្ទាល់ទៅ Google Sheets។' : 'All changes are saved directly to Google Sheets as the single source of truth.'}</p>
        </div>

        <!-- 4. JSON Backup & Disaster Recovery (Sections 21, 22, 23) -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-5">
          <div>
            <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.backupTitle')}</h3>
            <p class="text-xs text-muted-foreground mt-0.5">${t('settings.backupDesc')}</p>
          </div>

          <!-- Backup & Restore Buttons -->
          <div class="flex items-center gap-3 flex-wrap pt-1">
            <button id="btn-export-full-db" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs sm:text-sm font-medium shadow-sm hover:bg-primary/90 transition-colors">
              ${getIcon('download', 'w-4 h-4')}
              <span>${t('settings.exportFullDb')}</span>
            </button>

            <button id="btn-trigger-restore" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted/70 text-xs sm:text-sm font-medium transition-colors">
              ${getIcon('upload', 'w-4 h-4')}
              <span>${t('settings.restoreDb')}</span>
            </button>
            <input type="file" id="restore-file-input" accept=".json" class="hidden" />
          </div>

          <!-- Automatic Backup Reminder Selector -->
          <div class="pt-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p class="text-xs font-semibold text-foreground">${t('settings.autoBackupTitle')}</p>
              <p class="text-[11px] text-muted-foreground">${t('settings.autoBackupDesc')}</p>
            </div>
            <select id="select-auto-backup" class="h-9 px-3 py-1.5 pr-8 rounded-md border border-input bg-card text-xs text-foreground focus:ring-1 focus:ring-ring box-border shadow-xs">
              <option value="off" ${autoBackup === 'off' ? 'selected' : ''}>${t('settings.autoBackupOff')}</option>
              <option value="daily" ${autoBackup === 'daily' ? 'selected' : ''}>${t('settings.autoBackupDaily')}</option>
              <option value="weekly" ${autoBackup === 'weekly' ? 'selected' : ''}>${t('settings.autoBackupWeekly')}</option>
            </select>
          </div>
        </div>

        <!-- 5. Database Diagnostics & Danger Zone (Section 28) -->
        <div class="p-6 rounded-xl border border-border bg-card shadow-sm space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-base font-semibold text-foreground tracking-tight">${t('settings.databaseInfo')}</h3>
              <p class="text-xs text-muted-foreground">${t('settings.databaseInfoDesc')}</p>
            </div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
              IndexedDB Storage
            </span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div class="p-3 rounded-lg bg-muted/40 border border-border/60">
              <span class="text-[11px] text-muted-foreground uppercase font-medium tracking-wider">${t('settings.studentsCount')}</span>
              <p class="text-xl font-bold text-foreground mt-1" data-db-count="students">—</p>
            </div>
            <div class="p-3 rounded-lg bg-muted/40 border border-border/60">
              <span class="text-[11px] text-muted-foreground uppercase font-medium tracking-wider">${t('settings.teachersCount')}</span>
              <p class="text-xl font-bold text-foreground mt-1" data-db-count="teachers">—</p>
            </div>
            <div class="p-3 rounded-lg bg-muted/40 border border-border/60">
              <span class="text-[11px] text-muted-foreground uppercase font-medium tracking-wider">${t('settings.classesCount')}</span>
              <p class="text-xl font-bold text-foreground mt-1" data-db-count="classes">—</p>
            </div>
            <div class="p-3 rounded-lg bg-muted/40 border border-border/60">
              <span class="text-[11px] text-muted-foreground uppercase font-medium tracking-wider">Attendance Logs</span>
              <p class="text-xl font-bold text-foreground mt-1" data-db-count="attendance">—</p>
            </div>
          </div>

          <!-- Danger Zone -->
          <div class="mt-6 pt-5 border-t border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-destructive/5 p-4 rounded-lg border border-destructive/20">
            <div>
              <h4 class="text-xs font-bold text-destructive uppercase tracking-wider">${t('settings.dangerZone')}</h4>
              <p class="text-xs text-muted-foreground mt-0.5">${t('settings.dangerZoneDesc')}</p>
            </div>
            <div class="flex items-center gap-2 flex-wrap self-start sm:self-auto">
              ${authService.isAdmin() ? `
                <button id="btn-settings-admin-reset" type="button" class="px-3.5 py-2 rounded-lg border border-destructive/40 bg-card hover:bg-destructive/10 text-destructive text-xs font-semibold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5">
                  ${getIcon('rotateCcw', 'w-3.5 h-3.5 text-destructive')}
                  <span>${currentLocale === 'km' ? 'កំណត់គណនី/កម្មវិធីឡើងវិញ' : 'Reset Accounts / App'}</span>
                </button>
              ` : ''}
              <button id="btn-clear-db" class="px-3.5 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold shadow hover:bg-destructive/90 transition-colors">
                ${t('settings.clearDbBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents(container);

    const loadDatabaseCounts = async () => {
      if (this.container !== container || !container.isConnected || container.dataset.pageRoute !== 'settings') return;
      try {
        const dbInfo = await SettingsService.getDatabaseInfo();
        if (this.container !== container || !container.isConnected || container.dataset.pageRoute !== 'settings') return;
        for (const [name, count] of Object.entries(dbInfo.counts)) {
          const countElement = container.querySelector(`[data-db-count="${name}"]`);
          if (countElement) countElement.textContent = String(count);
        }
      } catch (err) {
        console.warn('Could not load database counts:', err);
      }
    };
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadDatabaseCounts, { timeout: 1800 });
    } else {
      window.setTimeout(loadDatabaseCounts, 600);
    }
  },

  bindEvents(container) {
    const currentLocale = i18n.getLocale();

    // Theme choices
    container.querySelectorAll('.theme-choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const theme = btn.getAttribute('data-theme-choice');
        themeService.setTheme(theme);
        this.queueSettingsSync();
        this.render(container);
        toast.success(theme === 'glass' ? (currentLocale === 'km' ? 'បានប្តូរទៅ Liquid Glass' : 'Switched to Liquid Glass') : `Theme updated to ${theme}`);
      });
    });

    // Theme Color Swatches & Modal Trigger inside Settings
    container.querySelector('#btn-open-theme-color-modal')?.addEventListener('click', () => {
      ThemeColorModal.open();
    });

    container.querySelectorAll('.settings-color-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        const hex = btn.getAttribute('data-hex');
        themeService.setPrimaryColor(hex);
        this.queueSettingsSync();
        this.render(container);
        toast.success(currentLocale === 'km' ? 'បានផ្លាស់ប្តូរពណ៌ចម្បងដោយជោគជ័យ' : 'Theme color updated');
      });
    });

    // Language choices
    container.querySelectorAll('.lang-choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = btn.getAttribute('data-lang-choice');
        i18n.setLocale(lang);
        this.queueSettingsSync();
        this.render(container);
        toast.success(lang === 'km' ? 'ភាសាត្រូវបានផ្លាស់ប្តូរទៅ ភាសាខ្មែរ' : 'Language changed to English');
      });
    });

    // English Font selector
    const selectFontEn = container.querySelector('#select-font-en');
    const previewFontEn = container.querySelector('#preview-font-en');
    selectFontEn?.addEventListener('change', (e) => {
      const selected = e.target.value;
      fontService.setEnglishFont(selected);
      this.queueSettingsSync();
      if (previewFontEn) {
        previewFontEn.style.fontFamily = fontService.getEnglishStack(selected);
      }
      toast.success(t('settings.fontSavedSuccess'));
    });

    // Khmer Font selector
    const selectFontKm = container.querySelector('#select-font-km');
    const previewFontKm = container.querySelector('#preview-font-km');
    const livePreviewKm = container.querySelector('#live-preview-km');
    const livePreviewEn = container.querySelector('#live-preview-en');
    selectFontKm?.addEventListener('change', (e) => {
      const selected = e.target.value;
      fontService.setKhmerFont(selected);
      this.queueSettingsSync();
      if (previewFontKm) {
        previewFontKm.style.fontFamily = fontService.getKhmerStack(selected);
      }
      if (livePreviewKm) {
        livePreviewKm.style.fontFamily = fontService.getKhmerStack(selected);
      }
      toast.success(t('settings.fontSavedSuccess'));
    });

    selectFontEn?.addEventListener('change', (e) => {
      const selected = e.target.value;
      if (livePreviewEn) {
        livePreviewEn.style.fontFamily = fontService.getEnglishStack(selected);
      }
    });

    // Font Size selector choices
    container.querySelectorAll('.font-size-choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sizeKey = btn.getAttribute('data-font-size-choice');
        if (!FONT_SIZES[sizeKey]) return;

        fontService.setFontSize(sizeKey);
        this.queueSettingsSync();

        // Update active button styles
        container.querySelectorAll('.font-size-choice-btn').forEach(b => {
          const isCurrent = b.getAttribute('data-font-size-choice') === sizeKey;
          if (isCurrent) {
            b.className = 'font-size-choice-btn flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all border-primary bg-primary/5 ring-1 ring-primary text-primary font-semibold';
            const spanTitle = b.querySelector('span:first-child');
            if (spanTitle) spanTitle.className = 'text-xs font-bold';
          } else {
            b.className = 'font-size-choice-btn flex flex-col items-center justify-center p-3 rounded-lg border text-center transition-all border-border hover:bg-muted/50 text-foreground';
            const spanTitle = b.querySelector('span:first-child');
            if (spanTitle) spanTitle.className = 'text-xs font-medium';
          }
        });

        // Update badge and preview text
        const badge = container.querySelector('#font-size-badge');
        if (badge) {
          badge.textContent = `${FONT_SIZES[sizeKey].size} (${FONT_SIZES[sizeKey].percent})`;
        }

        const scaleLabel = container.querySelector('#preview-current-scale-label');
        if (scaleLabel) {
          scaleLabel.textContent = `Root: ${FONT_SIZES[sizeKey].size}`;
        }

        if (livePreviewEn) {
          livePreviewEn.style.fontSize = FONT_SIZES[sizeKey].size;
        }
        if (livePreviewKm) {
          livePreviewKm.style.fontSize = FONT_SIZES[sizeKey].size;
        }

        toast.success(`${t('settings.fontSizeSavedSuccess')} (${FONT_SIZES[sizeKey].size})`);
      });
    });

    // Set Active Academic Year
    container.querySelectorAll('.btn-set-active-ay').forEach(btn => {
      btn.addEventListener('click', async () => {
        const year = btn.getAttribute('data-year') || btn.getAttribute('data-id');
        if (!year) return;
        try {
          await SettingsService.setActiveAcademicYear(year);
          this.queueSettingsSync();
          toast.success(currentLocale === 'km' ? `បានកំណត់ឆ្នាំសិក្សា ${year} ជាឆ្នាំសកម្ម` : `Active academic year set to ${year}`);
          window.dispatchEvent(new CustomEvent('app:refresh-data'));
          await this.render(container);
        } catch (err) {
          toast.error(err.message);
        }
      });
    });

    // Delete Academic Year
    container.querySelectorAll('.btn-delete-ay').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const name = btn.getAttribute('data-name');
        if (!id && !name) return;

        const normDash = (str) => String(str || '').replace(/[–—−]/g, '-').trim().toLowerCase();
        let studentCount = 0;
        try {
          const allStudents = await db.getAll('students');
          studentCount = (allStudents || []).filter(s => s.academicYear && normDash(s.academicYear) === normDash(name)).length;
        } catch {
          studentCount = 0;
        }

        const modal = Modal.open({
          title: t('settings.removeAcademicYear'),
          content: `
            <div class="space-y-3.5 text-xs">
              <p class="text-foreground leading-relaxed text-sm">
                ${t('settings.deleteYearConfirm').replace('{year}', name || id)}
              </p>
              
              <div class="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 space-y-2 text-xs leading-relaxed">
                <div class="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                  ${getIcon('alertTriangle', 'w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0')}
                  <span>${currentLocale === 'km' ? 'ការជូនដំណឹងអំពីទិន្នន័យសិស្ស' : 'Student Records Notice'}</span>
                </div>
                <p class="text-xs leading-relaxed">
                  ${currentLocale === 'km' 
                    ? (studentCount > 0 
                        ? `🛡️ <strong>ទិន្នន័យសិស្សនឹងមិនត្រូវបានលុបឡើយ</strong>។ បច្ចុប្បន្នមានសិស្សចំនួន <strong>${studentCount} នាក់</strong> ស្ថិតក្នុងឆ្នាំសិក្សានេះ។ សិស្សទាំងអស់នឹងនៅតែមានវត្តមានក្នុងបញ្ជីសិស្សដដែល ប៉ុន្តែពួកគេនឹងមិនមានកម្រិតឆ្នាំសិក្សានេះនៅក្នុងការកំណត់ (Settings) ទៀតទេ។`
                        : `🛡️ <strong>ទិន្នន័យសិស្សនឹងមិនត្រូវបានលុបឡើយ</strong>។ មិនមានសិស្សស្ថិតក្នុងឆ្នាំសិក្សានេះទេ។`)
                    : (studentCount > 0
                        ? `🛡️ <strong>Student records will NOT be deleted</strong>. There are currently <strong>${studentCount} student(s)</strong> set in this academic year. All student profiles, classes, and scores will remain completely safe in the database, but they will no longer have this academic year configured in Settings.`
                        : `🛡️ <strong>Student records will NOT be deleted</strong>. There are no students currently assigned to this academic year.`)}
                </p>
              </div>
            </div>
          `,
          footer: `
            <button id="btn-cancel-del-ay" class="px-3.5 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-medium transition-colors cursor-pointer">
              ${t('common.cancel')}
            </button>
            <button id="btn-confirm-del-ay" class="px-3.5 py-1.5 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs font-semibold shadow-xs transition-colors cursor-pointer">
              ${t('common.delete')}
            </button>
          `,
          maxWidth: 'max-w-md'
        });

        modal.element.querySelector('#btn-cancel-del-ay')?.addEventListener('click', () => modal.close());
        modal.element.querySelector('#btn-confirm-del-ay')?.addEventListener('click', async () => {
          modal.close();
          try {
            const success = await SettingsService.deleteAcademicYear(id || name);
            if (success) {
              this.queueSettingsSync();
              toast.success(t('settings.deleteYearSuccess').replace('{year}', name || id));
              window.dispatchEvent(new CustomEvent('app:refresh-data'));
              await this.render(container);
            } else {
              toast.error(currentLocale === 'km' ? 'មិនអាចលុបឆ្នាំសិក្សាបានទេ' : 'Failed to delete academic year.');
            }
          } catch (err) {
            toast.error(err.message);
          }
        });
      });
    });

    // Edit Academic Year
    container.querySelectorAll('.btn-edit-ay').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const name = btn.getAttribute('data-name');
        const startDate = btn.getAttribute('data-start') || '';
        const endDate = btn.getAttribute('data-end') || '';
        this.openEditYearModal(container, { id, name, startDate, endDate });
      });
    });

    // Add Academic Year Modal
    container.querySelector('#btn-add-ay')?.addEventListener('click', async () => {
      if (authService.isTeacher()) {
        const currentYears = await SettingsService.getAcademicYears();
        if (currentYears && currentYears.length >= 1) {
          toast.warning(t('settings.teacherOnlyOneYearNotice'));
          return;
        }
      }
      this.openAddYearModal(container);
    });

    // Synchronization Hub Modal
    container.querySelector('#btn-settings-open-sync')?.addEventListener('click', () => {
      SyncService.openSyncModal();
    });

    // Export Teacher Return Package
    container.querySelector('#btn-settings-export-return')?.addEventListener('click', async () => {
      try {
        await SyncService.generateTeacherReturnPackage();
      } catch (err) {
        toast.error(err.message, 'Export Error');
      }
    });

    // Global Auto-Save Interval setting (Admin sets, all accounts adopt)
    const autoSaveSelect = container.querySelector('#settings-auto-save-interval');
    const saveAutoSaveBtn = container.querySelector('#btn-settings-save-auto-save-interval');

    // Export Full Database
    const download = container.querySelector('#download-personal-db');
    download?.addEventListener('click', async () => {
      download.disabled = true;
      try {
        const response = await fetch('/api/offline-database', { credentials: 'include', cache: 'no-store' });
        const snapshot = await response.json();
        if (!response.ok) throw new Error(snapshot.error || 'Download failed.');
        BackupService.downloadJSON(JSON.stringify(snapshot, null, 2), `SmartSchool-${snapshot.account.username}.json`);
      } catch (err) {
        toast.error(err.message);
      } finally {
        download.disabled = false;
      }
    });
    container.querySelector('#btn-export-full-db')?.addEventListener('click', async () => {
      if (authService.isTeacher() && getDatabaseMode() === 'online') {
        download?.click();
        return;
      }
      try {
        toast.info('Packaging complete database snapshot...');
        const jsonString = await BackupService.exportFullDatabase();
        const dateStr = new Date().toISOString().split('T')[0];
        const filename = `SchoolManagement_Backup_${dateStr}.json`;
        BackupService.downloadJSON(jsonString, filename);
        toast.success('Database backup created and downloaded successfully.');
      } catch (err) {
        toast.error(err.message, 'Backup Error');
      }
    });

    container.querySelector('#btn-select-local-database')?.addEventListener('click', async () => {
      try {
        const name = await selectLocalDatabaseFile();
        toast.success(`Using ${name} as the local database.`);
        window.location.reload();
      } catch (err) {
        if (err?.name !== 'AbortError') toast.error(err.message, 'Local Database Error');
      }
    });
    container.querySelector('#btn-database-online')?.addEventListener('click', () => {
      setDatabaseMode('online');
      window.location.reload();
    });
    container.querySelector('#btn-database-offline')?.addEventListener('click', async () => {
      if (!await getLocalDatabaseName()) {
        toast.info('Choose a local JSON database file first.');
        container.querySelector('#btn-select-local-database')?.click();
        return;
      }
      setDatabaseMode('offline');
      window.location.reload();
    });

    // Trigger Restore File Input
    const fileInput = container.querySelector('#restore-file-input');
    container.querySelector('#btn-trigger-restore')?.addEventListener('click', () => {
      fileInput?.click();
    });

    // File selected for restore
    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      try {
        const text = await file.text();
        const validation = BackupService.validateBackupFile(text);
        this.openRestoreConfirmModal(validation);
      } catch (err) {
        toast.error(err.message, 'Validation Failed');
      }
      fileInput.value = '';
    });

    // Auto-backup interval
    container.querySelector('#select-auto-backup')?.addEventListener('change', (e) => {
      BackupService.setAutoBackupInterval(e.target.value);
      toast.info(`Auto-backup reminder set to: ${e.target.value}`);
    });

    // Clear Database (Danger Zone)
    container.querySelector('#btn-clear-db')?.addEventListener('click', () => {
      this.openClearDbModal(container);
    });

    // Reset Accounts / App (Admin Danger Zone)
    container.querySelector('#btn-settings-admin-reset')?.addEventListener('click', async () => {
      try {
        const { UsersPage } = await import('./users.js?v=3.0.99');
        UsersPage.openAdminResetModal();
      } catch (err) {
        toast.error(err.message || 'Could not load account management tools.');
      }
    });
  },

  /**
   * Safe Restore Confirmation Modal (Section 22)
   */
  openRestoreConfirmModal(validation) {
    const { counts, exportedAt, version, data } = validation;

    const content = `
      <div class="space-y-4 text-xs">
        <div class="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200">
          <p class="font-semibold">Important Restore Notice:</p>
          <p class="mt-0.5 text-[11px] leading-relaxed">
            Restoring this backup will replace current records. A safety snapshot of your current database will automatically be generated and downloaded before restore begins.
          </p>
        </div>

        <div class="space-y-2 pt-1">
          <p class="font-bold text-foreground">Backup Contents & Diagnostics:</p>
          <div class="grid grid-cols-2 gap-2 text-muted-foreground p-3 rounded-lg border border-border bg-muted/40">
            <div>Exported: <strong class="text-foreground">${exportedAt}</strong></div>
            <div>Schema Version: <strong class="text-foreground">v${version}</strong></div>
            <div>Students: <strong class="text-foreground">${counts.students}</strong></div>
            <div>Teachers: <strong class="text-foreground">${counts.teachers}</strong></div>
            <div>Classes: <strong class="text-foreground">${counts.classes}</strong></div>
            <div>Academic Sessions: <strong class="text-foreground">${counts.academicYears}</strong></div>
            <div>Attendance Logs: <strong class="text-foreground">${counts.attendance}</strong></div>
            <div>Scores & Grades: <strong class="text-foreground">${counts.scores}</strong></div>
          </div>
        </div>
      </div>
    `;

    const footer = `
      <button id="btn-cancel-restore" class="px-4 py-2 rounded-lg border border-border hover:bg-muted text-xs font-medium">
        Cancel
      </button>
      <button id="btn-confirm-restore" class="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-medium shadow-sm">
        Create Safety Snapshot & Restore
      </button>
    `;

    const modal = Modal.open({
      title: 'Confirm Database Restore',
      content,
      footer,
      maxWidth: 'max-w-md'
    });

    modal.element.querySelector('#btn-cancel-restore')?.addEventListener('click', () => modal.close());

    modal.element.querySelector('#btn-confirm-restore')?.addEventListener('click', async () => {
      try {
        toast.info('Generating safety backup snapshot...');
        await BackupService.createSafetyBackup();

        toast.info('Restoring database tables...');
        await BackupService.restoreDatabase(data);

        modal.close();
        toast.success('Database restored successfully from backup!');
        await this.render(this.container);
      } catch (err) {
        toast.error(err.message, 'Restore Failed');
      }
    });
  },

  /**
   * Clear Database Confirmation Modal with typing check
   */
  openClearDbModal(container) {
    const content = `
      <div class="space-y-4 text-xs">
        <p class="text-destructive font-semibold">Warning: This action will permanently erase all local school records.</p>
        <p class="text-muted-foreground">${t('settings.confirmClearPrompt')}</p>
        <input type="text" id="input-confirm-delete" placeholder="DELETE" class="w-full px-3 py-2 rounded-md border border-destructive/50 bg-card text-foreground font-mono focus:ring-1 focus:ring-destructive" />
      </div>
    `;

    const footer = `
      <button id="btn-cancel-clear" class="px-4 py-2 rounded-lg border border-border hover:bg-muted text-xs font-medium">
        Cancel
      </button>
      <button id="btn-confirm-clear" disabled class="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-medium shadow opacity-50 cursor-not-allowed transition-all">
        Permanently Clear Database
      </button>
    `;

    const modal = Modal.open({
      title: 'Clear Database Confirmation',
      content,
      footer,
      maxWidth: 'max-w-sm'
    });

    const input = modal.element.querySelector('#input-confirm-delete');
    const confirmBtn = modal.element.querySelector('#btn-confirm-clear');

    input?.addEventListener('input', (e) => {
      const match = e.target.value.trim() === 'DELETE';
      confirmBtn.disabled = !match;
      if (match) {
        confirmBtn.classList.remove('opacity-50', 'cursor-not-allowed');
      } else {
        confirmBtn.classList.add('opacity-50', 'cursor-not-allowed');
      }
    });

    modal.element.querySelector('#btn-cancel-clear')?.addEventListener('click', () => modal.close());

    confirmBtn?.addEventListener('click', async () => {
      await BackupService.clearFullDatabase(true);
      modal.close();
      toast.success('Database has been reset and re-seeded with initial defaults.');
      await this.render(container);
    });
  },

  openAddYearModal(container) {
    const currentLocale = i18n.getLocale();
    const title = t('settings.addAcademicYear');
    const content = `
      <form id="ay-form" class="space-y-4 text-xs sm:text-sm">
        <div>
          <label class="block text-xs font-medium text-foreground mb-1">
            ${currentLocale === 'km' ? 'ឈ្មោះឆ្នាំសិក្សា' : 'Academic Year Name'} <span class="text-destructive">*</span>
          </label>
          <input type="text" id="form-ay-name" required placeholder="${t('settings.createYearPlaceholder')}" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground font-mono focus:ring-1 focus:ring-ring" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-foreground mb-1">${currentLocale === 'km' ? 'កាលបរិច្ឆេទចាប់ផ្តើម' : 'Start Date'}</label>
            <input type="date" id="form-ay-start" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground focus:ring-1 focus:ring-ring" />
          </div>
          <div>
            <label class="block text-xs font-medium text-foreground mb-1">${currentLocale === 'km' ? 'កាលបរិច្ឆេទបញ្ចប់' : 'End Date'}</label>
            <input type="date" id="form-ay-end" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground focus:ring-1 focus:ring-ring" />
          </div>
        </div>
      </form>
    `;

    const footer = `
      <button id="btn-cancel-ay" class="px-4 py-2 rounded-lg border border-border hover:bg-muted text-xs sm:text-sm font-medium transition-colors cursor-pointer">
        ${t('common.cancel')}
      </button>
      <button id="btn-save-ay" class="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs sm:text-sm font-medium shadow-sm transition-colors cursor-pointer">
        ${t('common.save')}
      </button>
    `;

    if (window.UI?.drawer?.open) {
      window.UI.drawer.open({
        title,
        render: (drawerEl) => {
          drawerEl.innerHTML = `
            <div class="settings-form-drawer flex flex-col h-full space-y-4">
              <div class="flex-1">
                ${content}
              </div>
              <div class="sticky bottom-0 bg-card/95 backdrop-blur-md border-t border-border pt-3 pb-1 mt-4 z-20 flex justify-end gap-2">
                ${footer}
              </div>
            </div>
          `;

          drawerEl.querySelector('#btn-cancel-ay')?.addEventListener('click', () => window.UI.drawer.close());

          drawerEl.querySelector('#btn-save-ay')?.addEventListener('click', async () => {
            const name = drawerEl.querySelector('#form-ay-name')?.value.trim();
            if (!name) return;
            const startDate = drawerEl.querySelector('#form-ay-start')?.value;
            const endDate = drawerEl.querySelector('#form-ay-end')?.value;

            try {
              await SettingsService.createAcademicYear({ name, startDate, endDate });
              this.queueSettingsSync();
              const succMsg = currentLocale === 'km' ? `បានបង្កើតឆ្នាំសិក្សា "${name}" ដោយជោគជ័យ` : `Academic year "${name}" created successfully`;
              if (window.UI?.toast) {
                window.UI.toast('success', succMsg);
              } else {
                toast.success(succMsg);
              }
              window.UI.drawer.close();
              window.dispatchEvent(new CustomEvent('app:refresh-data'));
              await this.render(container);
            } catch (err) {
              if (window.UI?.toast) {
                window.UI.toast('error', err.message);
              } else {
                toast.error(err.message);
              }
            }
          });
        }
      });
      return;
    }

    const modal = Modal.open({
      title,
      content,
      footer,
      maxWidth: 'max-w-sm'
    });

    modal.element.querySelector('#btn-cancel-ay')?.addEventListener('click', () => modal.close());

    modal.element.querySelector('#btn-save-ay')?.addEventListener('click', async () => {
      const name = modal.element.querySelector('#form-ay-name')?.value.trim();
      if (!name) return;
      const startDate = modal.element.querySelector('#form-ay-start')?.value;
      const endDate = modal.element.querySelector('#form-ay-end')?.value;

      try {
        await SettingsService.createAcademicYear({ name, startDate, endDate });
        this.queueSettingsSync();
        toast.success(currentLocale === 'km' ? `បានបង្កើតឆ្នាំសិក្សា "${name}" ដោយជោគជ័យ` : `Academic year "${name}" created successfully`);
        modal.close();
        window.dispatchEvent(new CustomEvent('app:refresh-data'));
        await this.render(container);
      } catch (err) {
        toast.error(err.message);
      }
    });
  },

  /**
   * Edit Existing Academic Year Modal
   */
  openEditYearModal(container, ay) {
    const currentLocale = i18n.getLocale();
    const title = t('settings.editAcademicYear');
    const content = `
      <form id="form-edit-ay" class="space-y-4 text-xs select-none">
        <div>
          <label class="block text-xs font-medium text-foreground mb-1">
            ${currentLocale === 'km' ? 'ឈ្មោះឆ្នាំសិក្សា' : 'Academic Year Name'} <span class="text-destructive">*</span>
          </label>
          <input type="text" id="form-edit-ay-name" value="${ay.name || ''}" required placeholder="${t('settings.createYearPlaceholder')}" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground font-mono focus:ring-1 focus:ring-ring" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-medium text-foreground mb-1">${currentLocale === 'km' ? 'កាលបរិច្ឆេទចាប់ផ្តើម' : 'Start Date'}</label>
            <input type="date" id="form-edit-ay-start" value="${ay.startDate || ''}" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground focus:ring-1 focus:ring-ring" />
          </div>
          <div>
            <label class="block text-xs font-medium text-foreground mb-1">${currentLocale === 'km' ? 'កាលបរិច្ឆេទបញ្ចប់' : 'End Date'}</label>
            <input type="date" id="form-edit-ay-end" value="${ay.endDate || ''}" class="w-full px-3 py-2 rounded-md border border-input bg-card text-foreground focus:ring-1 focus:ring-ring" />
          </div>
        </div>
      </form>
    `;

    const footer = `
      <button id="btn-cancel-edit-ay" class="px-4 py-2 rounded-lg border border-border hover:bg-muted text-xs sm:text-sm font-medium transition-colors cursor-pointer">
        ${t('common.cancel')}
      </button>
      <button id="btn-save-edit-ay" class="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs sm:text-sm font-medium shadow-sm transition-colors cursor-pointer">
        ${t('common.save')}
      </button>
    `;

    if (window.UI?.drawer?.open) {
      window.UI.drawer.open({
        title,
        render: (drawerEl) => {
          drawerEl.innerHTML = `
            <div class="settings-form-drawer flex flex-col h-full space-y-4">
              <div class="flex-1">
                ${content}
              </div>
              <div class="sticky bottom-0 bg-card/95 backdrop-blur-md border-t border-border pt-3 pb-1 mt-4 z-20 flex justify-end gap-2">
                ${footer}
              </div>
            </div>
          `;

          drawerEl.querySelector('#btn-cancel-edit-ay')?.addEventListener('click', () => window.UI.drawer.close());

          drawerEl.querySelector('#btn-save-edit-ay')?.addEventListener('click', async () => {
            const name = drawerEl.querySelector('#form-edit-ay-name')?.value.trim();
            if (!name) return;
            const startDate = drawerEl.querySelector('#form-edit-ay-start')?.value;
            const endDate = drawerEl.querySelector('#form-edit-ay-end')?.value;

            try {
              await SettingsService.updateAcademicYear(ay.id || ay.name, { name, startDate, endDate });
              this.queueSettingsSync();
              const succMsg = currentLocale === 'km' ? `បានកែប្រែឆ្នាំសិក្សា "${name}" ដោយជោគជ័យ` : `Academic year "${name}" updated successfully`;
              if (window.UI?.toast) {
                window.UI.toast('success', succMsg);
              } else {
                toast.success(succMsg);
              }
              window.UI.drawer.close();
              window.dispatchEvent(new CustomEvent('app:refresh-data'));
              await this.render(container);
            } catch (err) {
              if (window.UI?.toast) {
                window.UI.toast('error', err.message);
              } else {
                toast.error(err.message);
              }
            }
          });
        }
      });
      return;
    }

    const modal = Modal.open({
      title,
      content,
      footer,
      maxWidth: 'max-w-sm'
    });

    modal.element.querySelector('#btn-cancel-edit-ay')?.addEventListener('click', () => modal.close());

    modal.element.querySelector('#btn-save-edit-ay')?.addEventListener('click', async () => {
      const name = modal.element.querySelector('#form-edit-ay-name')?.value.trim();
      if (!name) return;
      const startDate = modal.element.querySelector('#form-edit-ay-start')?.value;
      const endDate = modal.element.querySelector('#form-edit-ay-end')?.value;

      try {
        await SettingsService.updateAcademicYear(ay.id || ay.name, { name, startDate, endDate });
        this.queueSettingsSync();
        toast.success(currentLocale === 'km' ? `បានកែប្រែឆ្នាំសិក្សា "${name}" ដោយជោគជ័យ` : `Academic year "${name}" updated successfully`);
        modal.close();
        window.dispatchEvent(new CustomEvent('app:refresh-data'));
        await this.render(container);
      } catch (err) {
        toast.error(err.message);
      }
    });
  }
};
