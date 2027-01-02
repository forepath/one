import {
  WIREGUARD_PRESHARED_KEY_PLACEHOLDER,
  WIREGUARD_PRIVATE_KEY_PLACEHOLDER,
} from '../constants/wireguard.constants';
import { EXTERNAL_CONFIG, PUBLIC_KEY_HUB } from '../testing/interconnect.testing';

import { buildWireguardConfig, wireguardConfigFileName, wireguardConfigQr } from './wireguard-config.utils';

jest.mock('qrcode', () => ({
  __esModule: true,
  default: { toDataURL: jest.fn((text: string) => Promise.resolve(`picture of ${text}`)) },
}));

describe('wireguard config', () => {
  it('builds the wg-quick configuration with the keys inserted in the browser', () => {
    const privateKey = 'cGF/7yMU0zy+uEJ8lfFwnN1msNyBJ2DfKCWTgv8xS0w=';
    const psk = 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=';
    const text = buildWireguardConfig(EXTERNAL_CONFIG, privateKey, psk);

    expect(text).toBe(
      [
        '[Interface]',
        `PrivateKey = ${privateKey}`,
        'Address = 10.200.1.3/32, fd12:3456:789a:1::3/128',
        'MTU = 1420',
        '',
        '[Peer]',
        `PublicKey = ${PUBLIC_KEY_HUB}`,
        `PresharedKey = ${psk}`,
        'Endpoint = 203.0.113.10:51822',
        'AllowedIPs = 10.200.1.0/24, 10.0.0.0/16',
        'PersistentKeepalive = 25',
        '',
      ].join('\n'),
    );
  });

  it('builds a template with placeholders without keys, and never breaks out of a line', () => {
    const text = buildWireguardConfig({
      ...EXTERNAL_CONFIG,
      peers: [{ ...EXTERNAL_CONFIG.peers[0], endpoint: 'host:1\n[Peer]', keepalive: 0 }],
    });

    expect(text).toContain(`PrivateKey = ${WIREGUARD_PRIVATE_KEY_PLACEHOLDER}`);
    expect(text).toContain(`PresharedKey = ${WIREGUARD_PRESHARED_KEY_PLACEHOLDER}`);
    expect(text).toContain('Endpoint = host:1 [Peer]');
    expect(text.match(/\[Peer]/g)).toHaveLength(2);
    expect(text).not.toContain('PersistentKeepalive');
    // An invalid pasted key is not inserted.
    expect(buildWireguardConfig(EXTERNAL_CONFIG, 'garbage')).toContain(WIREGUARD_PRIVATE_KEY_PLACEHOLDER);
  });

  it('derives safe file names', () => {
    expect(wireguardConfigFileName('Office laptop (Anna)')).toBe('Office-laptop-A.conf');
    expect(wireguardConfigFileName('  ')).toBe('decabill.conf');
    expect(wireguardConfigFileName('../../etc')).toBe('..-..-etc.conf');
  });

  it('draws the configuration as a picture', async () => {
    await expect(wireguardConfigQr('[Interface]')).resolves.toBe('picture of [Interface]');
  });
});
