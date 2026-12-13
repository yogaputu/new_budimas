import { defineStore } from 'pinia';

const APPEARANCE = {
  erp: { modeKey: 'budimas-theme', themeKey: 'budimas-ui-theme', mode: 'system', theme: 'classic' },
  principal: { modeKey: 'budimas-principal-mode', themeKey: 'budimas-principal-theme', mode: 'light', theme: 'gold' }
};
const UI_THEMES = ['classic', 'graphite', 'gold', 'tmp', 'obsidian', 'orbit'];
const MODES = ['system', 'light', 'dark'];

function getSystemDark() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
}

export const useAppStore = defineStore('app', {
  state: () => ({
    sidebarOpen: false,
    pageLoading: false,
    appearanceContext: 'erp',
    theme: 'system',
    uiTheme: 'classic',
    systemDark: false,
    themeWatcherReady: false
  }),

  getters: {
    isModernUi: (state) => state.uiTheme !== 'classic',

    isDark: (state) => {
      if (state.theme === 'system') return state.systemDark;
      return state.theme === 'dark';
    },

    themeLabel: (state) => {
      if (state.theme === 'system') return 'Auto';
      return state.theme === 'dark' ? 'Dark' : 'Light';
    }
  },

  actions: {
    toggleSidebar() {
      this.sidebarOpen = !this.sidebarOpen;
    },

    closeSidebar() {
      this.sidebarOpen = false;
    },

    setPageLoading(value) {
      this.pageLoading = value;
    },

    initializeTheme() {
      if (typeof window === 'undefined') return;

      const media = window.matchMedia?.('(prefers-color-scheme: dark)');
      this.systemDark = media?.matches || false;

      if (media && !this.themeWatcherReady) {
        media.addEventListener?.('change', (event) => {
          this.systemDark = event.matches;
          this.applyTheme();
        });

        this.themeWatcherReady = true;
      }

      this.restoreAppearance();
    },

    setAppearanceContext(context) {
      if (this.appearanceContext === context) return;
      this.appearanceContext = context;
      this.restoreAppearance();
    },

    restoreAppearance() {
      if (typeof window === 'undefined') return;
      const defaults = APPEARANCE[this.appearanceContext];
      const mode = window.localStorage.getItem(defaults.modeKey);
      const theme = window.localStorage.getItem(defaults.themeKey);
      this.theme = MODES.includes(mode) ? mode : defaults.mode;
      this.uiTheme = UI_THEMES.includes(theme) ? theme : defaults.theme;
      this.applyUiTheme();
      this.applyTheme();
    },

    setTheme(value) {
      const { modeKey, mode } = APPEARANCE[this.appearanceContext];
      this.theme = MODES.includes(value) ? value : mode;
      this.applyTheme();
      if (typeof window !== 'undefined') window.localStorage.setItem(modeKey, this.theme);
    },

    setUiTheme(value) {
      const { themeKey, theme } = APPEARANCE[this.appearanceContext];
      this.uiTheme = UI_THEMES.includes(value) ? value : theme;
      this.applyUiTheme();
      if (typeof window !== 'undefined') window.localStorage.setItem(themeKey, this.uiTheme);
    },

    applyUiTheme() {
      if (typeof document === 'undefined') return;
      document.documentElement.setAttribute('data-ui-theme', this.uiTheme);
      document.documentElement.setAttribute('data-ui-layout', this.isModernUi ? 'modern' : 'classic');
    },

    toggleTheme() {
      this.setTheme(this.isDark ? 'light' : 'dark');
    },

    applyTheme() {
      if (typeof document === 'undefined') return;

      const root = document.documentElement;
      const activeTheme = this.isDark ? 'dark' : 'light';

      root.setAttribute('data-theme', activeTheme);
      root.classList.toggle('dark', this.isDark);
      root.style.colorScheme = activeTheme;
    }
  }
});
