import { originOf } from './ipc-sender';

/**
 * Web permissions the console page gets, and only on the app origin: copying to the clipboard (copy buttons),
 * notifications and fullscreen. Everything else (camera, microphone, geolocation, clipboard reads, MIDI, HID, serial,
 * USB, pointer lock, opening external protocols, ...) is denied, as is every permission for the bundled pages, sign-in
 * and checkout pages and any other origin.
 */
export const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'clipboard-sanitized-write',
  'notifications',
  'fullscreen',
]);

/**
 * Decision for Electron's permission request and check handlers. `requestingUrl` is the URL (request handler) or the
 * origin (check handler) of the frame asking.
 */
export function permissionAllowed(permission: string, requestingUrl: string | undefined, appOrigin: string): boolean {
  if (!ALLOWED_PERMISSIONS.has(permission)) return false;

  return !!appOrigin && originOf(requestingUrl) === appOrigin;
}
