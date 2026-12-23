import { parseTrustedKeys } from '../utils/app-store-signature.utils';

import { DEFAULT_REPOSITORY_PUBLIC_KEYS } from './application-store.constants';
import { appStorePublicKeys } from './application-store.settings';

describe('appStorePublicKeys', () => {
  it('defaults to the key of the official templates', () => {
    expect(appStorePublicKeys({})).toBe(DEFAULT_REPOSITORY_PUBLIC_KEYS);
    expect(parseTrustedKeys(appStorePublicKeys({})).keys).toHaveLength(1);
  });

  it('uses the configured keys instead (escaped newlines allowed), also an explicit empty value', () => {
    const custom = '-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----';

    expect(appStorePublicKeys({ BILLING_APP_STORE_PUBLIC_KEYS: custom })).toBe(
      '-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----',
    );
    expect(appStorePublicKeys({ BILLING_APP_STORE_PUBLIC_KEYS: '' })).toBe('');
  });
});
