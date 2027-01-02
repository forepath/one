import { HOST_PUBLIC_KEY } from '../../testing/interconnect-detect.testing';
import { value, fails, MEMBER } from '../../testing/interconnect-validation.testing';

import {
  validateWireguardKey,
  validateInterconnectInterfaceName,
  validateEndpointHost,
  validateBgpPeerAddress,
  validateBgpPassword,
  isUuid,
  isUnencryptedTransport,
} from './interconnect-peers.utils';
describe('interconnect-peers.utils', () => {
  it('validates WireGuard keys', () => {
    expect(value(validateWireguardKey(` ${HOST_PUBLIC_KEY} `))).toBe(HOST_PUBLIC_KEY);
    expect(fails(validateWireguardKey('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='))).toBe(true);
    expect(fails(validateWireguardKey(HOST_PUBLIC_KEY.slice(1)))).toBe(true);
    expect(fails(validateWireguardKey(`${HOST_PUBLIC_KEY.slice(0, 42)}B=`))).toBe(true);
    expect(fails(validateWireguardKey(`${HOST_PUBLIC_KEY}\nx`))).toBe(true);
    expect(fails(validateWireguardKey(42))).toBe(true);
  });

  it('validates interface names, endpoints, BGP neighbors and passwords', () => {
    expect(value(validateInterconnectInterfaceName('dic-0a1b2c3d'))).toBe('dic-0a1b2c3d');
    expect(fails(validateInterconnectInterfaceName('eth0'))).toBe(true);
    expect(fails(validateInterconnectInterfaceName('dic-0A1B2C3D'))).toBe(true);
    expect(value(validateEndpointHost('VPN.Example.com'))).toBe('vpn.example.com');
    expect(value(validateEndpointHost('203.0.113.7'))).toBe('203.0.113.7');
    expect(value(validateEndpointHost(''))).toBeNull();
    expect(fails(validateEndpointHost('localhost'))).toBe(true);
    expect(fails(validateEndpointHost('127.0.0.1'))).toBe(true);
    expect(fails(validateEndpointHost('a.b;id'))).toBe(true);
    expect(fails(validateEndpointHost('1.2.3.999'))).toBe(true);
    expect(value(validateBgpPeerAddress('192.0.2.1')).family).toBe('ipv4');
    expect(fails(validateBgpPeerAddress('224.0.0.5'))).toBe(true);
    expect(value(validateBgpPassword('s3cret-pw'))).toBe('s3cret-pw');
    expect(value(validateBgpPassword(undefined))).toBeNull();
    expect(fails(validateBgpPassword('with space'))).toBe(true);
    expect(fails(validateBgpPassword("quo'te"))).toBe(true);
    expect(fails(validateBgpPassword('a'.repeat(81)))).toBe(true);
    expect(isUuid(MEMBER)).toBe(true);
    expect(isUuid('x')).toBe(false);
    expect(isUnencryptedTransport('vxlan')).toBe(true);
    expect(isUnencryptedTransport('wireguard')).toBe(false);
  });
});
