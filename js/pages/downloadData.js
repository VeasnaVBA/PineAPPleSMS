/**
 * Admin Download Data Module
 * Strictly accessible to ADMIN accounts.
 * Exports all Google Sheets resources via /api/[resource] as a JSON backup.
 */
import { authService } from '../services/authService.js';
import { useResource, withSaveButton } from '../services/resourceService.js';
import { getIcon } from '../components/icons.js';
import { toast } from '../components/toast.js';
import { i18n, t } from '../i18n/i18n.js';

const EXPORT_RESOURCES = [
  'schools',
  'teachers',
  'classes',
  'groups',
  'subjects',
  'students',
  'registration_queue',
  'attendance',
  'scores',
  'academic_years',
  'settings',
  'card_settings',
  'report_settings'
];

export const DownloadDataPage = {
  container: null,
  counts: {},

  async render(container) {
    this.container = container;
    if (!authService.isAdmin()) {
      container.innerHTML = `<div class="p-8 text-center text-destructive font-semibold">Access Denied</div>`;
      return;
    }

    const isKm = i18n.getLocale() === 'km';
    const results = await Promise.all(
      EXPORT_RESOURCES.map(async (name) => {
        try {
          const rows = await useResource(name).list();
          return [name, rows.length];
        } catch {
          return [name, 0];
        }
      })
    );
    this.counts = Object.fromEntries(results);

    container.innerHTML = `
      <div class="space-y-6 animate-fade-in pb-12">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
          <div>
            <div class="flex items-center gap-2.5">
              <span class="p-2 rounded-lg bg-primary/10 text-primary">${getIcon('downloadCloud', 'w-5 h-5')}</span>
              <h1 class="text-2xl font-bold tracking-tight text-foreground ${isKm ? 'font-khmer' : ''}">${t('downloadData.title')}</h1>
            </div>
            <p class="text-xs sm:text-sm text-muted-foreground mt-1">
              ${isKm ? 'ទាញយកទិន្នន័យទាំងអស់ដោយផ្ទាល់ពី Google Sheets API' : 'Export all application data directly from Google Sheets API.'}
            </p>
          </div>
          <button id="btn-export-all-sheets-json" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-semibold shadow transition-all">
            ${getIcon('download', 'w-4 h-4')}
            <span>${isKm ? 'ទាញយក JSON ទាំងអស់' : 'Download Full JSON Backup'}</span>
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          ${EXPORT_RESOURCES.map((name) => `
            <div class="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center justify-between">
              <div>
                <div class="text-xs font-medium text-muted-foreground uppercase">${name}</div>
                <div class="text-xl font-bold text-foreground mt-1">${this.counts[name] ?? 0}</div>
              </div>
              <button data-export-resource="${name}" class="px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-medium">
                JSON
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const exportAllBtn = document.getElementById('btn-export-all-sheets-json');
    exportAllBtn?.addEventListener('click', async () => {
      await withSaveButton(exportAllBtn, async () => {
        const bundle = { exportedAt: new Date().toISOString(), resources: {} };
        for (const name of EXPORT_RESOURCES) {
          bundle.resources[name] = await useResource(name).list();
        }
        this.triggerJsonDownload(bundle, `PineAPPleSMS_GoogleSheets_${new Date().toISOString().slice(0, 10)}.json`);
        toast.success(isKm ? 'បានទាញយកទិន្នន័យជោគជ័យ!' : 'Full Google Sheets backup downloaded!');
      }, { savingText: 'Exporting...' }).catch((err) => toast.error(err.message));
    });

    container.querySelectorAll('[data-export-resource]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-export-resource');
        await withSaveButton(btn, async () => {
          const data = await useResource(name).list();
          this.triggerJsonDownload(data, `${name}_${new Date().toISOString().slice(0, 10)}.json`);
          toast.success(`Exported ${name}`);
        }, { savingText: '...' }).catch((err) => toast.error(err.message));
      });
    });
  },

  triggerJsonDownload(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
};
