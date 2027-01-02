import type { MonacoApi } from '@forepath/shared/frontend/util-monaco';

export const MONACO_THEME_LIGHT = 'decabill-vs';
export const MONACO_THEME_DARK = 'decabill-vs-dark';

export function syncDecabillMonacoThemes(monaco: MonacoApi): void {
  monaco.editor.defineTheme(MONACO_THEME_LIGHT, {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {},
  });
  monaco.editor.defineTheme(MONACO_THEME_DARK, {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {},
  });
}

export function applyDecabillMonacoEditorTheme(monaco: MonacoApi, isDarkMode: boolean): void {
  syncDecabillMonacoThemes(monaco);
  monaco.editor.setTheme(isDarkMode ? MONACO_THEME_DARK : MONACO_THEME_LIGHT);
}
