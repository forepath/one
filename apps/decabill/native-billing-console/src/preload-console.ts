/**
 * Preload of the console view. The window buttons and the settings live in the title bar view above it. This reports
 * the page theme (`data-bs-theme` on <html>, set by the console's theme service), so the title bar and the settings
 * follow it, and exposes `forepathDesktopSession`: the console keeps its session in memory only and parks the refresh
 * token here so a restart of the app keeps the user signed in. The main process accepts both only from the top frame
 * of a console view on the app origin; pages of other origins (sign-in, checkout) see the bridge but every call is
 * refused there (`getRefreshToken` resolves null, `setRefreshToken` rejects). `forepathDesktopWindow.focus` brings
 * the window to the front when a system notification of the console is clicked.
 */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('forepathDesktopSession', {
  getRefreshToken: (): Promise<string | null> =>
    ipcRenderer
      .invoke('session:get-refresh-token')
      .then((token: unknown) => (typeof token === 'string' ? token : null)),
  setRefreshToken: (token: string | null): Promise<void> =>
    ipcRenderer.invoke('session:set-refresh-token', token).then((stored: unknown) => {
      // Rejects for a refused sender or an invalid token (not a string of at most 512 characters or null).
      if (stored !== true) throw new Error('The desktop session refused the refresh token.');
    }),
});

// Brings this window to the front when a system notification of the console is clicked (no arguments, no result).
contextBridge.exposeInMainWorld('forepathDesktopWindow', {
  focus: (): void => ipcRenderer.send('console:focus'),
});

let reported: string | undefined;

function reportTheme(): void {
  const theme = document.documentElement?.getAttribute('data-bs-theme');

  if ((theme === 'light' || theme === 'dark') && theme !== reported) {
    reported = theme;
    ipcRenderer.send('console:theme', theme);
  }
}

function watchTheme(): void {
  if (!document.documentElement) return;

  new MutationObserver(reportTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-bs-theme'],
  });
  reportTheme();
}

if (document.documentElement) watchTheme();
else document.addEventListener('readystatechange', watchTheme, { once: true });
