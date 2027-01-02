import { assertSafeDockerContainerId, assertSafeDockerResourceId } from './docker-ids.utils';

describe('docker-ids.utils', () => {
  it('takes every id with the pattern of its type', () => {
    expect(assertSafeDockerContainerId(' abcdef123456 ')).toBe('abcdef123456');
    expect(assertSafeDockerResourceId('volume', 'shop_data.v1')).toBe('shop_data.v1');
    expect(assertSafeDockerResourceId('network', 'abcdef123456')).toBe('abcdef123456');
    expect(assertSafeDockerResourceId('image', `sha256:${'a'.repeat(64)}`)).toBe(`sha256:${'a'.repeat(64)}`);
  });

  it('refuses everything that does not belong into a command', () => {
    expect(() => assertSafeDockerContainerId('$(reboot)')).toThrow('Invalid container id');
    expect(() => assertSafeDockerResourceId('volume', 'x; rm -rf /')).toThrow('Invalid volume id');
    expect(() => assertSafeDockerResourceId('network', 'shop_data.v1')).toThrow('Invalid network id');
  });
});
