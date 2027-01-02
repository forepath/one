import { createTestKey } from '../../testing/signing-keys.testing';

import { INITIAL_SIGNING_KEYS_STATE } from './signing-keys.reducer';
import { selectSigningKeys, selectSigningKeysQuery, selectSigningKeysTotal } from './signing-keys.selectors';

describe('selectors of the signing keys', () => {
  it('reads the state', () => {
    const keys = [createTestKey()];
    const state = { signingKeys: { ...INITIAL_SIGNING_KEYS_STATE, keys, total: 30, query: { offset: 25 } } };

    expect(selectSigningKeys(state)).toBe(keys);
    expect(selectSigningKeysTotal(state)).toBe(30);
    expect(selectSigningKeysQuery(state)).toEqual({ offset: 25 });
  });
});
