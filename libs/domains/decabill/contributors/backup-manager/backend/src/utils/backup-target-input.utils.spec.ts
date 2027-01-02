import { normalizeTargetConfig, normalizeTargetCredentials } from './backup-target-input.utils';

describe('backup target input', () => {
  it('keeps only the fields of the type', () => {
    expect(
      normalizeTargetConfig('ftps', { host: ' ftp.example.org ', username: 'u', bucket: 'x', path: '/a//b/' }),
    ).toEqual({ host: 'ftp.example.org', username: 'u', path: '/a/b', implicitTls: false });
  });

  it.each([
    ['sftp', { host: 'a b', username: 'u' }],
    ['sftp', { host: '-oProxyCommand=x', username: 'u' }],
    ['sftp', { host: 'h', username: 'u\nhost = x' }],
    ['ftp', { host: 'h', username: 'u', path: '../x' }],
    ['s3', { bucket: 'b/../c', accessKeyId: 'a' }],
    ['s3', { bucket: 'bucket', accessKeyId: 'a', endpoint: 'file:///etc' }],
    ['webdav', { url: 'https://user:pw@example.org' }],
  ] as const)('refuses unsafe %s settings %j', (type, config) => {
    expect(() => normalizeTargetConfig(type, config)).toThrow();
  });

  it('takes host keys as they are in a key file', () => {
    const key = `ssh-ed25519 ${'A'.repeat(68)}`;
    const config = { host: 'h', username: 'u', hostKeys: [`${key} root@host`, `${key}\n`, ''] };

    expect(normalizeTargetConfig('sftp', config).hostKeys).toEqual([key]);
    // Dropping a wrong entry would pin whatever key the server shows first.
    expect(() => normalizeTargetConfig('sftp', { ...config, hostKeys: [key, 'SHA256:abc'] })).toThrow();
  });

  it('keeps stored secrets when none are sent and swaps password and key', () => {
    const key = '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----';

    expect(normalizeTargetCredentials('ftp', {}, { password: 'old' })).toEqual({ password: 'old' });
    expect(normalizeTargetCredentials('sftp', { privateKey: key }, { password: 'old' })).toEqual({ privateKey: key });
    expect(normalizeTargetCredentials('sftp', { password: 'p' }, { privateKey: key })).toEqual({ password: 'p' });
    expect(() => normalizeTargetCredentials('sftp', {})).toThrow();
    expect(() => normalizeTargetCredentials('s3', { secretAccessKey: 'a\nb' })).toThrow();
  });
});
