import { WireguardKeysUnsupportedError } from './wireguard-keys-unsupported-error.utils';

describe('WireguardKeysUnsupportedError', () => {
  it('can be told apart from other errors', () => {
    expect(new WireguardKeysUnsupportedError()).toMatchObject({
      name: 'WireguardKeysUnsupportedError',
      message: 'X25519 is not supported by this browser',
    });
  });
});
