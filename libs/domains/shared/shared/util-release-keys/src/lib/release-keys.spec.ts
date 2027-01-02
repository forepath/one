import { releaseKeyId } from '@forepath/shared/shared/util-release-signing';

import { CONTRIBUTOR_SIGNING_KEY_SECRET, CONTRIBUTOR_SIGNING_KEYS } from './constants/contributor-keys.constants';
import {
  isReleaseProduct,
  RELEASE_PRODUCTS,
  RELEASE_SIGNING_KEY_SECRETS,
  RELEASE_SIGNING_KEYS,
  RELEASE_SIGNING_KEYS_SOURCE,
} from './release-keys';

describe('release keys', () => {
  it('has one key set and one secret per product', () => {
    expect(Object.keys(RELEASE_SIGNING_KEYS)).toEqual([...RELEASE_PRODUCTS]);
    expect(Object.keys(RELEASE_SIGNING_KEY_SECRETS)).toEqual([...RELEASE_PRODUCTS]);

    for (const product of RELEASE_PRODUCTS)
      expect(RELEASE_SIGNING_KEY_SECRETS[product]).toBe(`${product.toUpperCase()}_RELEASE_SIGNING_KEY`);

    expect(isReleaseProduct('loadweaver')).toBe(true);
    expect(isReleaseProduct('other')).toBe(false);
    expect(RELEASE_SIGNING_KEYS_SOURCE).toMatch(/util-release-keys\/src\/lib\/release-keys\.ts$/);
  });

  it('compiles in valid, distinct P-256 public keys only', () => {
    for (const product of RELEASE_PRODUCTS) {
      const ids = RELEASE_SIGNING_KEYS[product].map((pem) => releaseKeyId(pem));

      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('never uses the key of a release for contributors', () => {
    const releases = Object.values(RELEASE_SIGNING_KEYS).flat().map(releaseKeyId);

    for (const pem of CONTRIBUTOR_SIGNING_KEYS) expect(releases).not.toContain(releaseKeyId(pem));

    expect(Object.values(RELEASE_SIGNING_KEY_SECRETS)).not.toContain(CONTRIBUTOR_SIGNING_KEY_SECRET);
  });
});
