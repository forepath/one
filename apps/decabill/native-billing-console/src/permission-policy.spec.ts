import { appOrigin } from './ipc-sender';
import { permissionAllowed } from './permission-policy';

const origin = appOrigin(4321);

describe('permissionAllowed', () => {
  it('allows clipboard writes, notifications and fullscreen for the app origin', () => {
    expect(permissionAllowed('clipboard-sanitized-write', `${origin}/en/invoices`, origin)).toBe(true);
    expect(permissionAllowed('notifications', `${origin}/`, origin)).toBe(true);
    expect(permissionAllowed('fullscreen', origin, origin)).toBe(true);
  });

  it('denies every other permission, also for the app origin', () => {
    for (const permission of ['media', 'geolocation', 'clipboard-read', 'midi', 'hid', 'openExternal', 'pointerLock']) {
      expect(permissionAllowed(permission, `${origin}/`, origin)).toBe(false);
    }
  });

  it('denies other origins, bundled pages and unknown requesters', () => {
    expect(permissionAllowed('notifications', 'https://login.example.com/', origin)).toBe(false);
    expect(permissionAllowed('clipboard-sanitized-write', 'http://localhost:4321/', origin)).toBe(false);
    expect(permissionAllowed('fullscreen', 'file:///opt/app/renderer/settings.html', origin)).toBe(false);
    expect(permissionAllowed('fullscreen', undefined, origin)).toBe(false);
    expect(permissionAllowed('fullscreen', `${origin}/`, '')).toBe(false);
  });
});
