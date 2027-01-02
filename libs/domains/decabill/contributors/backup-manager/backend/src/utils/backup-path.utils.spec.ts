import { isSystemPath } from './backup-path.utils';

describe('system folders', () => {
  it('refuses system folders as original restore place', () => {
    for (const path of ['/', '/usr', '/usr/bin/env', '/etc', '/boot/x', '/var/lib', '/run/a']) {
      expect(isSystemPath(path)).toBe(true);
    }

    for (const path of ['/srv', '/etc/nginx', '/var/www', '/home/a', '/userdata']) {
      expect(isSystemPath(path)).toBe(false);
    }
  });
});
