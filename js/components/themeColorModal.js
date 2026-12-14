/**
 * Theme Color Customizer Modal Component
 * Interactive shadcn/ui-styled dialog for selecting and previewing
 * primary brand and button colors with presets, custom picker, and live feedback.
 */
import { i18n, t } from '../i18n/i18n.js';
import { themeService, PRESET_PRIMARY_COLORS } from '../services/themeService.js';
import { getIcon } from './icons.js';
import { toast } from './toast.js';

export const ThemeColorModal = {
  activeModal: null,

  open() {
    this.close();

    const isKm = i18n.getLocale() === 'km';
    const activeColor = themeService.getEffectivePrimaryColor().toLowerCase();
    const currentColor = themeService.getPrimaryColor() ? themeService.getPrimaryColor().toLowerCase() : null;
    const currentRadii = themeService.getComponentRadii();
    const currentHeights = themeService.getComponentHeights();

    const overlay = document.createElement('div');
    overlay.id = 'theme-color-modal-overlay';
    overlay.className = 'fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in select-none';

    overlay.innerHTML = `
      <div class="bg-card text-card-foreground border border-border w-full max-w-md rounded-xl shadow-2xl max-h-[92dvh] overflow-y-auto animate-scale-up" role="dialog" aria-modal="true">
        <!-- Header -->
        <div class="px-5 py-4 border-b border-border flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
              ${getIcon('palette', 'w-4 h-4')}
            </div>
            <div>
              <h3 class="font-bold text-base text-foreground leading-tight ${isKm ? 'font-khmer' : ''}">
                ${t('theme.colorTitle')}
              </h3>
              <p class="text-xs text-muted-foreground mt-0.5 ${isKm ? 'font-khmer' : ''}">
                ${t('theme.colorSubtitle')}
              </p>
            </div>
          </div>
          <button id="btn-close-theme-modal" 
                  type="button" 
                  aria-label="Close" 
                  class="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer">
            ${getIcon('x', 'w-4 h-4')}
          </button>
        </div>

        <!-- Body -->
        <div class="p-5 space-y-5">
          <button type="button" id="glass-choice" class="flex w-full items-center gap-3 rounded-xl border p-3"
                  aria-pressed="${themeService.getTheme() === 'glass'}">
            <span class="glass-sample" aria-hidden="true"></span>
            <span class="font-semibold">Liquid Glass</span>
            <span class="ml-auto text-xs">${themeService.getTheme() === 'glass'
              ? (isKm ? 'បិទ' : 'Turn off') : (isKm ? 'បើក' : 'Turn on')}</span>
          </button>
          <!-- 1. Preset Swatches -->
          <div class="space-y-2">
            <label class="text-xs font-semibold text-foreground uppercase tracking-wider ${isKm ? 'font-khmer' : ''}">
              ${t('theme.presetColors')}
            </label>
            <div class="grid grid-cols-7 gap-2 pt-1">
              ${PRESET_PRIMARY_COLORS.map(c => {
      const isSelected = (!currentColor && c.id === 'default') || (currentColor === c.hex.toLowerCase());
      return `
                  <button type="button"
                          class="preset-color-swatch group relative w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-150 shadow-xs cursor-pointer border ${isSelected ? 'ring-2 ring-offset-2 ring-primary ring-offset-background scale-105 border-foreground' : 'border-border/60 hover:scale-105'}"
                          data-hex="${c.hex}"
                          title="${isKm ? c.nameKm : c.name}"
                          style="background-color: ${c.hex};">
                    ${isSelected ? `<span class="text-white drop-shadow-md">${getIcon('check', 'w-4 h-4')}</span>` : ''}
                  </button>
                `;
    }).join('')}
            </div>
          </div>

          <!-- 2. Custom Color Input -->
          <div class="space-y-2 pt-1">
            <label class="text-xs font-semibold text-foreground uppercase tracking-wider ${isKm ? 'font-khmer' : ''}">
              ${t('theme.customColor')}
            </label>
            <div class="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-muted/30">
              <input type="color" 
                     id="input-theme-custom-color" 
                     value="${activeColor}" 
                     class="w-10 h-10 rounded-md border border-border cursor-pointer p-0.5 bg-background shadow-xs shrink-0" />
              <div class="flex-1 min-w-0 flex items-center gap-2">
                <input type="text" 
                       id="input-theme-hex-text" 
                       value="${activeColor}" 
                       maxlength="7"
                       class="px-3 py-1.5 rounded-md border border-input bg-background text-foreground text-xs font-mono font-semibold w-28 uppercase text-center focus:outline-none focus:ring-1 focus:ring-ring" />
                <span class="text-[11px] text-muted-foreground truncate ${isKm ? 'font-khmer' : ''}">
                  ${t('theme.customColorHint')}
                </span>
              </div>
            </div>
          </div>

          <!-- Component Corner Radius -->
          <div class="space-y-3 pt-1">
            <div class="flex items-start justify-between gap-3">
              <div>
                <label class="text-xs font-semibold text-foreground uppercase tracking-wider ${isKm ? 'font-khmer' : ''}">${isKm ? 'កម្រិតមូលជ្រុងសមាសភាគ' : 'Component corner radius'}</label>
                <p class="text-[11px] text-muted-foreground mt-0.5 ${isKm ? 'font-khmer' : ''}">${isKm ? 'កំណត់កម្រិតមូលជ្រុងសម្រាប់សមាសភាគនីមួយៗ' : 'Set the roundness for each component type.'}</p>
              </div>
              <button type="button" id="btn-reset-component-radii" class="text-[11px] font-medium text-muted-foreground hover:text-foreground underline underline-offset-2">${isKm ? 'កំណត់ឡើងវិញ' : 'Reset'}</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${[
                { key: 'button', label: isKm ? 'ប៊ូតុង' : 'Buttons' },
                { key: 'field', label: isKm ? 'ប្រអប់បញ្ចូល / បញ្ជី' : 'Text boxes / forms' },
                { key: 'panel', label: isKm ? 'កាត និងផ្ទាំង' : 'Cards and panels' },
                { key: 'dialog', label: isKm ? 'ប្រអប់សន្ទនា' : 'Dialogs' }
              ].map(({ key, label }) => `
                <label class="block p-2.5 rounded-lg border border-border bg-muted/20" for="theme-radius-${key}">
                  <span class="flex items-center justify-between gap-2 text-[11px] font-medium text-foreground">
                    <span>${label}</span>
                    <output id="theme-radius-${key}-value" class="tabular-nums text-muted-foreground">${currentRadii[key]} px</output>
                  </span>
                  <input id="theme-radius-${key}" class="theme-radius-slider component-radius-slider w-full mt-1.5 accent-primary" type="range" min="0" max="24" step="1" value="${currentRadii[key]}" data-radius-component="${key}" aria-label="${label}" />
                  <span class="flex justify-between text-[9px] text-muted-foreground"><span>${isKm ? 'ត្រង់' : 'Square'}</span><span>${isKm ? 'មូល' : 'Round'}</span></span>
                </label>
              `).join('')}
            </div>
          </div>

          <!-- Component Heights -->
          <div class="space-y-3 pt-1">
            <div class="flex items-start justify-between gap-3">
              <div>
                <label class="text-xs font-semibold text-foreground uppercase tracking-wider ${isKm ? 'font-khmer' : ''}">${isKm ? 'កម្ពស់សមាសភាគ' : 'Component height'}</label>
                <p class="text-[11px] text-muted-foreground mt-0.5 ${isKm ? 'font-khmer' : ''}">${isKm ? 'កំណត់កម្ពស់ប៊ូតុង និងប្រអប់បញ្ចូល' : 'Set the height of buttons and form controls.'}</p>
              </div>
              <button type="button" id="btn-reset-component-heights" class="text-[11px] font-medium text-muted-foreground hover:text-foreground underline underline-offset-2">${isKm ? 'កំណត់ឡើងវិញ' : 'Reset'}</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${[
                { key: 'button', label: isKm ? 'ប៊ូតុង' : 'Buttons' },
                { key: 'field', label: isKm ? 'ប្រអប់បញ្ចូល / បញ្ជី' : 'Text boxes / forms' }
              ].map(({ key, label }) => `
                <label class="block p-2.5 rounded-lg border border-border bg-muted/20" for="theme-height-${key}">
                  <span class="flex items-center justify-between gap-2 text-[11px] font-medium text-foreground">
                    <span>${label}</span>
                    <output id="theme-height-${key}-value" class="tabular-nums text-muted-foreground">${currentHeights[key]} px</output>
                  </span>
                  <input id="theme-height-${key}" class="theme-height-slider component-radius-slider w-full mt-1.5 accent-primary" type="range" min="32" max="64" step="1" value="${currentHeights[key]}" data-height-component="${key}" aria-label="${label} height" />
                  <span class="flex justify-between text-[9px] text-muted-foreground"><span>32 px</span><span>64 px</span></span>
                </label>
              `).join('')}
            </div>
          </div>

          <!-- 3. Live Preview Card -->
          <div class="space-y-2 pt-1">
            <label class="text-xs font-semibold text-foreground uppercase tracking-wider ${isKm ? 'font-khmer' : ''}">
              ${t('theme.preview')}
            </label>
            <div class="p-4 rounded-lg border border-border bg-muted/20 space-y-3">
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="btn-primary px-3 py-1.5 rounded-md text-xs font-semibold shadow-xs flex items-center gap-1.5 pointer-events-none">
                  ${getIcon('plus', 'w-3.5 h-3.5')}
                  <span class="${isKm ? 'font-khmer' : ''}">${t('theme.previewAddBtn')}</span>
                </button>
                <button type="button" class="btn-primary px-3 py-1.5 rounded-md text-xs font-semibold shadow-xs flex items-center gap-1.5 pointer-events-none">
                  ${getIcon('save', 'w-3.5 h-3.5')}
                  <span class="${isKm ? 'font-khmer' : ''}">${t('theme.previewSaveBtn')}</span>
                </button>
                <button type="button" class="btn-outline px-3 py-1.5 rounded-md text-xs font-medium shadow-xs flex items-center gap-1.5 pointer-events-none">
                  ${getIcon('download', 'w-3.5 h-3.5')}
                  <span class="${isKm ? 'font-khmer' : ''}">${t('common.export')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="px-5 py-3.5 border-t border-border bg-muted/30 flex items-center justify-between gap-3">
          <button id="btn-theme-reset" 
                  type="button" 
                  class="btn-outline px-3 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1.5 cursor-pointer">
            ${getIcon('rotateCcw', 'w-3.5 h-3.5')}
            <span class="${isKm ? 'font-khmer' : ''}">${t('theme.resetDefault')}</span>
          </button>
          <button id="btn-theme-apply-done" 
                  type="button" 
                  class="btn-primary px-4 py-1.5 rounded-md text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer">
            ${getIcon('check', 'w-3.5 h-3.5')}
            <span class="${isKm ? 'font-khmer' : ''}">${t('common.done')}</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.activeModal = overlay;
    this.bindEvents(overlay);
  },

  close() {
    if (this.activeModal) {
      this.activeModal.remove();
      this.activeModal = null;
    }
  },

  bindEvents(overlay) {
    const isKm = i18n.getLocale() === 'km';
    overlay.querySelector('#glass-choice').addEventListener('click', () => {
      themeService.setTheme(themeService.getTheme() === 'glass' ? 'light' : 'glass');
      this.close();
      if (window.router?.currentRoute === 'settings') window.router.loadRoute('settings', true);
    });
    const closeBtn = overlay.querySelector('#btn-close-theme-modal');
    const doneBtn = overlay.querySelector('#btn-theme-apply-done');
    const resetBtn = overlay.querySelector('#btn-theme-reset');
    const colorPicker = overlay.querySelector('#input-theme-custom-color');
    const hexInput = overlay.querySelector('#input-theme-hex-text');

    overlay.querySelectorAll('.theme-radius-slider').forEach(input => {
      const component = input.dataset.radiusComponent;
      const output = overlay.querySelector(`#theme-radius-${component}-value`);
      input.addEventListener('input', () => {
        const radius = Number(input.value);
        if (output) output.textContent = `${radius} px`;
        themeService.setComponentRadius(component, radius, { skipSync: true });
      });
      input.addEventListener('change', () => themeService.persistAndSyncComponentRadii());
    });

    overlay.querySelectorAll('.theme-height-slider').forEach(input => {
      const component = input.dataset.heightComponent;
      const output = overlay.querySelector(`#theme-height-${component}-value`);
      input.addEventListener('input', () => {
        const height = Number(input.value);
        if (output) output.textContent = `${height} px`;
        themeService.setComponentHeight(component, height, { skipSync: true });
      });
      input.addEventListener('change', () => themeService.persistAndSyncComponentHeights());
    });

    overlay.querySelector('#btn-reset-component-heights')?.addEventListener('click', () => {
      const defaults = { button: 40, field: 40 };
      themeService.setComponentHeights(defaults, { skipSync: true });
      overlay.querySelectorAll('.theme-height-slider').forEach(input => {
        const height = defaults[input.dataset.heightComponent];
        input.value = String(height);
        const output = overlay.querySelector(`#theme-height-${input.dataset.heightComponent}-value`);
        if (output) output.textContent = `${height} px`;
      });
      themeService.persistAndSyncComponentHeights();
    });

    overlay.querySelector('#btn-reset-component-radii')?.addEventListener('click', () => {
      const defaults = { button: 8, field: 8, panel: 12, dialog: 16 };
      themeService.setComponentRadii(defaults, { skipSync: true });
      overlay.querySelectorAll('.theme-radius-slider').forEach(input => {
        const radius = defaults[input.dataset.radiusComponent];
        input.value = String(radius);
        const output = overlay.querySelector(`#theme-radius-${input.dataset.radiusComponent}-value`);
        if (output) output.textContent = `${radius} px`;
      });
      themeService.persistAndSyncComponentRadii();
    });

    const updateActiveUI = (hex) => {
      const formattedHex = hex.toLowerCase();
      colorPicker.value = formattedHex;
      hexInput.value = formattedHex.toUpperCase();

      // Update swatch active state
      overlay.querySelectorAll('.preset-color-swatch').forEach(btn => {
        const swatchHex = btn.getAttribute('data-hex').toLowerCase();
        const isMatch = swatchHex === formattedHex;
        if (isMatch) {
          btn.className = 'preset-color-swatch group relative w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-150 shadow-xs cursor-pointer border ring-2 ring-offset-2 ring-primary ring-offset-background scale-105 border-foreground';
          btn.innerHTML = `<span class="text-white drop-shadow-md">${getIcon('check', 'w-4 h-4')}</span>`;
        } else {
          btn.className = 'preset-color-swatch group relative w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-150 shadow-xs cursor-pointer border border-border/60 hover:scale-105';
          btn.innerHTML = '';
        }
      });
    };

    // Close handlers
    closeBtn?.addEventListener('click', () => {
      this.close();
    });
    doneBtn?.addEventListener('click', () => {
      toast.success(isKm ? 'បានផ្លាស់ប្តូរពណ៌ចម្បងដោយជោគជ័យ!' : 'Primary theme color applied successfully!');
      this.close();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    // Preset Swatches
    overlay.querySelectorAll('.preset-color-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        const hex = btn.getAttribute('data-hex');
        if (hex === '#18181b' && !themeService.isDark()) {
          themeService.setPrimaryColor(hex);
        } else {
          themeService.setPrimaryColor(hex);
        }
        updateActiveUI(hex);
      });
    });

    // Custom Picker Input
    colorPicker?.addEventListener('input', (e) => {
      const hex = e.target.value;
      themeService.setPrimaryColor(hex);
      updateActiveUI(hex);
    });

    // Hex Text Input
    hexInput?.addEventListener('input', (e) => {
      let val = e.target.value.trim();
      if (!val.startsWith('#')) val = '#' + val;
      if (/^#[0-9A-F]{6}$/i.test(val)) {
        themeService.setPrimaryColor(val);
        updateActiveUI(val);
      }
    });

    // Reset button
    resetBtn?.addEventListener('click', () => {
      themeService.resetPrimaryColor();
      const defaultHex = themeService.getEffectivePrimaryColor();
      updateActiveUI(defaultHex);
      toast.info(isKm ? 'បានកំណត់ពណ៌ដើមឡើងវិញ' : 'Reset to default color');
    });

    // Escape key
    const onKeydown = (e) => {
      if (e.key === 'Escape') {
        this.close();
        document.removeEventListener('keydown', onKeydown);
      }
    };
    document.addEventListener('keydown', onKeydown);
  }
};
