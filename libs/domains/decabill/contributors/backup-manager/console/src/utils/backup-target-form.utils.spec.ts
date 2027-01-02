import type { BackupTarget } from '../types/backup-manager.types';

import {
  isPlainHttp,
  isTargetFormComplete,
  targetConfig,
  targetCredentials,
  targetForm,
} from './backup-target-form.utils';

describe('backup target form', () => {
  const target = {
    name: 'NAS',
    type: 'sftp',
    config: { host: 'nas.example.com', port: 23, username: 'u', path: 'b', hostKeys: ['ssh-ed25519 AAAA'] },
    storedCredentials: ['privateKey'],
    isDefault: true,
    userId: 'user-1',
  } as unknown as BackupTarget;

  it('never carries stored secrets and keeps them when the fields stay empty', () => {
    const form = targetForm(target);

    expect(form).toMatchObject({ login: 'key', password: '', privateKey: '', passphrase: '' });
    expect(targetConfig(form)).toEqual(target.config);
    expect(targetCredentials(form)).toEqual({});
    expect(isTargetFormComplete(form, target.storedCredentials)).toBe(true);
    expect(isTargetFormComplete(form, [])).toBe(false);
    // Switching to a password needs that password.
    expect(isTargetFormComplete({ ...form, login: 'password' }, target.storedCredentials)).toBe(false);
  });

  it('sends only the fields of the chosen type', () => {
    const form = { ...targetForm(null), name: 'S3', bucket: ' b ', accessKeyId: 'k', secretAccessKey: 's', host: 'x' };

    expect(targetConfig(form)).toEqual({ bucket: 'b', accessKeyId: 'k', pathStyle: true });
    expect(targetCredentials({ ...form, password: 'other' })).toEqual({ secretAccessKey: 's' });
    expect(targetConfig({ ...form, type: 'ftps', username: 'u', implicitTls: true })).toEqual({
      host: 'x',
      username: 'u',
      implicitTls: true,
    });
    expect(isTargetFormComplete({ ...form, type: 'webdav', url: 'https://dav.example.com' }, [])).toBe(true);
  });

  it('knows addresses without encryption', () => {
    const form = targetForm(null);

    expect(isPlainHttp({ ...form, type: 'webdav', url: ' HTTP://dav.example.com' })).toBe(true);
    expect(isPlainHttp({ ...form, type: 'webdav', url: 'https://dav.example.com' })).toBe(false);
    expect(isPlainHttp({ ...form, type: 's3', endpoint: 'http://s3.example.com', url: 'https://x' })).toBe(true);
    expect(isPlainHttp({ ...form, type: 'sftp', url: 'http://dav.example.com' })).toBe(false);
  });
});
